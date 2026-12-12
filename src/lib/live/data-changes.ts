import { after } from 'next/server';
import { broadcastDataChanged } from './broadcast';

/*
 * Every database write made through the server's Supabase client is noted here (see supabase/admin.ts) and turned
 * into one "data changed" ping per area after the response is sent. Open web tabs and phones listening on the staff
 * topic refetch that area, so everyone sees the same data within a second instead of after the next poll.
 */

const TABLE_AREAS: Record<string, string> = {
  mortgage_cases: 'pipeline',
  bank_submissions: 'pipeline',
  case_documents: 'pipeline',
  case_valuations: 'pipeline',
  leads: 'leads',
  vault_leads: 'leads',
  contacts: 'leads',
  call_logs: 'leads',
  tasks: 'tasks',
  calendar_events: 'tasks',
  notifications: 'notifications',
  owner_approvals: 'approvals',
  delete_bin_requests: 'approvals',
  master_change_requests: 'approvals',
  attendance_events: 'team',
  daily_close_reports: 'team',
  field_visits: 'team',
  hr_leave_requests: 'team',
  users: 'staff',
  invoices: 'accounts',
  journal_entries: 'accounts',
  expenses: 'accounts',
  payout_requests: 'accounts',
  owner_commission_expenses: 'accounts',
  website_offers: 'website',
  website_banners: 'website',
  website_bank_rates: 'rates',
};

// Tables that never need a ping (logs, or already pinged by chat/calls).
const QUIET_TABLES = new Set(['audit_events', 'chat_messages', 'user_sessions']);

const SETTING_AREAS: Array<[prefix: string, area: string | null]> = [
  // housekeeping and per-person state: no ping
  ['lock:', null],
  ['bw_lock:', null],
  ['login_fail:', null],
  ['chat_', null],
  ['push_devices:', null],
  ['app_build:', null],
  ['office:screen_time:', null],
  ['office:meeting_signals:', null],
  ['auth:', null],
  ['call', null],
  // shared records
  ['case_login:', 'cases'],
  ['bw_unified_lead', 'leads'],
  ['bw_cold_call', 'cold-calls'],
  ['bw_day_log:', 'daylog'],
  ['task_meta:', 'tasks'],
  ['bw_attachments:', 'tasks'],
  ['bw_hr_', 'staff'],
  ['partner', 'partners'],
  ['website:', 'website'],
  ['live_market_rates', 'rates'],
  ['office:meetings:', 'meetings'],
  ['office:exp_claim:', 'expenses'],
  ['office:cmp_expense:', 'expenses'],
  ['office:petty_cash:', 'expenses'],
  ['office:', 'office'],
  ['company_', 'office'],
  ['owner:', 'office'],
];

export function areaForTable(table: string): string | null {
  if (QUIET_TABLES.has(table)) return null;
  return TABLE_AREAS[table] ?? null;
}

export function areaForSettingKey(key: string): string | null {
  for (const [prefix, area] of SETTING_AREAS) if (key.startsWith(prefix)) return area;
  return null; // unknown settings rows (UI preferences and the like) stay quiet
}

let pending = new Set<string>();
let flushScheduled = false;

async function flush() {
  flushScheduled = false;
  const areas = [...pending];
  pending = new Set();
  try {
    await broadcastDataChanged(areas);
  } finally {
    flushScheduled = false;
  }
}

function schedule() {
  if (flushScheduled) return;
  flushScheduled = true;
  // Register synchronously inside the Next.js request context so serverless Lambdas stay alive until flush completes.
  try {
    after(flush);
  } catch {
    setTimeout(() => void flush(), 0);
  }
}

/** Records that `table` was written; for app_settings pass the row(s) or key so the area is known. */
export function noteDataChange(table: string, rowsOrKey?: unknown): void {
  if (process.env.VITEST === 'true' && process.env.BW_TEST_LIVE_PINGS !== 'true') return;
  const areas: string[] = [];
  if (table === 'app_settings') {
    const rows = Array.isArray(rowsOrKey) ? rowsOrKey : [rowsOrKey];
    for (const r of rows) {
      const key = typeof r === 'string' ? r : (r as { key?: unknown } | null)?.key;
      const area = typeof key === 'string' ? areaForSettingKey(key) : null;
      if (area) areas.push(area);
    }
  } else {
    const area = areaForTable(table);
    if (area) areas.push(area);
  }
  if (areas.length === 0) return;
  for (const a of areas) pending.add(a);
  schedule();
}
