import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { decideOwnerApproval, logAudit } from '@/lib/auth/approvals';
import { decideMasterChangeRequest } from '@/lib/masters/service';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { clampString } from '@/lib/security/guards';
import { deleteSetting, readSetting } from '@/lib/office/store';
import {
  triggerWebsiteRevalidate,
  upsertWebsiteBankRate,
  upsertWebsiteBanner,
  upsertWebsiteOffer,
} from '@/lib/cms/service';

/** Downstream status writes must land, or the owner is told: an approval that does not reach its record is not done. */
async function mustWrite(label: string, q: PromiseLike<{ error: { message: string } | null }>): Promise<void> {
  const { error } = await q;
  if (error) throw new Error(`Approval recorded but ${label} update failed: ${error.message}`);
}

interface QueuedWebsitePublishProposal {
  kind: 'offer' | 'banner' | 'rate' | 'revalidate';
  offer?: Parameters<typeof upsertWebsiteOffer>[0] | null;
  banner?: Parameters<typeof upsertWebsiteBanner>[0] | null;
  rate?: Parameters<typeof upsertWebsiteBankRate>[0] | null;
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { decision?: unknown; note?: string };
    if (body.decision !== 'APPROVED' && body.decision !== 'REJECTED') {
      return NextResponse.json(
        { error: 'decision must be explicitly APPROVED or REJECTED.' },
        { status: 400 },
      );
    }
    const decision = body.decision;
    const safeNote = clampString(body.note, 1000);

    // Peek at approval type so MASTER_CHANGE routes through decideMasterChangeRequest (which also commits & syncs approval)
    const db = await getSupabaseAdmin();
    const { data: preview } = await db
      .from('owner_approvals')
      .select('id,approval_kind,reference_table,reference_id,status')
      .eq('id', id)
      .maybeSingle();

    if (preview?.reference_table === 'master_change_requests' && preview.status === 'PENDING') {
      const reqResult = await decideMasterChangeRequest(preview.reference_id, auth.user, decision, safeNote);
      const { data: refreshed } = await db.from('owner_approvals').select('*').eq('id', id).maybeSingle();
      return NextResponse.json({ ok: true, approval: refreshed ?? preview, masterChange: reqResult });
    }

    const updated = await decideOwnerApproval(id, auth.user, decision, safeNote);
    let websitePublished: Record<string, unknown> | null = null;

    // Sync downstream records when finalized
    if (updated.approval_kind === 'WEBSITE_PUBLISH') {
      const propKey = `website:publish_proposal:${updated.id}`;
      const proposal = await readSetting<QueuedWebsitePublishProposal | null>(propKey, null);
      if (updated.status === 'APPROVED' && proposal) {
        if (proposal.kind === 'offer' && proposal.offer) {
          const res = await upsertWebsiteOffer(proposal.offer, auth.user);
          websitePublished = { kind: 'offer', id: res.offer.id };
          await logAudit(auth.user, 'website_offers', res.offer.id, 'WEBSITE_OFFER_PUBLISHED_VIA_APPROVAL', { approvalId: updated.id });
        } else if (proposal.kind === 'banner' && proposal.banner) {
          const res = await upsertWebsiteBanner(proposal.banner, auth.user);
          websitePublished = { kind: 'banner', id: res.banner.id };
          await logAudit(auth.user, 'website_banners', res.banner.id, 'WEBSITE_BANNER_PUBLISHED_VIA_APPROVAL', { approvalId: updated.id });
        } else if (proposal.kind === 'rate' && proposal.rate) {
          const res = await upsertWebsiteBankRate(proposal.rate, auth.user);
          websitePublished = { kind: 'rate', id: res.rate.id };
          await logAudit(auth.user, 'website_bank_rates', res.rate.id, 'WEBSITE_RATE_PUBLISHED_VIA_APPROVAL', { approvalId: updated.id });
        } else if (proposal.kind === 'revalidate') {
          const res = await triggerWebsiteRevalidate();
          websitePublished = { kind: 'revalidate', triggered: res.triggered };
        }
        await deleteSetting(propKey).catch(() => undefined);
      } else if (updated.status === 'REJECTED') {
        await deleteSetting(propKey).catch(() => undefined);
      }
    } else if (updated.reference_table === 'payout_requests') {
      const nextStatus =
        updated.status === 'APPROVED'
          ? 'READY_TO_PAY'
          : updated.status === 'OWNER_1_APPROVED'
            ? 'OWNER_1_APPROVED'
            : 'REJECTED';
      await mustWrite('payout_requests', db.from('payout_requests').update({ status: nextStatus }).eq('id', updated.reference_id));
    } else if (updated.reference_table === 'delete_bin_requests') {
      if (updated.status === 'OWNER_1_APPROVED') {
        await mustWrite(
          'delete_bin_requests',
          db.from('delete_bin_requests').update({ status: 'OWNER_1_APPROVED' }).eq('id', updated.reference_id),
        );
      } else if (updated.status === 'APPROVED') {
        const { data: delReq } = await db
          .from('delete_bin_requests')
          .select('*')
          .eq('id', updated.reference_id)
          .maybeSingle();
        const allowedPurgeTables = new Set(['leads', 'mortgage_cases', 'case_documents', 'contacts']);
        if (delReq && allowedPurgeTables.has(delReq.entity_table)) {
          const safeEid = String(delReq.entity_id || '').replace(/[^\w.:-]/g, '_').slice(0, 96);
          if (delReq.entity_table === 'case_documents') {
            const { data: docRow } = await db
              .from('case_documents')
              .select('storage_path')
              .eq('id', delReq.entity_id)
              .maybeSingle();
            if (docRow?.storage_path) {
              await db.storage.from('client-vault').remove([docRow.storage_path]).catch(() => undefined);
            }
            const { error: delErr } = await db.from('case_documents').delete().eq('id', delReq.entity_id);
            if (delErr) throw new Error(`Purge failed for case_documents: ${delErr.message}`);
          } else if (delReq.entity_table === 'mortgage_cases') {
            const { data: caseDocs } = await db
              .from('case_documents')
              .select('storage_path')
              .eq('case_id', delReq.entity_id);
            const docPaths = (caseDocs ?? [])
              .map((d: { storage_path?: string | null }) => d.storage_path)
              .filter((p): p is string => Boolean(p));
            if (docPaths.length > 0) {
              await db.storage.from('client-vault').remove(docPaths).catch(() => undefined);
            }
            const { error: delErr } = await db.from('mortgage_cases').delete().eq('id', delReq.entity_id);
            if (delErr) throw new Error(`Purge failed for mortgage_cases: ${delErr.message}`);
            await db
              .from('app_settings')
              .delete()
              .in('key', [
                `bw_attachments:pipeline:${safeEid}`,
                `office:extras:page:pipeline_cases:${safeEid}`,
                `office:extras:page:pipeline:${safeEid}`,
              ])
              .then(() => undefined, () => undefined);
          } else if (delReq.entity_table === 'leads') {
            const { error: delErr } = await db.from('leads').delete().eq('id', delReq.entity_id);
            if (delErr) throw new Error(`Purge failed for leads: ${delErr.message}`);
            await db
              .from('app_settings')
              .delete()
              .in('key', [
                `bw_unified_lead:${safeEid}`,
                `bw_attachments:lead:${safeEid}`,
                `office:extras:page:crm_leads:${safeEid}`,
                `office:extras:page:crm:${safeEid}`,
              ])
              .then(() => undefined, () => undefined);
          } else if (delReq.entity_table === 'contacts') {
            const { error: delErr } = await db.from('contacts').delete().eq('id', delReq.entity_id);
            if (delErr) throw new Error(`Purge failed for contacts: ${delErr.message}`);
            await db
              .from('app_settings')
              .delete()
              .in('key', [`office:extras:master:contacts:${safeEid}`])
              .then(() => undefined, () => undefined);
          }
        }
        await mustWrite(
          'delete_bin_requests',
          db.from('delete_bin_requests').update({ status: 'PURGED', purged_at: new Date().toISOString() }).eq('id', updated.reference_id),
        );
      } else if (updated.status === 'REJECTED') {
        const { data: delReq } = await db
          .from('delete_bin_requests')
          .select('entity_table,entity_id')
          .eq('id', updated.reference_id)
          .maybeSingle();
        if (delReq && (delReq.entity_table === 'leads' || delReq.entity_table === 'mortgage_cases')) {
          await mustWrite(delReq.entity_table, db.from(delReq.entity_table).update({ deleted_soft: false }).eq('id', delReq.entity_id));
        }
        await mustWrite(
          'delete_bin_requests',
          db.from('delete_bin_requests').update({ status: 'RESTORED' }).eq('id', updated.reference_id),
        );
      }
    } else if (updated.reference_table === 'word_documents') {
      if (updated.status === 'APPROVED') {
        await mustWrite(
          'word_documents',
          db
            .from('word_documents')
            .update({ seal_status: 'Sealed', sealed_by: auth.user.id, sealed_at: new Date().toISOString() })
            .eq('id', updated.reference_id),
        );
      } else if (updated.status === 'REJECTED') {
        await mustWrite('word_documents', db.from('word_documents').update({ seal_status: 'Rejected' }).eq('id', updated.reference_id));
      }
    }

    return NextResponse.json({
      ok: true,
      approval: updated,
      ...(websitePublished ? { websitePublished } : {}),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Approval error';
    const status = msg.includes('DUPLICATE_OWNER_APPROVAL') ? 409 : msg.startsWith('Approval recorded but') ? 500 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
