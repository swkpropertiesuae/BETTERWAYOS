/**
 * Betterway OS navigation — same sections, order, names and placement as SWKOS (`src/web/swk/nav.ts`),
 * pointed at the Betterway mortgage pages. One section = one app on the launcher and one sidebar;
 * its items are the sidebar links and the numbered workflow steps above each page.
 */
import {
  BadgeCheck,
  BellRing,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Contact,
  Crown,
  Database,
  FileCheck2,
  FileCode2,
  FileLock2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Flame,
  Gavel,
  Globe,
  HandCoins,
  Handshake,
  History,
  Home,
  KanbanSquare,
  Landmark,
  Languages,
  LayoutDashboard,
  ListChecks,
  LayoutGrid,
  StickyNoteIcon as StickyNote,
  Mail,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Navigation,
  Palette,
  Percent,
  PhoneCall,
  Plane,
  QrCode,
  Radio,
  Receipt,
  Scale,
  ScanText,
  Search,
  Settings,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Video,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from '@/components/ui/icons';

/** Who may open an item. Mirrors the access the old top bar applied. */
export type NavAccess = 'all' | 'owner' | 'admin' | 'pipeline' | 'website';
export type NavItem = { label: string; to: string; icon: LucideIcon; access?: NavAccess; desc?: string; group?: string };
export type NavSection = { key: string; label: string; items: NavItem[] };
export type AppTone = 'navy' | 'champ' | 'oasis' | 'ocean' | 'dune' | 'plum';
export type NavUser = { role?: string | null; isOwner?: boolean | null } | null | undefined;

export const LAUNCHER_CATEGORIES: Array<{ id: string; title: string; subtitle: string; keys: string[] }> = [
  {
    id: 'work',
    title: 'Daily work',
    subtitle: 'Leads, cases, bank proposals and client documents — the mortgage pipeline from first message to commission',
    keys: ['daily', 'cases', 'clients', 'operations', 'home'],
  },
  {
    id: 'office',
    title: 'Office',
    subtitle: 'Team chat and calls, accounts and commissions, staff and attendance',
    keys: ['messages', 'finance', 'team'],
  },
  {
    id: 'setup',
    title: 'Owner & setup',
    subtitle: 'Owner view, playbook and templates, company records and settings',
    keys: ['compliance', 'owner', 'admin'],
  },
];

/**
 * Eight sections, built around the case pipeline. Pages that are no longer in the menu still open by URL;
 * the Owner can hide any item or whole section for staff from Customise UI.
 */
export const NAV: NavSection[] = [
  {
    key: 'cases',
    label: 'Cases',
    items: [
      { label: 'Cases board', to: '/os/cases', icon: KanbanSquare, access: 'pipeline', desc: 'Every lead and case by stage — drag to move' },
      { label: 'New lead', to: '/os/cases?new=1', icon: UserPlus, access: 'pipeline', desc: 'Location, residency, employment — then the right documents and rules' },
      { label: 'Proposal maker', to: '/os/mortgage-desk', icon: FileSpreadsheet, access: 'pipeline', desc: 'Full 2–4 bank proposal on letterhead (PDF / Excel)' },
      { label: 'Eligibility', to: '/os/mortgage-desk?tab=matcher', icon: Zap, access: 'pipeline', desc: 'Which banks can lend, by CBUAE rules' },
      { label: 'Statements, DBR & CTO', to: '/os/mortgage-desk?tab=statement', icon: FileText, access: 'pipeline', desc: 'DBR, credit-card reducer, turnover and average balance' },
      { label: 'Valuations', to: '/os/mortgage-desk?tab=schedule', icon: CalendarClock, access: 'pipeline', desc: 'Valuation schedule and bank deadlines' },
      { label: 'Calculators', to: '/os/calculators', icon: Calculator, access: 'pipeline', desc: 'EMI, DBR, LTV, DLD cash-to-close and buyout' },
    ],
  },
  {
    key: 'daily',
    label: 'Daily desk',
    items: [
      { label: 'Today', to: '/os/daily', icon: StickyNote, desc: 'Sales activity notes, login notes and proposals of the day' },
      { label: 'Quick proposal & eligibility', to: '/os/daily?tab=calculator', icon: Calculator, access: 'pipeline', desc: 'Eligibility for every bank and a 2–4 bank proposal' },
      { label: 'Sales activity', to: '/os/daily?tab=sales_activity', icon: Target, desc: 'Calls, visits, docs received, logins, follow-ups, disbursals' },
      { label: 'Sales targets', to: '/os/daily?tab=sales_targets', icon: Trophy, desc: 'Daily target per advisor' },
      { label: 'Logins & pre-approvals', to: '/os/daily?tab=logins', icon: FileCheck2, access: 'pipeline', desc: 'Bank, loan, pre-approved amount, condition, bank requirements' },
      { label: 'Proposals of the day', to: '/os/daily?tab=proposals_today', icon: FileSpreadsheet, access: 'pipeline', desc: 'Every proposal sent today' },
      { label: 'Next-day plan', to: '/os/daily?tab=next_day_plan', icon: ListChecks, desc: 'Tomorrow’s calls, visits, tie-ups and social posts' },
      { label: 'Daily report', to: '/os/daily?tab=daily_report', icon: ClipboardList, desc: 'End-of-day numbers per advisor' },
    ],
  },
  {
    key: 'operations',
    label: 'Operations',
    items: [
      { label: 'Deal desk — mandate & KFS', to: '/os/deals', icon: FileSignature, access: 'pipeline', desc: 'Signed mandate, fee disclosure and bank KFS' },
      { label: 'Valuations', to: '/os/deals?tab=valuations', icon: CalendarClock, access: 'pipeline', desc: 'Requests, fee, inspection, value, repeats' },
      { label: 'Developer NOC & SOA', to: '/os/deals?tab=developer_noc', icon: Building2, access: 'pipeline', desc: 'Statement of account and NOC per unit' },
      { label: 'Trustee & transfer', to: '/os/deals?tab=transfers', icon: Landmark, access: 'pipeline', desc: 'Appointments, DLD fees and title deed' },
      { label: 'Manager’s cheques', to: '/os/deals?tab=managers_cheques', icon: Wallet, access: 'pipeline', desc: 'Payee, amount, bank and status' },
      { label: 'Rate-reset watch', to: '/os/deals?tab=rate_reset', icon: History, access: 'pipeline', desc: 'Fixed periods ending — buyout opportunities' },
      { label: 'Referral partners', to: '/os/deals?tab=partners', icon: Handshake, access: 'pipeline', desc: 'Agencies, RERA ORN/BRN and shares' },
      { label: 'Withdrawals & refunds', to: '/os/deals?tab=refunds', icon: Scale, access: 'pipeline', desc: 'Withdrawn cases and refunds' },
      { label: 'Coordinator', to: '/os/operations', icon: ClipboardCheck, access: 'pipeline', desc: 'Documents, logins, pre-approval, valuation, FOL, disbursal, title deed' },
      { label: 'Disbursed', to: '/os/operations?tab=disbursed', icon: Banknote, access: 'pipeline', desc: 'Disbursals by month' },
      { label: 'Bank payouts', to: '/os/operations?tab=payouts', icon: HandCoins, access: 'admin', desc: 'Bank payout, advisor and 3rd-party shares' },
      { label: 'Bank rates — today', to: '/os/banks', icon: Percent, access: 'pipeline', desc: 'Current rates, fees and insurance per bank' },
      { label: 'Bank matrix', to: '/os/banks?tab=matrix_salaried', icon: Landmark, access: 'pipeline', desc: 'Bank policies side by side: salaried, self-employed, non-resident, commercial' },
      { label: 'Bank contacts', to: '/os/banks?tab=bank_contacts', icon: Contact, access: 'pipeline', desc: 'RM and escalation contacts' },
    ],
  },
  {
    key: 'compliance',
    label: 'Compliance',
    items: [
      { label: 'Licences & statutory calendar', to: '/os/uae-compliance', icon: CalendarCheck, access: 'admin', desc: 'Trade licence, RERA cards, tax, goAML, AML policy, UBO, insurance' },
      { label: 'Client KYC & due diligence', to: '/os/uae-compliance?tab=kyc_cdd', icon: ShieldCheck, access: 'pipeline', desc: 'ID, source of funds, PEP, risk rating, EDD' },
      { label: 'Sanctions screening log', to: '/os/uae-compliance?tab=sanctions_log', icon: Search, access: 'pipeline', desc: 'UAE Local Terrorist List and UN list checks' },
      { label: 'Suspicious transaction reports', to: '/os/uae-compliance?tab=str_reports', icon: ShieldAlert, access: 'admin', desc: 'MLRO only — goAML reports' },
      { label: 'Data consent & requests', to: '/os/uae-compliance?tab=data_consent', icon: FileLock2, access: 'pipeline', desc: 'PDPL consent and client data requests' },
      { label: 'Complaints', to: '/os/uae-compliance?tab=complaints', icon: MessageCircle, access: 'pipeline', desc: 'Complaint log and outcomes' },
      { label: 'Staff licences & training', to: '/os/uae-compliance?tab=staff_licences', icon: BadgeCheck, access: 'admin', desc: 'Broker cards, AML training, visa and ID expiries' },
      { label: 'KYC checks & sanctions list', to: '/os/compliance', icon: Gavel, access: 'admin', desc: 'Database KYC checks, sanctions list upload and audit log' },
    ],
  },
  {
    key: 'clients',
    label: 'Clients',
    items: [
      { label: 'Leads & enquiries', to: '/os/crm', icon: UserPlus, access: 'pipeline', desc: 'Website and WhatsApp enquiries, routing and assigned clients' },
      { label: 'Contacts', to: '/os/crm?tab=contacts', icon: Users, access: 'pipeline', desc: 'Borrowers, co-borrowers and guarantors' },
      { label: 'WhatsApp', to: '/os/crm?tab=whatsapp', icon: MessageCircle, access: 'pipeline', desc: 'Client WhatsApp threads' },
      { label: 'Follow-ups', to: '/os/crm?tab=followups', icon: CalendarCheck, access: 'pipeline', desc: 'Callbacks, meetings and activity log' },
      { label: 'Client documents', to: '/os/vault', icon: FileLock2, access: 'pipeline', desc: 'Passport, Emirates ID, payslips and statements per client' },
    ],
  },
  {
    key: 'home',
    label: 'Dashboard',
    items: [
      { label: 'Business dashboard', to: '/os/dashboard', icon: LayoutDashboard, desc: 'Cases by stage, disbursals, commissions and alerts' },
      { label: 'Team today', to: '/os/command-center', icon: Radio, access: 'pipeline', desc: 'Who is in, tasks, alerts and calendar' },
    ],
  },
  {
    key: 'messages',
    label: 'Chat & calls',
    items: [
      { label: 'Team chat', to: '/os/inside', icon: MessagesSquare, desc: 'Team channels and direct messages' },
      { label: 'Phone', to: '/os/sip-calls', icon: PhoneCall, desc: 'Office phone with masked calling' },
      { label: 'Meetings', to: '/os/meetings', icon: Video, desc: 'Video calls, Google Meet and Zoom' },
    ],
  },
  {
    key: 'finance',
    label: 'Accounts',
    items: [
      { label: 'Tax invoices', to: '/os/accounts', icon: Receipt, access: 'admin', desc: 'Bank and client VAT invoices' },
      { label: 'Receipts', to: '/os/accounts?tab=receipts', icon: HandCoins, access: 'admin', desc: 'Bank payouts received' },
      { label: 'Commissions', to: '/os/accounts?tab=commissions', icon: Percent, access: 'admin', desc: 'Advisor commission splits and payouts' },
      { label: 'Payments & bills', to: '/os/accounts?tab=payments', icon: Banknote, access: 'admin', desc: 'Outgoing transfers and supplier bills' },
      { label: 'Profit & VAT', to: '/os/accounts?tab=reports', icon: Wallet, access: 'admin', desc: 'P&L, ledger and UAE VAT 201' },
      { label: 'Invoice maker', to: '/os/office?tab=invoices', icon: FileText, access: 'admin', desc: 'VAT invoice on letterhead' },
    ],
  },
  {
    key: 'team',
    label: 'Team',
    items: [
      { label: 'Team directory', to: '/os/employees', icon: Contact, desc: 'Staff, job roles and access' },
      { label: 'Staff records', to: '/os/hr-records', icon: FileLock2, desc: 'Employees, leave, attendance and salary registers' },
      { label: 'Attendance', to: '/os/employees?tab=attendance_log', icon: Clock, desc: 'Daily check-in and check-out' },
      { label: 'Office check-in', to: '/os/employees?tab=qr_desk', icon: QrCode, desc: 'Reception QR code' },
      { label: 'Leave', to: '/os/employees?tab=leaves', icon: Plane, desc: 'Annual and sick leave' },
      { label: 'Payroll (WPS)', to: '/os/employees?tab=payroll', icon: Banknote, desc: 'Salary slips' },
      { label: 'Field visits', to: '/os/field-gps', icon: Navigation, desc: 'Bank, valuation and trustee visits with location' },
      { label: 'Notes & alarms', to: '/os/office', icon: BellRing, desc: 'Sticky notes, reminders and alarms' },
    ],
  },
  {
    key: 'owner',
    label: 'Owner',
    items: [
      { label: 'Owner home', to: '/os/place', icon: Crown, access: 'owner', desc: 'Team to-dos and today’s numbers' },
      { label: 'Decisions', to: '/os/corner?tab=approvals', icon: CheckCheck, access: 'owner', desc: 'Approve or reject requests' },
      { label: 'Live bank rates', to: '/os/place?tab=rates', icon: Landmark, access: 'owner', desc: 'Bank rates, EIBOR and FX' },
      { label: 'Commissions & expenses', to: '/os/place?tab=commissions', icon: Percent, access: 'owner', desc: 'Bank payouts, advisor shares and expenses' },
      { label: 'Owner vault', to: '/os/place?tab=vault', icon: ShieldCheck, access: 'owner', desc: 'Private documents' },
    ],
  },
  {
    key: 'admin',
    label: 'Settings',
    items: [
      { label: 'Playbook & templates', to: '/os/playbook', icon: BookOpen, access: 'pipeline', desc: 'Stages, checklists, profile rules, documents, messages, bank payouts' },
      { label: 'All registers & forms', to: '/os/registers', icon: LayoutGrid, desc: 'Create registers and forms; add, hide or delete any column' },
      { label: 'Company records', to: '/os/master-log', icon: Database, access: 'admin', desc: 'Banks, developers, communities, branches' },
      { label: 'Website', to: '/os/website-studio', icon: Globe, access: 'website', desc: 'Rates and offers on betterwaymortgages.com' },
      { label: 'Tools', to: '/os/utilities', icon: Wrench, desc: 'Word editor, PDF tools, translator, search' },
      { label: 'Company settings', to: '/os/settings', icon: Settings, access: 'admin', desc: 'Office Wi-Fi, check-in and website sync' },
      { label: 'Roles & access', to: '/os/master-log/roles_permissions', icon: Settings2, access: 'admin', desc: 'Who can see and change what' },
    ],
  },
];

export const APP_META: Record<string, { blurb: string; icon: LucideIcon; tone: AppTone }> = {
  daily: { blurb: 'Sticky notes, targets, logins, proposals of the day, plans and reports', icon: StickyNote, tone: 'champ' },
  compliance: { blurb: 'UAE licences, KYC, sanctions, goAML, data consent and complaints', icon: ShieldCheck, tone: 'dune' },
  operations: { blurb: 'Deal desk, coordinator, disbursals, payouts, bank rates and matrix', icon: ClipboardCheck, tone: 'navy' },
  cases: { blurb: 'Leads to commission: board, proposals, eligibility and calculators', icon: KanbanSquare, tone: 'oasis' },
  clients: { blurb: 'Enquiries, contacts, WhatsApp, follow-ups and documents', icon: Users, tone: 'ocean' },
  home: { blurb: 'Business numbers and who is doing what today', icon: LayoutDashboard, tone: 'navy' },
  messages: { blurb: 'Team chat, office phone and meetings', icon: MessagesSquare, tone: 'oasis' },
  finance: { blurb: 'Invoices, payouts, commissions and VAT', icon: Wallet, tone: 'champ' },
  team: { blurb: 'Staff, attendance, leave, payroll and field visits', icon: Contact, tone: 'ocean' },
  owner: { blurb: 'Owner home, decisions, live rates and private vault', icon: Crown, tone: 'champ' },
  admin: { blurb: 'Playbook, templates, records, compliance and settings', icon: Settings2, tone: 'plum' },
};

export const QUICK_CREATE: { label: string; desc: string; to: string; icon: LucideIcon; access?: NavAccess }[] = [
  { label: 'New lead', desc: 'Start a case from the first message', to: '/os/cases?new=1', icon: UserPlus, access: 'pipeline' },
  { label: 'Bank proposal', desc: 'Compare 2–4 banks for a client', to: '/os/mortgage-desk', icon: FileSpreadsheet, access: 'pipeline' },
  { label: 'Book valuation', desc: 'Schedule a property valuation', to: '/os/mortgage-desk?tab=schedule', icon: CalendarClock, access: 'pipeline' },
  { label: 'Field visit', desc: 'Start a bank or trustee visit', to: '/os/field-gps', icon: Navigation },
];

export function canSee(access: NavAccess | undefined, user: NavUser): boolean {
  if (!user) return false;
  const role = user.role ?? '';
  const admin = role === 'OWNER' || role === 'OFFICE_ADMIN';
  switch (access ?? 'all') {
    case 'owner':
      return Boolean(user.isOwner);
    case 'admin':
      return admin;
    case 'pipeline':
      return role !== 'HR_MANAGER' && role !== 'IT_MARKETING';
    case 'website':
      return admin || role === 'IT_MARKETING';
    default:
      return true;
  }
}

/** The section and item for a URL; an item with `?tab=` wins only on an exact match (as in SWKOS). */
export function findNav(pathname: string, search = ''): { section: NavSection; item: NavItem } | null {
  const tab = new URLSearchParams(search).get('tab');
  const full = tab ? `${pathname}?tab=${tab}` : pathname;
  let best: { section: NavSection; item: NavItem } | null = null;
  for (const section of NAV)
    for (const item of section.items) {
      if (item.to === full) return { section, item };
      const p = item.to.split('?')[0]!;
      if (!item.to.includes('?') && (pathname === p || pathname.startsWith(p + '/')) && (!best || p.length > best.item.to.length)) best = { section, item };
    }
  return best;
}

export type LauncherApp = { key: string; label: string; blurb: string; icon: LucideIcon; tone: AppTone; items: NavItem[]; landing: string };

/** Owner-hidden menu entries apply to everyone but the Owner, who still sees them to switch them back on. */
export function hiddenFor(user: NavUser, hiddenNav: readonly string[] = []): Set<string> {
  return new Set(user?.role === 'OWNER' ? [] : hiddenNav);
}

export function launcherApps(user: NavUser, hiddenNav: readonly string[] = []): LauncherApp[] {
  const hidden = hiddenFor(user, hiddenNav);
  const out: LauncherApp[] = [];
  for (const s of NAV) {
    if (hidden.has(`app:${s.key}`)) continue;
    const items = s.items.filter((i) => canSee(i.access, user) && !hidden.has(i.to));
    const meta = APP_META[s.key];
    if (!items.length || !meta) continue;
    out.push({ key: s.key, label: s.label, ...meta, items, landing: items[0]!.to });
  }
  return out;
}
