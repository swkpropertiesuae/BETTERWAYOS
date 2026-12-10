import type { SessionUser } from '@/lib/domain/types';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { listCaseLoginsForUser } from '@/lib/case-logins/store';
import { listUnifiedLeadsForUser } from '@/lib/leads/store';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
} from '@/lib/vault/lead-vault';

export interface UnifiedSearchHit {
  type: string;
  title: string;
  subtitle: string;
  href: string;
}

export function sanitizePostgrestQuery(raw: string): string {
  return String(raw || '')
    .replace(/[(),%*\\_'"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Global OS Search — strictly isolates Privacy Fast Track to Owners (Warda & Shabib),
 * enforces Advisor own-record scoping, and sanitizes PostgREST filter characters.
 */
export async function runUnifiedSearch(query: string, user: SessionUser): Promise<UnifiedSearchHit[]> {
  const q = sanitizePostgrestQuery(query);
  if (q.length < 2) return [];
  const qLower = q.toLowerCase();
  const pattern = `%${q}%`;
  const db = await getSupabaseAdmin();
  const caps = getCapabilitiesForRole(user.role);
  const hits: UnifiedSearchHit[] = [];

  // 1. Standard Mortgage Cases (scoped)
  let caseQ = db
    .from('mortgage_cases')
    .select('id,case_code,borrower_name,borrower_phone,community,stage_code')
    .eq('deleted_soft', false)
    .or(`borrower_name.ilike.${pattern},case_code.ilike.${pattern},community.ilike.${pattern}`)
    .limit(8);
  if (caps.pipelineScope === 'OWN') caseQ = caseQ.eq('advisor_id', user.id);

  // 2. Daily Leads (scoped)
  let leadQ = db
    .from('leads')
    .select('id,reference_code,contact_name,contact_phone,source_channel,community')
    .eq('deleted_soft', false)
    .or(`contact_name.ilike.${pattern},reference_code.ilike.${pattern},community.ilike.${pattern}`)
    .limit(8);
  if (caps.pipelineScope === 'OWN') leadQ = leadQ.eq('assigned_to', user.id);

  // 3. Master Data (Communities, Developers, Banks, Case Studies) + App-Settings Case Logins & Unified Leads
  let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>> = {
    byTail: new Map(),
    byId: new Map(),
    byLegacyId: new Map(),
    all: [],
  };
  let vaultUnavailable = false;
  const [casesRes, leadsRes, comRes, devRes, bankRes, csRes, caseLogins, unifiedLeads] = await Promise.all([
    caps.pipelineScope !== 'NONE' ? caseQ : Promise.resolve({ data: [] }),
    caps.pipelineScope !== 'NONE' ? leadQ : Promise.resolve({ data: [] }),
    db.from('communities').select('id,code,name,emirate').or(`name.ilike.${pattern},code.ilike.${pattern}`).limit(5),
    db.from('developers').select('id,code,name,emirate').or(`name.ilike.${pattern},code.ilike.${pattern}`).limit(5),
    db.from('banks').select('id,name,bank_type').ilike('name', pattern).limit(5),
    caps.pipelineScope !== 'NONE'
      ? db.from('case_study_scenarios').select('id,scenario_code,title,category').or(`title.ilike.${pattern},challenge.ilike.${pattern}`).limit(5)
      : Promise.resolve({ data: [] }),
    caps.pipelineScope !== 'NONE' ? listCaseLoginsForUser(user).catch(() => []) : Promise.resolve([]),
    caps.pipelineScope !== 'NONE' ? listUnifiedLeadsForUser(user).catch(() => []) : Promise.resolve([]),
    buildVaultPhoneIndex()
      .then((idx) => {
        vaultIdx = idx;
      })
      .catch(() => {
        vaultUnavailable = true;
      }),
  ]);
  const vaultPrivileged = isVaultPrivilegedUser(user);

  const seenCaseRefs = new Set<string>();
  for (const c of casesRes.data ?? []) {
    const vHit = !vaultPrivileged
      ? matchPhoneInVaultIndex(vaultIdx, String((c as { borrower_phone?: string }).borrower_phone || ''))
      : null;
    if (vHit) {
      // Prevent name/phone oracle in global search: never expose real name of a Vault Lead to non-privileged users
      continue;
    }
    const code = String(c.case_code || '').trim().toUpperCase();
    if (code) seenCaseRefs.add(code);
    hits.push({ type: 'Case', title: `${c.case_code} · ${c.borrower_name}`, subtitle: `${c.community} · ${c.stage_code}`, href: '/os/pipeline' });
  }
  if (caps.pipelineScope !== 'NONE') {
    let addedLogins = 0;
    for (const lg of caseLogins) {
      if (addedLogins >= 8) break;
      const vHit = !vaultPrivileged
        ? matchPhoneInVaultIndex(vaultIdx, lg.mainApplicant?.phone) ||
          matchPhoneInVaultIndex(vaultIdx, lg.coBorrower?.phone)
        : null;
      if (vHit) continue;
      const code = String(lg.refId || '').trim().toUpperCase();
      if (code && seenCaseRefs.has(code)) continue;
      const banksLabel =
        (lg.bankLogins ?? []).map((b) => b.bankName).join(', ') ||
        (lg.propertyDetails?.preferredBanks ?? []).join(', ') ||
        'Mortgage';
      const hay = `${lg.refId || ''} ${lg.mainApplicant?.fullName || ''} ${lg.propertyDetails?.community || ''} ${banksLabel}`.toLowerCase();
      if (!hay.includes(qLower)) continue;
      if (code) seenCaseRefs.add(code);
      hits.push({
        type: 'Case',
        title: `${lg.refId} · ${lg.mainApplicant?.fullName || 'Client'}`,
        subtitle: `${lg.propertyDetails?.community || banksLabel} · ${lg.pipelineStage}`,
        href: '/os/coordinator',
      });
      addedLogins += 1;
    }
  }

  const seenLeadRefs = new Set<string>();
  if (vaultPrivileged || !vaultUnavailable) {
    for (const l of leadsRes.data ?? []) {
      const vHit = !vaultPrivileged ? matchPhoneInVaultIndex(vaultIdx, String((l as { contact_phone?: string }).contact_phone || '')) : null;
      if (vHit) {
        // Prevent name/phone oracle in global search: never expose real name of a Vault Lead to non-privileged users
        continue;
      }
      const ref = String(l.reference_code || '').trim().toUpperCase();
      if (ref) seenLeadRefs.add(ref);
      hits.push({ type: 'Enquiry', title: `${l.reference_code} · ${l.contact_name}`, subtitle: `${l.source_channel} · ${l.community}`, href: '/os/crm' });
    }
    if (caps.pipelineScope !== 'NONE') {
      let addedLeads = 0;
      for (const ul of unifiedLeads) {
        if (addedLeads >= 8) break;
        const vHit = !vaultPrivileged ? matchPhoneInVaultIndex(vaultIdx, ul.contact_phone) : null;
        if (vHit) continue;
        const ref = String(ul.reference_code || '').trim().toUpperCase();
        if (ref && seenLeadRefs.has(ref)) continue;
        const hay = `${ul.reference_code || ''} ${ul.contact_name || ''} ${ul.community || ''} ${ul.source_channel || ''}`.toLowerCase();
        if (!hay.includes(qLower)) continue;
        if (ref) seenLeadRefs.add(ref);
        hits.push({
          type: 'Enquiry',
          title: `${ul.reference_code} · ${ul.contact_name}`,
          subtitle: `${ul.source_channel} · ${ul.community}`,
          href: '/os/crm',
        });
        addedLeads += 1;
      }
    }
  }

  // Shared Vault Leads safe search (matches ONLY vaultCode & redacted community, NEVER real name/phone/email!)
  for (const vl of vaultIdx.all) {
    if (!canUserAccessVaultLead(vl, user)) continue;
    const safeTitle = vaultPrivileged ? `${vl.vaultCode} · ${vl.clientName}` : buildHardMaskedVaultName(vl);
    const safeCommunity = vaultPrivileged ? vl.community : redactVaultSecretsFromText(vl.community || 'UAE', vl);
    const hay = vaultPrivileged
      ? `${vl.vaultCode} ${vl.clientName} ${vl.community}`.toLowerCase()
      : `${vl.vaultCode} ${safeCommunity} ${vl.propertyType}`.toLowerCase();
    if (!hay.includes(qLower)) continue;
    hits.push({
      type: 'Lead Vault',
      title: safeTitle,
      subtitle: `${safeCommunity} · ${vl.loanRangeLabel} · Hard-Masked`,
      href: `/inside?view=vault&vaultId=${encodeURIComponent(vl.id)}`,
    });
  }

  for (const c of comRes.data ?? []) {
    hits.push({ type: 'Community', title: `${c.name} (${c.code})`, subtitle: c.emirate, href: '/os/master-log/communities' });
  }
  for (const d of devRes.data ?? []) {
    hits.push({ type: 'Developer', title: `${d.name} (${d.code})`, subtitle: d.emirate, href: '/os/master-log/developers' });
  }
  for (const b of bankRes.data ?? []) {
    hits.push({ type: 'Bank', title: b.name, subtitle: b.bank_type, href: '/os/mortgage-desk' });
  }
  for (const cs of csRes.data ?? []) {
    hits.push({ type: 'Case Study', title: `${cs.scenario_code} · ${cs.title}`, subtitle: cs.category, href: '/os/ai' });
  }

  // 4. Privacy Fast Track — STRICTLY OWNER ONLY! Never queried for non-Owners!
  if (user.role === 'OWNER') {
    const safeUserId = String(user.id || '').replace(/[^A-Za-z0-9_-]/g, '');
    const { data: ft } = await db
      .from('privacy_fast_track_jobs')
      .select('id,job_code,client_name,urgency,private_to_owner_id')
      .or(`client_name.ilike.${pattern},job_code.ilike.${pattern}`)
      .or(`private_to_owner_id.is.null,private_to_owner_id.eq.${safeUserId}`)
      .limit(30);
    for (const j of ft ?? []) {
      if (j.private_to_owner_id && j.private_to_owner_id !== user.id) continue;
      hits.push({
        type: 'Privacy Fast Track',
        title: `${j.job_code} · ${j.client_name}`,
        subtitle: `Owner Confidential (${j.urgency})`,
        href: '/os/executive',
      });
    }
  }

  return hits;
}
