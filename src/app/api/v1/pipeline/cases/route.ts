import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createMortgageCaseWithVault } from '@/lib/pipeline/service';
import { PIPELINE_STAGES } from '@/lib/domain/workflow';
import { getDemoPipelineCases, isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  VAULT_HARD_MASK_EMAIL,
  VAULT_HARD_MASK_PHONE,
} from '@/lib/vault/lead-vault';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({
      stages: PIPELINE_STAGES,
      cases: getDemoPipelineCases(),
      isDemoAccount: true,
    });
  }
  const caps = getCapabilitiesForRole(auth.user.role);
  if (caps.pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Mortgage Pipeline is restricted from your role.' }, { status: 403 });
  }
  const db = await getSupabaseAdmin();

  let q = db
    .from('mortgage_cases')
    .select('*, bank_submissions(*), case_documents(id,doc_name,status,mandatory), case_valuations(*)')
    .eq('deleted_soft', false)
    .order('updated_at', { ascending: false });
  if (caps.pipelineScope === 'OWN') q = q.eq('advisor_id', auth.user.id);

  const { data: cases, error } = await q.limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const vaultPrivileged = isVaultPrivilegedUser(auth.user);
  const vaultIdx = vaultPrivileged
    ? null
    : await buildVaultPhoneIndex().catch(() => ({
        byTail: new Map(),
        byId: new Map(),
        byLegacyId: new Map(),
        all: [],
      }));

  const safeCases = (cases ?? [])
    .map((c) => {
      if (!vaultPrivileged && vaultIdx) {
        const vHit = matchPhoneInVaultIndex(vaultIdx, c.borrower_phone);
        if (vHit) {
          if (!canUserAccessVaultLead(vHit, auth.user)) return null;
          return {
            ...c,
            borrower_name: buildHardMaskedVaultName(vHit),
            borrower_phone: VAULT_HARD_MASK_PHONE,
            borrower_email: VAULT_HARD_MASK_EMAIL,
            portal_token: undefined,
            vault_locked: true,
          };
        }
      }
      return {
        ...c,
        borrower_phone: maskPhoneForRole(c.borrower_phone, auth.user, false),
        portal_token: auth.user.isOwner ? c.portal_token : undefined,
      };
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return NextResponse.json({
    stages: PIPELINE_STAGES,
    cases: safeCases,
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only.' }, { status: 403 });
  }
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Pipeline writes are restricted from your role.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const res = await createMortgageCaseWithVault(body, auth.user);
    const safeCase = {
      ...res.mortgageCase,
      borrower_phone: maskPhoneForRole(res.mortgageCase.borrower_phone, auth.user, false),
      portal_token: auth.user.isOwner ? res.mortgageCase.portal_token : undefined,
    };
    return NextResponse.json({ ok: true, mortgageCase: safeCase, documents: res.documents }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Case creation failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}
