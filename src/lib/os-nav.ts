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
  StickyNoteIcon as StickyNote,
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
    id: 'internal',
    title: '1. Internal Dashboard & Owner Suite',
    subtitle: 'Owner unified desk, daily sales & login desk, KPIs, internal chat and office phone',
    keys: ['shabib_corner', 'command', 'dashboard', 'messages', 'phone'],
  },
  {
    id: 'crm',
    title: '2. CRM — Leads, Cases & Deals',
    subtitle: 'CRM leads, Cases board & editable Playbook, Mortgage Desk & Bank Matrix, and Deal Desk closing registers',
    keys: ['clients', 'pipeline', 'mortgage_desk', 'sales'],
  },
  {
    id: 'erp',
    title: '3. ERP — Accounts, Vault, Records & Compliance',
    subtitle: 'Invoices, commissions, VAT, client documents, core registries, custom registers and UAE statutory compliance',
    keys: ['finance', 'vault', 'master_log', 'compliance'],
  },
  {
    id: 'hrm',
    title: '4. HRM — Team & Field Operations',
    subtitle: 'Staff directory, QR attendance, leave, visas, WPS payroll, HR registers and GPS field visits',
    keys: ['team', 'field'],
  },
  {
    id: 'social',
    title: '5. Social Media & Website Management',
    subtitle: 'Public website rates, offers, forms sync and social media publishing',
    keys: ['website'],
  },
  {
    id: 'tools',
    title: '6. Utility Tools, AI & Settings',
    subtitle: 'Word & PDF studio, 12 UAE mortgage calculators, AI playbook and company settings',
    keys: ['tools', 'ai_lab', 'admin'],
  },
];

export const NAV: NavSection[] = [
  {
    key: 'messages',
    label: 'Betterway Inside',
    items: [
      { label: '# attendance-checkin', to: '/os/inside', icon: MessagesSquare, desc: 'Live feed of reception QR check-ins' },
      { label: '# general-desk', to: '/os/inside?tab=general', icon: MessagesSquare, desc: 'Company announcements and team huddles' },
      { label: '# bank-rm-updates', to: '/os/inside?tab=bank-desk', icon: Landmark, desc: 'Bank rate changes, promos and RM desk updates' },
      { label: '# pre-approvals', to: '/os/inside?tab=pre-approvals', icon: FileCheck2, desc: 'Steps 01–06 submissions and pre-approval sign-offs' },
      { label: '# valuations-and-fol', to: '/os/inside?tab=progression', icon: CalendarClock, desc: 'Steps 07–09 valuations, FOL and developer NOCs' },
      { label: '# disbursals-payouts', to: '/os/inside?tab=disbursals', icon: Banknote, desc: 'Steps 10–12 transfers, manager cheques and DSA invoices' },
      { label: '# urgent-alerts-sos', to: '/os/inside?tab=urgent-alerts', icon: ShieldAlert, desc: 'SLA escalations and field SOS alerts' },
      { label: '# owners-private', to: '/os/inside?tab=owners-private', icon: Crown, access: 'owner', desc: 'Private channel for the Owners' },
    ],
  },
  {
    key: 'phone',
    label: 'Betterway Phone',
    items: [
      { label: 'Betterway Phone & Dialer', to: '/os/sip-calls', icon: PhoneCall, desc: 'Softphone and live dialer with masked calling' },
      { label: 'Video & Team Meetings', to: '/os/meetings', icon: Video, desc: 'In-house network video calls, team meetings, Google Meet & Zoom' },
      { label: 'Extensions & bank RMs', to: '/os/sip-calls?tab=directory', icon: Users, desc: 'Staff extensions and direct bank RM numbers' },
      { label: 'Call history', to: '/os/sip-calls?tab=history', icon: History, desc: 'Call log and recordings' },
      { label: 'SIP trunk & PBX', to: '/os/sip-calls?tab=trunk', icon: Settings2, desc: 'Trunk and PBX settings' },
    ],
  },
  {
    key: 'shabib_corner',
    label: 'Owner',
    items: [
      // 1. Owner Overview & Approvals
      { group: '1. Owner Overview', label: 'Owner Home', to: '/os/place', icon: Home, access: 'owner', desc: 'Team to-dos and today’s numbers' },
      { group: '1. Owner Overview', label: 'Decisions', to: '/os/corner?tab=approvals', icon: CheckCheck, access: 'owner', desc: 'Approve or reject every request in one list' },
      { group: '1. Owner Overview', label: 'Owner Workspace', to: '/os/corner', icon: Crown, access: 'owner', desc: '1–12 mortgage playbook and executive Kanban' },

      // 2. Team & Daily Operations
      { group: '2. Daily Team & Field', label: 'Next-Day Plan & Report', to: '/os/place?tab=daily-plan', icon: ListChecks, access: 'owner', desc: 'Saved daily staff plans and end-of-day reports' },
      { group: '2. Daily Team & Field', label: 'Verified Field Meetings', to: '/os/place?tab=visits', icon: MapPin, access: 'owner', desc: 'Bank, valuation and developer visits with GPS' },

      // 3. Private Deals & Disbursals
      { group: '3. Private Deals & Disbursals', label: 'Private Deals', to: '/os/corner?tab=fasttrack', icon: Flame, access: 'owner', desc: 'Urgent and VIP cases only the Owner sees' },
      { group: '3. Private Deals & Disbursals', label: 'Disbursal Closing Files', to: '/os/place?tab=closings', icon: ClipboardCheck, access: 'owner', desc: 'Step-by-step files and cheques for each closing' },
      { group: '3. Private Deals & Disbursals', label: 'Bulk Client Upload', to: '/os/corner?tab=bulkai', icon: Sparkles, access: 'owner', desc: 'Import a sheet or WhatsApp list into leads' },

      // 4. Owner Vault, Docs, KYC & APL
      { group: '4. Vault, Docs & APL', label: 'Owner & Client Vault', to: '/os/place?tab=vault', icon: FileLock2, access: 'owner', desc: 'Passports, Emirates IDs, statements and FOL files' },
      { group: '4. Vault, Docs & APL', label: 'Mortgage Forms & KYC', to: '/os/place?tab=legal', icon: FileSignature, access: 'owner', desc: 'Salaried & Self-Employed KYC forms, mandates and KFS' },
      { group: '4. Vault, Docs & APL', label: 'APL Projects & Brochures', to: '/os/place?tab=catalog', icon: Building2, access: 'owner', desc: 'Bank-approved projects and client brochures' },
      { group: '4. Vault, Docs & APL', label: 'Company Records & Banks', to: '/os/place?tab=records', icon: Database, access: 'owner', desc: 'Partner banks, developers, communities and branches' },

      // 5. Live Bank Rates, CTO & Average Balance
      { group: '5. Live Rates & Credit Tools', label: 'Live Bank Rates & Sync', to: '/os/place?tab=rates', icon: Landmark, access: 'owner', desc: 'Updated 14-bank rates, live FX & EIBOR sync' },
      { group: '5. Live Rates & Credit Tools', label: 'Salaried/SE, CTO & Avg Bal', to: '/os/place?tab=credit-tools', icon: Calculator, access: 'owner', desc: 'Required client info, 6M CTO & daily average balance' },

      // 6. Finance, Commissions & VAT
      { group: '6. Finance & Accounts', label: 'Commissions & Expenses', to: '/os/place?tab=commissions', icon: Percent, access: 'owner', desc: 'Bank DSA payouts, advisor shares and expenses' },
      { group: '6. Finance & Accounts', label: 'Combined Accounts & VAT', to: '/os/corner?tab=vat', icon: Wallet, access: 'owner', desc: 'Profit, loss and UAE VAT 201 including private deals' },
    ],
  },
  {
    key: 'command',
    label: 'Daily Desk & Team',
    items: [
      { group: '1. Daily Desk (Saved)', label: 'Today’s Desk', to: '/os/daily', icon: StickyNote, desc: 'Sales activity notes, login notes and proposals of the day' },
      { group: '1. Daily Desk (Saved)', label: 'Quick Proposal & Eligibility', to: '/os/daily?tab=calculator', icon: Calculator, access: 'pipeline', desc: 'Fast bank eligibility check and 2–4 bank proposal' },
      { group: '1. Daily Desk (Saved)', label: 'Sales Activity', to: '/os/daily?tab=sales_activity', icon: Target, desc: 'Calls, visits, docs received, logins, follow-ups and disbursals' },
      { group: '1. Daily Desk (Saved)', label: 'Sales Targets', to: '/os/daily?tab=sales_targets', icon: Trophy, desc: 'Daily targets per advisor' },
      { group: '1. Daily Desk (Saved)', label: 'Logins & Pre-Approvals', to: '/os/daily?tab=logins', icon: FileCheck2, access: 'pipeline', desc: 'Bank, loan, pre-approved amount, conditions and bank needs' },
      { group: '1. Daily Desk (Saved)', label: 'Proposals of the Day', to: '/os/daily?tab=proposals_today', icon: FileSpreadsheet, access: 'pipeline', desc: 'Every proposal sent today' },
      { group: '1. Daily Desk (Saved)', label: 'Next-Day Plan', to: '/os/daily?tab=next_day_plan', icon: ListChecks, desc: 'Tomorrow’s calls, meetings, tie-ups and social posts' },
      { group: '1. Daily Desk (Saved)', label: 'Daily Report', to: '/os/daily?tab=daily_report', icon: ClipboardList, desc: 'End-of-day numbers per advisor' },
      { group: '2. Team Control', label: 'Team Today', to: '/os/command-center', icon: Radio, access: 'pipeline', desc: 'Who is in, cases by stage, tasks and alerts' },
      { group: '2. Team Control', label: 'Operations Controls', to: '/os/command-center?tab=operations', icon: ShieldCheck, access: 'pipeline', desc: 'Daily reports, NOCs, commissions and controls' },
      { group: '2. Team Control', label: 'Manager Approvals', to: '/os/command-center?tab=approvals', icon: CheckCheck, access: 'pipeline', desc: 'Requests waiting for a Manager' },
      { group: '2. Team Control', label: 'Delete Requests', to: '/os/command-center?tab=delete_bin', icon: Trash2, access: 'pipeline', desc: 'Deletions waiting for the Owner' },
      { group: '2. Team Control', label: 'Calendar', to: '/os/command-center?tab=calendar', icon: CalendarCheck, access: 'pipeline', desc: 'Valuations, FOL signings and trustee appointments' },
    ],
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    items: [
      { label: 'Business dashboard', to: '/os/dashboard', icon: LayoutDashboard, desc: 'Cases by stage, disbursals, commissions, tasks and alerts' },
      { label: 'Executive overview', to: '/os/executive', icon: Crown, access: 'owner', desc: 'Owner view across the whole company' },
    ],
  },
  {
    key: 'master_log',
    label: 'Company records',
    items: [
      { group: '1. Core Registries', label: 'Company records', to: '/os/master-log', icon: Database, access: 'admin', desc: 'Core lists of the company; changes need Owner approval' },
      { group: '1. Core Registries', label: 'Partner banks & APL', to: '/os/master-log/banks', icon: Landmark, access: 'admin', desc: '24 UAE partner banks and approved project lists' },
      { group: '1. Core Registries', label: 'Communities', to: '/os/master-log/communities', icon: MapPin, access: 'admin', desc: 'Dubai and UAE communities' },
      { group: '1. Core Registries', label: 'Developers', to: '/os/master-log/developers', icon: Building2, access: 'admin', desc: 'Master developers, NOC portals and escrow banks' },
      { group: '1. Core Registries', label: 'Branches', to: '/os/master-log/office_branches', icon: Building2, access: 'admin', desc: 'Offices, Wi-Fi and location area for check-in' },
      { group: '1. Core Registries', label: 'Departments', to: '/os/master-log/departments', icon: Users, access: 'admin', desc: 'Management, advisory, coordination, HR and accounts' },
      { group: '1. Core Registries', label: 'Payment plans', to: '/os/master-log/offplan_payment_plans', icon: CalendarClock, access: 'admin', desc: 'Off-plan and handover payment plans' },
      { group: '2. Editable Registers', label: 'All Registers & Forms', to: '/os/registers', icon: FileSpreadsheet, access: 'admin', desc: 'Create and edit custom company registers, columns and formulas' },
    ],
  },
  {
    key: 'pipeline',
    label: 'Cases & Playbook',
    items: [
      { group: '1. Case Execution', label: 'Cases Board', to: '/os/cases', icon: KanbanSquare, access: 'pipeline', desc: 'Every mortgage lead and case by stage — drag to advance' },
      { group: '1. Case Execution', label: 'New Lead Wizard', to: '/os/cases?new=1', icon: UserPlus, access: 'pipeline', desc: 'Location, residency & employment — auto-loads docs & CBUAE rules' },
      { group: '1. Case Execution', label: 'Editable Playbook', to: '/os/playbook', icon: BookOpen, access: 'pipeline', desc: 'Stages, checklists, document lists, WhatsApp templates & forms' },
      { group: '2. Operations & Payouts', label: 'Coordinator Sheet', to: '/os/operations', icon: ClipboardCheck, access: 'pipeline', desc: 'Saved tracker: docs, logins, pre-approval, valuation, FOL, disbursal & title deed' },
      { group: '2. Operations & Payouts', label: 'Disbursed by Month', to: '/os/operations?tab=disbursed', icon: Banknote, access: 'pipeline', desc: 'Monthly closed and disbursed mortgage files' },
      { group: '2. Operations & Payouts', label: 'Bank Payouts', to: '/os/operations?tab=payouts', icon: HandCoins, access: 'admin', desc: 'Bank DSA payouts, advisor splits and 3rd-party shares' },
    ],
  },
  {
    key: 'clients',
    label: 'CRM',
    items: [
      { label: 'Leads & Enquiries', to: '/os/crm', icon: UserPlus, access: 'pipeline', desc: 'Daily enquiries, routing and assigned clients' },
      { label: 'Contacts & Clients', to: '/os/crm?tab=contacts', icon: Users, access: 'pipeline', desc: 'Borrowers, co-borrowers and guarantors' },
      { label: 'Client vault', to: '/os/crm?tab=vault', icon: ShieldCheck, access: 'pipeline', desc: 'Private client database; hand out leads with numbers hidden' },
      { label: 'My deals', to: '/os/crm?tab=assigned', icon: Briefcase, access: 'pipeline', desc: 'Cases given to me; call without seeing the number' },
      { label: 'WhatsApp', to: '/os/crm?tab=whatsapp', icon: MessageCircle, access: 'pipeline', desc: 'Live client WhatsApp threads' },
      { label: 'Email Inbox', to: '/os/crm?tab=email', icon: Mail, access: 'pipeline', desc: 'Client email inbox' },
      { label: 'Follow-Ups & Calls', to: '/os/crm?tab=followups', icon: CalendarCheck, access: 'pipeline', desc: 'Callbacks, meetings and activity log' },
      { label: 'Opportunities', to: '/os/crm?tab=opportunities', icon: Target, access: 'pipeline', desc: 'Qualified borrower requirements' },
      { label: 'Lead assignment rules', to: '/os/crm?tab=routing', icon: History, access: 'pipeline', desc: 'Who gets which new lead automatically' },
    ],
  },
  {
    key: 'mortgage_desk',
    label: 'Mortgage Desk',
    items: [
      { group: '1. Proposals & Credit', label: 'Proposal Maker', to: '/os/mortgage-desk', icon: FileSpreadsheet, access: 'pipeline', desc: 'Full 2–4 bank proposal on Corporate Letterhead (PDF / Excel)' },
      { group: '1. Proposals & Credit', label: 'Eligibility Matcher', to: '/os/mortgage-desk?tab=matcher', icon: Zap, access: 'pipeline', desc: 'Which banks can lend under CBUAE LTV/DBR rules' },
      { group: '1. Proposals & Credit', label: 'Statements, DBR & CTO', to: '/os/mortgage-desk?tab=statement', icon: FileText, access: 'pipeline', desc: 'DBR, credit-card reducer, 6M CTO and average balance' },
      { group: '1. Proposals & Credit', label: 'Valuations Schedule', to: '/os/mortgage-desk?tab=schedule', icon: CalendarClock, access: 'pipeline', desc: 'Valuation bookings and bank deadlines' },
      { group: '2. Dec 2026 Bank Matrix', label: 'Bank Rates — Today', to: '/os/banks', icon: Percent, access: 'pipeline', desc: 'Current rates, fees and insurance per bank (incl. HSBC & SCB)' },
      { group: '2. Dec 2026 Bank Matrix', label: 'Bank Policy Matrix', to: '/os/banks?tab=matrix_salaried', icon: Landmark, access: 'pipeline', desc: 'Salaried, self-employed, non-resident & commercial side-by-side compare' },
      { group: '2. Dec 2026 Bank Matrix', label: 'Bank RM Contacts', to: '/os/banks?tab=bank_contacts', icon: Contact, access: 'pipeline', desc: 'Direct bank RM and escalation contacts' },
    ],
  },
  {
    key: 'sales',
    label: 'Deal Desk',
    items: [
      { group: '1. Closing Registers (Saved)', label: 'Mandate & KFS', to: '/os/deals', icon: FileSignature, access: 'pipeline', desc: 'Signed client mandate, fee disclosure and bank KFS' },
      { group: '1. Closing Registers (Saved)', label: 'Valuations Tracker', to: '/os/deals?tab=valuations', icon: CalendarClock, access: 'pipeline', desc: 'Valuation requests, fees, inspection, price vs value gap' },
      { group: '1. Closing Registers (Saved)', label: 'Developer NOC & SOA', to: '/os/deals?tab=developer_noc', icon: Building2, access: 'pipeline', desc: 'Statement of account and developer NOC clearance per unit' },
      { group: '1. Closing Registers (Saved)', label: 'Trustee & DLD Transfer', to: '/os/deals?tab=transfers', icon: Landmark, access: 'pipeline', desc: 'Appointments, DLD 4% + AED 580, mortgage reg 0.25% + AED 290' },
      { group: '1. Closing Registers (Saved)', label: 'Manager’s Cheques', to: '/os/deals?tab=managers_cheques', icon: Wallet, access: 'pipeline', desc: 'Payee, amount, issuing bank and transfer-day status' },
      { group: '1. Closing Registers (Saved)', label: 'Rate-Reset & Buyout Watch', to: '/os/deals?tab=rate_reset', icon: History, access: 'pipeline', desc: 'Fixed-rate expiries and refinance opportunities' },
      { group: '1. Closing Registers (Saved)', label: 'Referral Partners (RERA)', to: '/os/deals?tab=partners', icon: Handshake, access: 'pipeline', desc: 'Partner agencies, RERA ORN/BRN and commission shares' },
      { group: '1. Closing Registers (Saved)', label: 'Withdrawals & Refunds', to: '/os/deals?tab=refunds', icon: Scale, access: 'pipeline', desc: 'Withdrawn cases and valuation/fee refund tracking' },
      { group: '2. Legacy Deal Files', label: 'Deal Files & Value-Add', to: '/os/sales', icon: Briefcase, access: 'pipeline', desc: 'Combined deal files, RERA referral lock & post-mortgage services' },
    ],
  },
  {
    key: 'vault',
    label: 'Documents',
    items: [
      { label: 'Client documents', to: '/os/vault', icon: FileLock2, access: 'pipeline', desc: 'Each client’s passport, Emirates ID, payslips and statements' },
      { label: 'PDF & scan tools', to: '/os/utilities?tab=ocr', icon: ScanText, desc: 'Read Emirates ID, passport or salary certificate' },
    ],
  },
  {
    key: 'finance',
    label: 'Accounts',
    items: [
      { label: 'Tax Invoices', to: '/os/accounts', icon: Receipt, access: 'admin', desc: 'Bank and client VAT invoices' },
      { label: 'Receipts', to: '/os/accounts?tab=receipts', icon: HandCoins, access: 'admin', desc: 'Confirmed bank receipts' },
      { label: 'Commissions (50/50)', to: '/os/accounts?tab=commissions', icon: Percent, access: 'admin', desc: 'Advisor commission splits and payouts' },
      { label: 'Supplier Bills', to: '/os/accounts?tab=bills', icon: FileText, access: 'admin', desc: 'Incoming vendor bills' },
      { label: 'Payments', to: '/os/accounts?tab=payments', icon: Banknote, access: 'admin', desc: 'Outgoing company transfers' },
      { label: 'Bank Matching', to: '/os/accounts?tab=matching', icon: Scale, access: 'admin', desc: 'Statement reconciliation' },
      { label: 'Profit, Balance & VAT', to: '/os/accounts?tab=reports', icon: FileSpreadsheet, access: 'admin', desc: 'P&L, ledger and UAE VAT 201' },
      { label: 'Invoice maker (custom)', to: '/os/office?tab=invoices', icon: Receipt, access: 'admin', desc: 'UAE VAT invoice with TRN, IBAN, SWIFT, IFSC and client account details' },
      { label: 'Agent commissions', to: '/os/office?tab=agents', icon: HandCoins, access: 'admin', desc: 'Commission per agent and deal, with payment records' },
    ],
  },
  {
    key: 'compliance',
    label: 'UAE Compliance',
    items: [
      { group: '1. UAE Statutory Registers', label: 'Licences & Calendar', to: '/os/uae-compliance', icon: CalendarCheck, access: 'admin', desc: 'DET licence, RERA cards, Ejari, MOHRE/WPS, tax, goAML, AML, UBO & PI' },
      { group: '1. UAE Statutory Registers', label: 'Client KYC & CDD', to: '/os/uae-compliance?tab=client_kyc', icon: ShieldCheck, access: 'admin', desc: 'Identity, source of funds and risk rating per client' },
      { group: '1. UAE Statutory Registers', label: 'Sanctions Screening', to: '/os/uae-compliance?tab=sanctions', icon: Search, access: 'admin', desc: 'UN, UAE EOCN and OFAC screening log' },
      { group: '1. UAE Statutory Registers', label: 'Suspicious Reports (MLRO)', to: '/os/uae-compliance?tab=str_mlro', icon: ShieldAlert, access: 'owner', desc: 'goAML STR filings — Owner / MLRO access only' },
      { group: '1. UAE Statutory Registers', label: 'Data Consent (PDPL)', to: '/os/uae-compliance?tab=data_consent', icon: FileLock2, access: 'admin', desc: 'UAE PDPL consent and data requests' },
      { group: '1. UAE Statutory Registers', label: 'Complaints Log', to: '/os/uae-compliance?tab=complaints', icon: Gavel, access: 'admin', desc: 'Client complaints and resolution SLA log' },
      { group: '1. UAE Statutory Registers', label: 'Staff Licences & Training', to: '/os/uae-compliance?tab=staff_licences', icon: BadgeCheck, access: 'admin', desc: 'Advisor RERA cards and AML training renewals' },
      { group: '2. CBUAE & Risk Centre', label: 'KYC & Screening Desk', to: '/os/compliance', icon: ShieldCheck, access: 'admin', desc: 'Live watchlist screening & CBUAE/RERA rules' },
      { group: '2. CBUAE & Risk Centre', label: 'CBUAE & RERA Centre', to: '/os/compliance?tab=regulatory', icon: Gavel, access: 'admin', desc: 'CBUAE mortgage caps and RERA reference' },
      { group: '2. CBUAE & Risk Centre', label: 'Risk Cases & Delete Bin', to: '/os/compliance?tab=risk', icon: Trash2, access: 'admin', desc: 'Investigations and Owner delete approvals' },
    ],
  },
  {
    key: 'website',
    label: 'Website & Social',
    items: [{ label: 'Website studio', to: '/os/website-studio', icon: Globe, access: 'website', desc: 'Offers, bank rates, forms sync and updates on betterwaymortgages.com' }],
  },
  {
    key: 'team',
    label: 'Team & HR',
    items: [
      { group: '1. Team & Attendance', label: 'Team Directory', to: '/os/employees', icon: Contact, desc: 'Profiles, bios and role access' },
      { group: '1. Team & Attendance', label: 'Office Check-In (QR)', to: '/os/employees?tab=qr_desk', icon: QrCode, desc: 'Reception QR code for daily attendance & screen time' },
      { group: '1. Team & Attendance', label: 'Attendance Log', to: '/os/employees?tab=attendance_log', icon: Clock, desc: 'Daily check-in and check-out log' },
      { group: '1. Team & Attendance', label: 'Leave Requests', to: '/os/employees?tab=leaves', icon: Plane, desc: 'Annual and sick leave approvals' },
      { group: '1. Team & Attendance', label: 'Visas & Emirates IDs', to: '/os/employees?tab=visas', icon: FileText, desc: 'Visa and EID expiry tracking' },
      { group: '1. Team & Attendance', label: 'Payroll (WPS)', to: '/os/employees?tab=payroll', icon: Banknote, desc: 'MOHRE WPS salary slips' },
      { group: '1. Team & Attendance', label: 'Top Advisors', to: '/os/employees?tab=leaderboard', icon: Trophy, desc: 'Advisors ranked by cases and disbursals' },
      { group: '2. HR Registers & Office', label: 'Editable Staff Registers', to: '/os/hr-records', icon: Users, desc: 'Owner-editable Employees, Leave, Attendance & Salary registers' },
      { group: '2. HR Registers & Office', label: 'Sticky Notes & Alarms', to: '/os/office', icon: BellRing, desc: 'Notes on the home board, pop-up alerts and alarms with sound' },
      { group: '2. HR Registers & Office', label: 'Warning Register', to: '/os/office?tab=warnings', icon: ShieldAlert, desc: 'Warnings issued by the Owner, with acknowledgement' },
    ],
  },
  {
    key: 'field',
    label: 'Field visits',
    items: [
      { label: 'Start a field visit', to: '/os/field-gps', icon: Navigation, desc: 'Share location at a bank, valuation or trustee; SOS button' },
      { label: 'Office check-in', to: '/os/employees?tab=qr_desk', icon: QrCode, desc: 'Reception QR code for daily attendance' },
    ],
  },
  {
    key: 'ai_lab',
    label: 'AI assistant',
    items: [{ label: 'AI training examples', to: '/os/ai', icon: BookOpen, desc: 'Past UAE mortgage cases and bank policy exceptions' }],
  },
  {
    key: 'tools',
    label: 'Tools',
    items: [
      { label: 'All tools', to: '/os/utilities', icon: Wrench, desc: 'Word editor, PDF tools, translator and search' },
      { label: 'Word editor', to: '/os/utilities?tab=word', icon: FileCode2, desc: 'Letters on letterhead, saved as Word or PDF' },
      { label: 'Document templates', to: '/os/utilities?tab=letters', icon: FileText, desc: 'Bank letters, quotes and agreements' },
      { label: 'PDF & scan tools', to: '/os/utilities?tab=ocr', icon: ScanText, desc: 'Read Emirates ID or passport, merge, split' },
      { label: 'Translator', to: '/os/utilities?tab=translate', icon: Languages, desc: 'Translate with UAE mortgage terms' },
      { label: '12 UAE Calculators', to: '/os/calculators', icon: Calculator, desc: 'EMI, DBR, LTV, Eligibility, DLD cash-to-close and buyout' },
      { label: 'Calculators & QR', to: '/os/utilities?tab=calc_qr', icon: QrCode, desc: 'Quick quote and QR codes' },
      { label: 'Search everything', to: '/os/utilities?tab=search', icon: Search, desc: 'Search Betterway OS, banks and the market' },
      { label: 'Mobile apps', to: '/os/utilities?tab=mobile', icon: Smartphone, desc: 'Install on Android or iPhone' },
      { label: 'Customise look & sections', to: '/os/utilities?tab=customise', icon: Palette, desc: 'Colours, text size and pinned shortcuts' },
    ],
  },
  {
    key: 'admin',
    label: 'Settings',
    items: [
      { label: 'Company settings', to: '/os/settings', icon: Settings, access: 'admin', desc: 'Office Wi-Fi, geofence, reception QR and website sync' },
      { label: 'Roles & access', to: '/os/master-log/roles_permissions', icon: Settings2, access: 'admin', desc: 'Who can see and change what' },
    ],
  },
];

export const APP_META: Record<string, { blurb: string; icon: LucideIcon; tone: AppTone }> = {
  messages: { blurb: 'Team chats, check-in updates and bank desk channels', icon: MessagesSquare, tone: 'oasis' },
  phone: { blurb: 'Office phone extension, video meetings and private calling', icon: PhoneCall, tone: 'dune' },
  shabib_corner: { blurb: 'Single Owner sidebar: Overview, Vault, Docs/KYC, APL, Live Rates, Deals & Accounts', icon: Crown, tone: 'champ' },
  command: { blurb: 'Today’s sales notes, logins, proposals, daily report and team status', icon: Radio, tone: 'navy' },
  dashboard: { blurb: 'Cases by stage, disbursals, commissions and alerts', icon: LayoutDashboard, tone: 'ocean' },
  master_log: { blurb: 'Partner banks, developers, communities and all editable custom registers', icon: Database, tone: 'champ' },
  pipeline: { blurb: 'Cases Kanban board, editable Playbook, coordinator sheet & bank payouts', icon: KanbanSquare, tone: 'oasis' },
  clients: { blurb: 'CRM: Leads, enquiries, contacts, client vault, WhatsApp and follow-ups', icon: Users, tone: 'oasis' },
  mortgage_desk: { blurb: '3-bank proposals, eligibility, DBR/CTO & Dec 2026 Bank Policy Matrix', icon: Landmark, tone: 'plum' },
  sales: { blurb: 'Saved closing registers: Mandate, Valuations, NOC, DLD Transfer, Cheques & RERA', icon: FileSignature, tone: 'champ' },
  vault: { blurb: 'Client documents and scan tools', icon: FileLock2, tone: 'navy' },
  finance: { blurb: 'Invoices, receipts, commissions, VAT and profit and loss', icon: Wallet, tone: 'oasis' },
  compliance: { blurb: 'UAE statutory calendar, KYC/CDD, sanctions, MLRO STRs, PDPL & CBUAE rules', icon: ShieldCheck, tone: 'dune' },
  website: { blurb: 'Offers, bank rates, forms sync and updates on betterwaymortgages.com', icon: Globe, tone: 'oasis' },
  team: { blurb: 'Staff directory, QR attendance, leave, visas, WPS payroll & HR registers', icon: Contact, tone: 'ocean' },
  field: { blurb: 'Field visits with GPS proof and SOS alert', icon: MapPin, tone: 'champ' },
  ai_lab: { blurb: 'Underwriting cases the team learns from', icon: Sparkles, tone: 'plum' },
  tools: { blurb: 'Word editor, templates, PDF tools, translator and 12 UAE calculators', icon: Wrench, tone: 'plum' },
  admin: { blurb: 'Office settings, roles and access', icon: Settings2, tone: 'navy' },
};

export const QUICK_CREATE: { label: string; desc: string; to: string; icon: LucideIcon; access?: NavAccess }[] = [
  { label: 'New Case / Lead', desc: 'Open the guided lead wizard with auto docs & rules', to: '/os/cases?new=1', icon: UserPlus, access: 'pipeline' },
  { label: '3-Bank Proposal', desc: 'Compare 2–4 banks on Corporate Letterhead', to: '/os/mortgage-desk', icon: FileSpreadsheet, access: 'pipeline' },
  { label: 'Daily Desk', desc: 'Log today’s sales activity, bank login or proposal', to: '/os/daily', icon: StickyNote, access: 'pipeline' },
  { label: 'Deal Desk', desc: 'Mandate, valuation, NOC, trustee transfer & cheques', to: '/os/deals', icon: Briefcase, access: 'pipeline' },
  { label: 'Field Visit', desc: 'Start a GPS-verified bank or trustee visit', to: '/os/field-gps', icon: Navigation },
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
