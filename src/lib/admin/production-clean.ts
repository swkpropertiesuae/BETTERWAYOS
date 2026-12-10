import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';

/**
 * Operational tables wiped during a Commercial Production Clean Reset.
 * Ordered child-first to satisfy foreign-key constraints.
 * NEVER touches `users` (staff & owner accounts/passwords), `audit_events` (immutable audit ledger),
 * `hr_staff_compliance`, `office_branches`, `banks`, `communities`, `developers`, or `roles_permissions`.
 */
export const OPERATIONAL_TABLES_TO_CLEAN: readonly string[] = [
  'case_documents',
  'case_valuations',
  'bank_submissions',
  'closing_cheque_ledger',
  'closing_forensic_dossiers',
  'owner_commission_expenses',
  'forensic_field_reports',
  'client_messages',
  'call_logs',
  'tasks',
  'calendar_events',
  'compliance_checks',
  'payout_requests',
  'invoices',
  'journal_entries',
  'expenses',
  'privacy_fast_track_docs',
  'privacy_fast_track_invoices',
  'privacy_fast_track_jobs',
  'delete_bin_requests',
  'word_documents',
  'attendance_events',
  'daily_close_reports',
  'hr_leave_requests',
  'chat_messages',
  'field_visits',
  'notifications',
  'vault_leads',
  'master_change_requests',
  'social_campaigns',
  'case_study_scenarios',
  'mortgage_cases',
  'leads',
  'contacts',
] as const;

export const PROTECTED_STAFF_AND_MASTER_TABLES: readonly string[] = [
  'users',
  'audit_events',
  'hr_staff_compliance',
  'office_branches',
  'roles_permissions',
  'departments',
  'banks',
  'communities',
  'developers',
  'currencies',
  'vat_codes',
  'chart_of_accounts',
  'payment_terms',
  'document_checklists',
  'document_templates',
  'audit_events',
  'owner_approvals',
] as const;

const OPERATIONAL_SETTING_EXACT_KEYS = [
  'bw_unified_leads_v1',
  'bw_cold_calling_v1',
  'bw_case_logins_v1',
  'office:exp_hub:meta',
  'office:expenses_petty_cash_v1',
  'office:sticky_board_pinned',
  'office:sticky_board_state',
  'office:invoices',
  'office:commissions',
  'office:warnings',
  'office:notes',
  'zadarma_active_calls',
  'zadarma_cdr_log',
];

const OPERATIONAL_SETTING_PREFIXES = [
  'case_login:',
  'bw_unified_lead:',
  'bw_cold_call:',
  'bw_vault_lead:',
  'task_meta:',
  'bw_attachments:',
  'partner_account:',
  'lock:',
  'login_fail:',
  'chat_typing:',
  'office:exp_claim:',
  'office:cmp_expense:',
  'office:petty_cash:',
  'office:invoices:',
  'office:commissions:',
  'office:warnings:',
  'office:meetings:',
  'office:meeting_signals:',
  'office:tasks:',
  'office:notes:',
  'office:alerts:',
  'office:extras:page:',
  'office:extras:master:',
  'office:screen_time:',
  'auth:qr_challenge:',
  'auth:pw_reset_',
  'website:form_submissions:',
  'website:live_chat:',
  'website:publish_proposal:',
  'screen_time:',
  'home_sticky:',
  'office:desk:',
  'office:custom_storage:',
  'lock:',
  'login_fail:',
  'office:backup:',
];

const LOCAL_TMP_FILES = [
  'betterway-os-unified-leads-v1.json',
  'betterway-os-case-logins-v42.json',
  'betterway-os-cold-calling-v1.json',
  'betterway-os-office-settings-dev.json',
  'betterway-os-expenses-petty-cash-v1.json',
];

export const PRODUCTION_CLEAN_CONFIRM_PHRASE = 'RESET_PRODUCTION_KEEP_STAFF_ONLY';

export interface ProductionCleanReport {
  ok: true;
  preservedStaffCount: number;
  preservedStaffEmails: string[];
  clearedTables: string[];
  skippedTables: Array<{ table: string; reason: string }>;
  clearedSettingKeysCount: number;
  clearedLocalTmpFiles: string[];
  officeWifiLockedTo: string;
  executedAt: string;
}

export async function runProductionCleanReset(): Promise<ProductionCleanReport> {
  const clearedTables: string[] = [];
  const skippedTables: Array<{ table: string; reason: string }> = [];
  let clearedSettingKeysCount = 0;

  if (usesSharedDatabase()) {
    const db = await getSupabaseAdmin();

    for (const table of OPERATIONAL_TABLES_TO_CLEAN) {
      try {
        // Delete all rows safely using non-null primary key check
        const { error } = await db.from(table).delete().not('id', 'is', null);
        if (error) {
          // Fallback for tables without 'id' column (e.g. composite key)
          const retry = await db.from(table).delete().neq('created_at', '1900-01-01T00:00:00Z');
          if (retry.error) {
            skippedTables.push({ table, reason: retry.error.message });
          } else {
            clearedTables.push(table);
          }
        } else {
          clearedTables.push(table);
        }
      } catch (err: unknown) {
        skippedTables.push({ table, reason: err instanceof Error ? err.message : 'delete failed' });
      }
    }

    // Clear operational app_settings keys in batches of 100 while keeping TRN, IBANs, EIBOR, theme & push tokens
    try {
      const allKeys: string[] = [];
      for (let offset = 0; offset < 50_000; offset += 1000) {
        const { data: page } = await db
          .from('app_settings')
          .select('key')
          .order('key', { ascending: true })
          .range(offset, offset + 999);
        if (!page || page.length === 0) break;
        for (const r of page) allKeys.push(String(r.key));
        if (page.length < 1000) break;
      }
      const keysToDelete = allKeys.filter(
        (k) =>
          OPERATIONAL_SETTING_EXACT_KEYS.includes(k) ||
          OPERATIONAL_SETTING_PREFIXES.some((p) => k.startsWith(p)),
      );
      const BATCH_SIZE = 100;
      for (let i = 0; i < keysToDelete.length; i += BATCH_SIZE) {
        const batch = keysToDelete.slice(i, i + BATCH_SIZE);
        const { error } = await db.from('app_settings').delete().in('key', batch);
        if (!error) clearedSettingKeysCount += batch.length;
      }
    } catch {
      /* ignore app_settings cleanup errors */
    }

    // Ensure office Wi-Fi branch stays locked to Betterway_Mortgage
    await db
      .from('office_branches')
      .update({
        wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
        wifi_bssid: OFFICIAL_OFFICE_WIFI.referenceStationMac,
        office_ip_cidr: OFFICIAL_OFFICE_WIFI.defaultAllowedCidr,
        wifi_lock_enabled: true,
        geofence_lock_enabled: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', OFFICIAL_OFFICE_WIFI.branchId)
      .then(() => undefined, () => undefined);
  }

  // Clear local fallback temp JSON caches if present
  const clearedLocalTmpFiles: string[] = [];
  for (const name of LOCAL_TMP_FILES) {
    const full = path.join(os.tmpdir(), name);
    try {
      if (fs.existsSync(full)) {
        fs.unlinkSync(full);
        clearedLocalTmpFiles.push(name);
      }
    } catch {
      /* ignore */
    }
  }

  return {
    ok: true,
    preservedStaffCount: OFFICIAL_ROSTER.length,
    preservedStaffEmails: OFFICIAL_ROSTER.map((s) => s.email),
    clearedTables,
    skippedTables,
    clearedSettingKeysCount,
    clearedLocalTmpFiles,
    officeWifiLockedTo: `${OFFICIAL_OFFICE_WIFI.ssid} (${OFFICIAL_OFFICE_WIFI.lanCidr})`,
    executedAt: new Date().toISOString(),
  };
}
