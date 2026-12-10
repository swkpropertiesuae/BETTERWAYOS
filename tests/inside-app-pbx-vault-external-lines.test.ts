import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildZadarmaQueryString,
  computeZadarmaWebhookSignature,
  signZadarmaApiRequest,
  verifyZadarmaWebhookSignature,
} from '@/lib/zadarma/client';
import {
  buildDefaultExtensionMap,
  findStaffByZadarmaExtension,
  maskZadarmaKey,
  normalizePhoneE164,
  phoneMatchTail,
  resolveStaffZadarmaExtension,
} from '@/lib/zadarma/store';
import { parseWhatsAppWebhookPayload } from '@/lib/comms/whatsapp-cloud';
import {
  serializeExternalDetailForUser,
  serializeExternalSummaryForUser,
  type ExternalThreadDetail,
} from '@/lib/comms/external-lines';
import {
  buildHardMaskedVaultName,
  canUserAccessVaultLead,
  detectVaultLeakInSerializedPayload,
  isVaultPrivilegedUser,
  redactVaultSecretsFromText,
  serializeVaultLeadForUser,
  VAULT_HARD_MASK_DETAIL,
  VAULT_HARD_MASK_EMAIL,
  VAULT_HARD_MASK_PHONE,
  type VaultLeadRecord,
  type VaultPhoneIndex,
} from '@/lib/vault/lead-vault';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Cloud PBX REST API v1 signing & Webhook Signature verification', () => {
  it('sorts parameters alphabetically and encodes RFC-1738 (+ for spaces, uppercase hex)', () => {
    const qs = buildZadarmaQueryString({
      to: '971501234567',
      from: '101',
      note: "Hello Betterway's Desk!",
      empty: '',
      undef: undefined,
    });
    expect(qs).toBe('from=101&note=Hello+Betterway%27s+Desk%21&to=971501234567');
  });

  it('computes exact Base64(utf8(hmac_sha1_hex(method + params + md5(params), secret)))', () => {
    const secret = 'test_pbx_secret_2026';
    const method = '/v1/request/callback/';
    const params = { to: '971501234567', from: '101', sip: '101' };

    const { paramsStr, signature } = signZadarmaApiRequest(method, params, secret);
    expect(paramsStr).toBe('from=101&sip=101&to=971501234567');

    const md5 = crypto.createHash('md5').update(paramsStr, 'utf8').digest('hex');
    const hmacHex = crypto
      .createHmac('sha1', secret)
      .update(`${method}${paramsStr}${md5}`, 'utf8')
      .digest('hex');
    const expectedBase64 = Buffer.from(hmacHex, 'utf8').toString('base64');

    expect(signature).toBe(expectedBase64);
    expect(Buffer.from(signature, 'base64').toString('utf8')).toMatch(/^[0-9a-f]{40}$/);
  });

  it('verifies Cloud PBX Webhook Signatures across all documented event types and rejects tampering', () => {
    const secret = 'wh_secret_dubai_971';
    const cases: Array<{ event: string; fields: Record<string, string> }> = [
      {
        event: 'NOTIFY_START',
        fields: { caller_id: '+971501234567', called_did: '+97145123000', call_start: '2026-05-01 10:00:00' },
      },
      {
        event: 'NOTIFY_INTERNAL',
        fields: { caller_id: '+971501234567', called_did: '+97145123000', call_start: '2026-05-01 10:00:01', internal: '103' },
      },
      {
        event: 'NOTIFY_ANSWER',
        fields: { caller_id: '+971501234567', destination: '103', call_start: '2026-05-01 10:00:04' },
      },
      {
        event: 'NOTIFY_END',
        fields: { caller_id: '+971501234567', called_did: '+97145123000', call_start: '2026-05-01 10:00:00' },
      },
      {
        event: 'NOTIFY_OUT_START',
        fields: { internal: '103', destination: '+971551554680', call_start: '2026-05-01 10:05:00' },
      },
      {
        event: 'NOTIFY_OUT_END',
        fields: { internal: '103', destination: '+971551554680', call_start: '2026-05-01 10:05:00' },
      },
      {
        event: 'NOTIFY_RECORD',
        fields: { pbx_call_id: 'in_abc123', call_id_with_rec: 'rec_999888' },
      },
      {
        event: 'NOTIFY_IVR',
        fields: { caller_id: '+971501234567', called_did: '+97145123000', call_start: '2026-05-01 10:10:00' },
      },
      {
        event: 'SMS',
        fields: { result: '{"caller_id":"+971501234567","caller_did":"+97145123000","text":"Hello"}' },
      },
    ];

    for (const tc of cases) {
      const sig = computeZadarmaWebhookSignature(tc.event, tc.fields, secret);
      expect(sig).toBeTruthy();
      expect(verifyZadarmaWebhookSignature(tc.event, tc.fields, sig, secret)).toBe(true);
      expect(verifyZadarmaWebhookSignature(tc.event, tc.fields, `${sig}X`, secret)).toBe(false);
      expect(verifyZadarmaWebhookSignature(tc.event, tc.fields, sig, 'wrong_secret')).toBe(false);
    }
    expect(computeZadarmaWebhookSignature('UNKNOWN_EVENT', {}, secret)).toBeNull();
  });

  it('normalizes UAE numbers & resolves all staff PBX extensions (100–108)', () => {
    expect(normalizePhoneE164('050 123 4567')).toBe('+971501234567');
    expect(normalizePhoneE164('04-396-1234')).toBe('+97143961234');
    expect(normalizePhoneE164('00971551554680')).toBe('+971551554680');
    expect(phoneMatchTail('+971 50 123 4567')).toBe('501234567');
    expect(maskZadarmaKey('abcd1234efgh5678')).toBe('abcd••••5678');

    const extMap = buildDefaultExtensionMap();
    expect(Object.keys(extMap).length).toBe(OFFICIAL_ROSTER.length);
    const cfg = { pbxId: '778899', defaultDid: '+97145001234', extensionMap: extMap };
    const warda = resolveStaffZadarmaExtension(cfg, 'USR-01');
    expect(warda.ext).toBe('101');
    expect(warda.sipLogin).toBe('778899-101');
    expect(findStaffByZadarmaExtension(cfg, '778899-101')?.userId).toBe('USR-01');
  });
});

describe('HARDCODED ZERO-LEAK Confidential Lead Vault Security Shield', () => {
  const secretVaultLead: VaultLeadRecord = {
    id: 'VLT-A1B2C3D4',
    vaultCode: 'VLT-A1B2C3D4',
    clientName: 'Tariq Al Mansoori',
    rawPhone: '+971509876543',
    altPhone: '+971558887766',
    rawEmail: 'tariq.mansoori@emiratesvip.ae',
    emiratesId: '784-1988-1234567-1',
    employerOrCompany: 'Emaar Executive Holdings',
    exactAddress: 'Marina Gate Tower 2, Penthouse 4401',
    monthlySalaryAed: 145000,
    privateOwnerNotes: 'VIP referred by Sheikh office — keep completely confidential',
    safeAlias: 'Dubai Hills Villa Buyer',
    community: 'Dubai Hills Estate',
    propertyType: 'Villa',
    borrowerProfile: 'Salaried',
    loanRangeLabel: 'AED 5M – 10M',
    sourceChannel: 'Owner Network',
    stage: 'New',
    // Deliberately embed EVERY secret inside advisorBrief & activityLog to prove aggressive redaction!
    advisorBrief:
      'Urgent buyer Tariq Al Mansoori! Call +971 50 987 6543 or 050-9876543 or alt 0558887766, email tariq.mansoori@emiratesvip.ae, EID 784-1988-1234567-1, works at Emaar Executive Holdings, lives at Marina Gate Tower 2, Penthouse 4401. Wants 3Y fixed.',
    sharedWithUserIds: ['USR-04'],
    assignedTo: 'USR-04',
    sharedByUserId: 'USR-01',
    sharedByName: 'Warda Kapadia',
    sharedAt: '2026-05-01T08:00:00.000Z',
    activityLog: [
      {
        id: 'VA-1',
        at: '2026-05-01T08:05:00.000Z',
        actorId: 'USR-01',
        actorName: 'Warda Kapadia',
        action: 'NOTE',
        note: 'Spoke to Tariq at 050 987 6543 (tariq.mansoori@emiratesvip.ae) — ready to proceed.',
      },
    ],
    createdBy: 'USR-01',
    createdByName: 'Warda Kapadia',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:05:00.000Z',
  };

  const ownerUser = { id: 'USR-01', role: 'OWNER' as const, isOwner: true };
  const adminUser = { id: 'USR-00', role: 'OFFICE_ADMIN' as const, isOwner: false };
  const sharedAdvisor = { id: 'USR-04', role: 'ADVISOR' as const, isOwner: false };
  const unsharedAdvisor = { id: 'USR-05', role: 'ADVISOR' as const, isOwner: false };
  const managerUnshared = { id: 'USR-03', role: 'TEAM_MANAGER' as const, isOwner: false };

  it('enforces strict role privilege: ONLY OWNER and OFFICE_ADMIN are privileged', () => {
    expect(isVaultPrivilegedUser(ownerUser)).toBe(true);
    expect(isVaultPrivilegedUser(adminUser)).toBe(true);
    expect(isVaultPrivilegedUser(sharedAdvisor)).toBe(false);
    expect(isVaultPrivilegedUser(unsharedAdvisor)).toBe(false);
    expect(isVaultPrivilegedUser(managerUnshared)).toBe(false);
  });

  it('completely hides unshared Vault Leads from non-Owner/non-Admin users (including Team Managers)', () => {
    expect(canUserAccessVaultLead(secretVaultLead, unsharedAdvisor)).toBe(false);
    expect(canUserAccessVaultLead(secretVaultLead, managerUnshared)).toBe(false);
    expect(serializeVaultLeadForUser(secretVaultLead, unsharedAdvisor)).toBeNull();
    expect(serializeVaultLeadForUser(secretVaultLead, managerUnshared)).toBeNull();
  });

  it('hard-masks EVERY sensitive field AND redacts embedded PII from notes/briefs for shared staff with ZERO leaks', () => {
    const view = serializeVaultLeadForUser(secretVaultLead, sharedAdvisor);
    expect(view).not.toBeNull();
    expect(view!.masked).toBe(true);
    expect(view!.unmasked).toBe(false);
    expect(view!.phoneDisplay).toBe(VAULT_HARD_MASK_PHONE);
    expect(view!.emailDisplay).toBe(VAULT_HARD_MASK_EMAIL);
    expect(view!.displayName).toBe(buildHardMaskedVaultName(secretVaultLead));

    if (view && !view.unmasked) {
      expect(view.emiratesIdDisplay).toBe(VAULT_HARD_MASK_DETAIL);
      expect(view.employerDisplay).toBe(VAULT_HARD_MASK_DETAIL);
      expect(view.addressDisplay).toBe(VAULT_HARD_MASK_DETAIL);
      expect(view.salaryDisplay).toBe(VAULT_HARD_MASK_DETAIL);
    }

    // Critical zero-leak audit across ENTIRE serialized JSON string!
    const leaks = detectVaultLeakInSerializedPayload(view, secretVaultLead);
    expect(leaks).toEqual([]);

    const rawJson = JSON.stringify(view);
    expect(rawJson).not.toContain('9876543');
    expect(rawJson).not.toContain('509876543');
    expect(rawJson).not.toContain('8887766');
    expect(rawJson).not.toContain('Tariq');
    expect(rawJson).not.toContain('Mansoori');
    expect(rawJson).not.toContain('emiratesvip');
    expect(rawJson).not.toContain('1234567');
    expect(rawJson).not.toContain('Emaar Executive');
    expect(rawJson).not.toContain('Marina Gate');
    expect(rawJson).not.toContain('145000');
    expect(rawJson).not.toContain('Sheikh');
    expect(view!.advisorBrief).toContain('3Y fixed');
  });

  it('gives Owner & Office Admin full unmasked visibility of Vault Leads', () => {
    const ownerView = serializeVaultLeadForUser(secretVaultLead, ownerUser);
    const adminView = serializeVaultLeadForUser(secretVaultLead, adminUser);
    expect(ownerView?.unmasked).toBe(true);
    expect(adminView?.unmasked).toBe(true);
    if (ownerView?.unmasked) {
      expect(ownerView.rawPhone).toBe('+971509876543');
      expect(ownerView.rawEmail).toBe('tariq.mansoori@emiratesvip.ae');
      expect(ownerView.privateOwnerNotes).toContain('VIP referred');
    }
  });

  it('shields External Line threads (WhatsApp / PBX Calls / SMS) for Vault Leads with ZERO phone digits or PII', () => {
    const vaultIndex: VaultPhoneIndex = {
      byTail: new Map([
        [phoneMatchTail(secretVaultLead.rawPhone), secretVaultLead],
        [phoneMatchTail(secretVaultLead.altPhone), secretVaultLead],
      ]),
      byId: new Map([[secretVaultLead.id, secretVaultLead]]),
      byLegacyId: new Map(),
      all: [secretVaultLead],
    };

    const rawThread: ExternalThreadDetail = {
      phoneKey: '971509876543',
      phoneE164: '+971509876543',
      displayName: 'Tariq Al Mansoori',
      channelsUsed: ['WHATSAPP', 'PBX_CALL', 'PBX_SMS'],
      lastChannel: 'WHATSAPP',
      lastMessageAt: '2026-05-01T09:00:00.000Z',
      lastMessagePreview: 'Hi, this is Tariq Al Mansoori, reach me at +971 50 987 6543 or tariq.mansoori@emiratesvip.ae',
      unreadCount: 1,
      assignedUserId: 'USR-04',
      status: 'OPEN',
      createdAt: '2026-05-01T08:00:00.000Z',
      messages: [
        {
          id: 'm1',
          channel: 'WHATSAPP',
          direction: 'INBOUND',
          body: 'Hello, I am Tariq Al Mansoori from Emaar Executive Holdings. My alt number is 055-888-7766.',
          senderName: 'Tariq Al Mansoori',
          createdAt: '2026-05-01T09:00:00.000Z',
        },
        {
          id: 'm2',
          channel: 'PBX_CALL',
          direction: 'INBOUND',
          body: 'Inbound call · ANSWERED · 2:10 (Ext 104)',
          senderName: 'Tariq Al Mansoori',
          createdAt: '2026-05-01T09:05:00.000Z',
          callMeta: {
            pbxCallId: 'pbx_1',
            extension: '104',
            durationSec: 130,
            calledDid: '+97145001234',
            hasRecording: true,
          },
        },
      ],
    };

    // 1. Unshared advisor sees NOTHING (null)
    expect(serializeExternalSummaryForUser(rawThread, unsharedAdvisor, vaultIndex)).toBeNull();
    expect(serializeExternalDetailForUser(rawThread, unsharedAdvisor, vaultIndex)).toBeNull();

    // 2. Shared advisor receives ONLY opaque `vault:` key, hardcoded `••••••••••••`, and redacted bodies
    const maskedDetail = serializeExternalDetailForUser(rawThread, sharedAdvisor, vaultIndex);
    expect(maskedDetail).not.toBeNull();
    expect(maskedDetail!.phoneKey).toBe('vault:VLT-A1B2C3D4');
    expect(maskedDetail!.phoneE164).toBe(VAULT_HARD_MASK_PHONE);
    expect(maskedDetail!.vaultLocked).toBe(true);
    expect(maskedDetail!.vaultId).toBe('VLT-A1B2C3D4');
    expect(maskedDetail!.messages[1]?.callMeta?.calledDid).toBeUndefined();
    expect(detectVaultLeakInSerializedPayload(maskedDetail, secretVaultLead)).toEqual([]);

    // 3. Owner sees full thread
    const ownerDetail = serializeExternalDetailForUser(rawThread, ownerUser, vaultIndex);
    expect(ownerDetail?.phoneE164).toBe('+971509876543');
    expect(ownerDetail?.vaultLocked).toBe(true);
  });

  it('aggressively redacts arbitrary spaced/dashed phone numbers, emails, and Emirates IDs', () => {
    const scrubbed = redactVaultSecretsFromText(
      'Call +971 (50) 987-6543 or email john.doe@bank.ae with EID 784 1990 7654321 9',
      secretVaultLead,
    );
    expect(scrubbed).not.toMatch(/987/);
    expect(scrubbed).not.toMatch(/john\.doe@bank\.ae/);
    expect(scrubbed).not.toMatch(/7654321/);
  });
});

describe('WhatsApp Business Cloud API webhook parser (Meta v21.0 + legacy flat JSON)', () => {
  it('parses official Meta nested messages and delivery/read status updates', () => {
    const parsed = parseWhatsAppWebhookPayload({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'WABA_123',
          changes: [
            {
              field: 'messages',
              value: {
                contacts: [{ wa_id: '971501234567', profile: { name: 'Nadia Karim' } }],
                messages: [
                  {
                    from: '971501234567',
                    id: 'wamid.test1',
                    timestamp: '1746090000',
                    type: 'text',
                    text: { body: 'Need a AED 3.5M villa mortgage in Dubai Hills.' },
                  },
                ],
                statuses: [
                  {
                    id: 'wamid.outbound_01',
                    recipient_id: '971501234567',
                    status: 'read',
                    timestamp: '1746090050',
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(parsed.messages).toHaveLength(1);
    expect(parsed.messages[0]?.contactName).toBe('Nadia Karim');
    expect(parsed.statuses[0]?.status).toBe('read');
  });
});

describe('Zero vendor-name disclosure, Standalone /inside architecture, Vault backdoor locks & Sovereign brand compliance', () => {
  it('NEVER mentions the PBX vendor name anywhere in user-facing UI, pages, nav, manifest, middleware, or .env.example', () => {
    const forbiddenVendor = ['zad', 'arma'].join('');
    const userFacingFiles = [
      'src/app/inside/page.tsx',
      'src/app/inside/layout.tsx',
      'src/app/inside/manifest.webmanifest/route.ts',
      'src/components/inside/InsideStandaloneApp.tsx',
      'src/components/inside/InternalWhatsAppPane.tsx',
      'src/components/inside/ExternalLinesPane.tsx',
      'src/components/inside/CloudPbxPhoneDesk.tsx',
      'src/components/inside/CloudPbxWebRtcWidget.tsx',
      'src/components/inside/LeadVaultPanel.tsx',
      'src/components/inside/InsideIntegrationsPanel.tsx',
      'src/components/inside/types.ts',
      'src/app/os/inside/page.tsx',
      'src/app/os/sip-calls/page.tsx',
      'src/lib/os-nav.ts',
      'src/lib/sip-store.ts',
      'src/middleware.ts',
      '.env.example',
    ];
    for (const rel of userFacingFiles) {
      const text = read(rel).toLowerCase();
      expect(text, `${rel} must NOT mention vendor name`).not.toContain(forbiddenVendor);
    }

    // Legacy vendor API path must not exist; white-label /api/v1/pbx/* routes must exist
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/zadarma'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/config/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/call/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/calls/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/sms/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/recording/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/webrtc-key/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/pbx/webhook/route.ts'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/app/api/v1/inside/lead-vault/route.ts'))).toBe(true);
  });

  it('hardcodes Lead Vault protection across unmask, external-lines, PBX webhook, CRM leads, search, and exports', () => {
    const unmask = read('src/app/api/v1/crm/unmask/route.ts');
    expect(unmask).toContain("entityType === 'vault_lead' && !isVaultPrivilegedUser(auth.user)");
    expect(unmask).toContain('findVaultLeadByPhone(phone)');

    const extLines = read('src/app/api/v1/external-lines/route.ts');
    expect(extLines).toContain('VAULT_LOCKED');
    expect(extLines).toContain('serializeExternalDetailForUser');
    expect(extLines).toContain('serializeExternalSummaryForUser');

    const extStore = read('src/lib/comms/external-lines.ts');
    expect(extStore).not.toContain('`ext:${phoneKey}`');

    const pbxWebhook = read('src/app/api/v1/pbx/webhook/route.ts');
    expect(pbxWebhook).toContain('findVaultLeadByPhone');
    expect(pbxWebhook).toContain('buildHardMaskedVaultName');

    const waIntake = read('src/app/api/v1/intake/whatsapp/route.ts');
    expect(waIntake).toContain('findVaultLeadByPhone');

    const search = read('src/lib/utilities/search.ts');
    expect(search).toContain('buildVaultPhoneIndex');

    const excel = read('src/app/api/v1/utilities/excel-export/route.ts');
    expect(excel).toContain('buildVaultPhoneIndex');

    const pbxRec = read('src/app/api/v1/pbx/recording/route.ts');
    expect(pbxRec).toContain("qs.set('stream', '1')");
    expect(pbxRec).toContain('proxied: true');
    expect(pbxRec).toContain('if (!cdr)');

    const dashboard = read('src/app/api/v1/dashboard/overview/route.ts');
    expect(dashboard).toContain('buildVaultPhoneIndex');
    expect(dashboard).toContain('VAULT_HARD_MASK_PHONE');

    const sales = read('src/app/api/v1/sales/route.ts');
    expect(sales).toContain('buildVaultPhoneIndex');
    expect(sales).toContain('VAULT_LOCKED');

    const coldCalling = read('src/app/api/v1/cold-calling/route.ts');
    expect(coldCalling).toContain('buildVaultPhoneIndex');
    expect(coldCalling).toContain('VAULT_HARD_MASK_PHONE');

    const crmPage = read('src/app/os/crm/page.tsx');
    expect(crmPage).toContain('/api/v1/pbx/call');
    expect(crmPage).toContain('/inside?view=vault');

    const mw = read('src/middleware.ts');
    expect(mw).toContain("'/api/v1/pbx/webhook'");
    expect(mw).toContain("'/inside/download'");
    expect(mw).toContain("'/inside/manifest.webmanifest'");
    expect(mw).toContain("host.startsWith('inside.')");
  });

  it('ships a standalone Betterway Inside Android APK project with FLAG_SECURE Vault lock, /inside/download portal & zero vendor disclosure', () => {
    const forbiddenVendor = ['zad', 'arma'].join('');
    const androidAndDownloadFiles = [
      'inside-android/app/src/main/AndroidManifest.xml',
      'inside-android/app/src/main/java/com/betterwaymortgages/inside/MainActivity.java',
      'inside-android/app/src/main/res/values/strings.xml',
      'inside-android/build-apk.sh',
      '.github/workflows/inside-android-apk.yml',
      'src/lib/inside/release.ts',
      'src/lib/inside/native-bridge.ts',
      'src/app/api/v1/public/inside-release/route.ts',
      'src/app/api/v1/public/inside-download/route.ts',
      'src/app/inside/download/page.tsx',
    ];
    for (const rel of androidAndDownloadFiles) {
      const text = read(rel).toLowerCase();
      expect(text, `${rel} must NOT mention vendor name`).not.toContain(forbiddenVendor);
    }

    const manifest = read('inside-android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('package="com.betterwaymortgages.inside"');
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');

    const mainActivity = read('inside-android/app/src/main/java/com/betterwaymortgages/inside/MainActivity.java');
    expect(mainActivity).toContain('FLAG_SECURE');
    expect(mainActivity).toContain('BetterwayInsideNative');
    expect(mainActivity).toContain('__bwInsideHandleBack');
    expect(mainActivity).toContain('vaultSecureActive');

    const insideApp = read('src/components/inside/InsideStandaloneApp.tsx');
    expect(insideApp).toContain('setInsideNativeScreenSecure');
    expect(insideApp).toContain('__bwInsideHandleBack');
  });

  it('uses zero banned neon hex codes across all Betterway Inside standalone app files', () => {
    const bannedHexes = ['#34f0bc', '#22e2ad', '#34dfac', '#e1b84c', '#fbf6e6', '#fbe8a4', '#0284c7', '#6d28d9'];
    const filesToCheck = [
      'src/app/inside/page.tsx',
      'src/app/inside/layout.tsx',
      'src/app/inside/download/page.tsx',
      'src/components/inside/InsideStandaloneApp.tsx',
      'src/components/inside/InternalWhatsAppPane.tsx',
      'src/components/inside/ExternalLinesPane.tsx',
      'src/components/inside/CloudPbxPhoneDesk.tsx',
      'src/components/inside/CloudPbxWebRtcWidget.tsx',
      'src/components/inside/LeadVaultPanel.tsx',
      'src/components/inside/InsideIntegrationsPanel.tsx',
    ];
    for (const rel of filesToCheck) {
      const content = read(rel).toLowerCase();
      for (const hex of bannedHexes) {
        expect(content, `${rel} must not contain banned hex ${hex}`).not.toContain(hex);
      }
    }
  });

  it('loads browser WebRTC softphone v9 with an object position, child-script readiness wait, and CSP JSONP allowlist', () => {
    const widget = read('src/components/inside/CloudPbxWebRtcWidget.tsx');
    expect(widget).toContain('/webphoneWebRTCWidget/v9/js/');
    expect(widget).toContain('loader-phone-lib.js?sub_v=3');
    expect(widget).toContain('loader-phone-fn.js?sub_v=2');
    expect(widget).toContain('waitForWebRtcEngineReady');
    expect(widget).toContain("right: '10px'");
    expect(widget).not.toContain('"{right:');

    const nextCfg = read('next.config.ts');
    const wildcardHost = ['https://*.', 'zad', 'arma.com'].join('');
    expect(nextCfg).toContain(`'wasm-unsafe-eval' https://my.${['zad', 'arma'].join('')}.com ${wildcardHost}`);
  });
});
