/**
 * Plain-English Betterway OS Visual Guide Catalog.
 * Powers:
 * 1. Role-tailored "Start Here" cards on Home (`/os`) for every account role.
 * 2. One-line Plain-English Page Guide bar at the top of every OS page.
 * 3. "?" Help badges on every section and box when the top Guide toggle is ON.
 * 4. Interactive Visual Usage walkthroughs when the user clicks a "?" answer.
 */
import type { NavAccess, NavUser } from '@/lib/os-nav';
import { canSee, findNav } from '@/lib/os-nav';

export type VisualUsageType =
  | 'home-launcher'
  | 'live-pulse'
  | 'reminders-tasks'
  | 'pinned-workflow'
  | 'cold-calling'
  | 'crm-leads'
  | 'mortgage-math'
  | 'case-desk'
  | 'deals-board'
  | 'sales-disbursal'
  | 'expenses-petty-cash'
  | 'accounts-vat'
  | 'staff-hr-access'
  | 'compliance-kyc'
  | 'docs-vault-tools'
  | 'comms-field-owner';

export interface GuideStep {
  title: string;
  action: string;
  result: string;
  alertNote?: string;
  hotspotKey: string;
}

export interface GuideEntry {
  id: string;
  title: string;
  whatItIs: string;
  whyUsed: string;
  whoUsesIt: string;
  visualType: VisualUsageType;
  href?: string;
  steps?: GuideStep[];
}

export interface PageGuideInfo {
  title: string;
  summary: string;
  whyUsed: string;
  whoUsesIt: string;
  visualType: VisualUsageType;
  nextStep?: { label: string; href: string; access?: NavAccess };
}

export interface RoleQuickAction {
  step: string;
  title: string;
  hint: string;
  href: string;
  access?: NavAccess;
  visualType: VisualUsageType;
}

export interface RoleHomeGuide {
  roleLabel: string;
  welcomeLine: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  quickActions: RoleQuickAction[];
}

export const VISUAL_USAGE_SPECS: Record<
  VisualUsageType,
  {
    badge: string;
    heading: string;
    subtitle: string;
    steps: GuideStep[];
  }
> = {
  'home-launcher': {
    badge: 'Home Screen',
    heading: 'How to find any screen in 2 seconds',
    subtitle: 'Your Home screen puts your role’s top 4 daily buttons first, followed by grouped workspaces and instant search.',
    steps: [
      {
        title: 'Start with your 4 daily buttons',
        action: 'Click any card in "Start Here for Your Role" right under the greeting banner.',
        result: 'Opens the exact desk you use every day without hunting through menus.',
        hotspotKey: 'quick-start',
      },
      {
        title: 'Filter by category or type in Search',
        action: 'Click a category tab (Mortgage Flow, Money & Docs, Team) or type a word like "DBR" or "visa".',
        result: 'Narrows the screen down to only matching tools and screens.',
        hotspotKey: 'search-filter',
      },
      {
        title: 'Use the top Guide ON/OFF switch anytime',
        action: 'Turn Guide ON in the top bar whenever you want ? help on any page.',
        result: 'Every box shows a ? button — click it for what & why, then click the answer to see visual usage.',
        hotspotKey: 'guide-switch',
      },
    ],
  },
  'live-pulse': {
    badge: 'Live Numbers',
    heading: 'How Today · Live Pulse works',
    subtitle: 'Shows today’s enquiries, who is checked in at the Oud Metha office, and pending approvals in one glance.',
    steps: [
      {
        title: 'Check today’s 3 live counts',
        action: 'Glance at Enquiries, Checked In (QR headcount), and Approvals waiting.',
        result: 'You know office attendance and workload in 1 second without opening 3 pages.',
        hotspotKey: 'pulse-counts',
      },
      {
        title: 'Jump straight to check-in or expenses',
        action: 'Use the shortcut pills at the bottom: Check in, Expenses, or Betterway Inside.',
        result: 'Takes you directly to that action desk in one click.',
        hotspotKey: 'pulse-shortcuts',
      },
      {
        title: 'Owners see pending decisions immediately',
        action: 'If you are an Owner, click "Owner Decisions" whenever a number appears.',
        result: 'Opens the single approve/reject queue for leaves, expenses, and record changes.',
        alertNote: 'Approvals notify the requesting staff member automatically.',
        hotspotKey: 'pulse-owner',
      },
    ],
  },
  'reminders-tasks': {
    badge: 'Reminders & Tasks',
    heading: 'How Office Reminders & Assigned Tasks work',
    subtitle: 'Keep important announcements pinned and track every follow-up task with green/red urgency highlights.',
    steps: [
      {
        title: 'Read pinned Office Reminders first',
        action: 'Scan sticky notes and timed office alarms at the top of the right box.',
        result: 'Everyone sees urgent bank promos, rate changes, or office notices immediately.',
        hotspotKey: 'reminders-list',
      },
      {
        title: 'Filter your Assigned Tasks',
        action: 'Use Open, Ongoing (Green), Overdue (Red), or To Me chips to see what is due today.',
        result: 'Red tasks need immediate action; green tasks are actively moving.',
        hotspotKey: 'tasks-filter',
      },
      {
        title: 'Log a follow-up or tick Done',
        action: 'Click a task to open the Follow-Up drawer, attach proof, or tick it Done.',
        result: 'Status updates live for the manager and Owners on the Dashboard.',
        alertNote: 'Assigning a task alerts the staff member in their bell icon.',
        hotspotKey: 'tasks-action',
      },
    ],
  },
  'pinned-workflow': {
    badge: '6-Step Order',
    heading: 'How a UAE mortgage moves from first call to disbursal',
    subtitle: 'Every Betterway deal follows one exact order while keeping the SAME permanent Reference Number (BW-REF).',
    steps: [
      {
        title: '01–02 · Cold Calling & Follow-Ups',
        action: 'Dial prospect numbers, save remarks, and schedule callbacks in Follow-Ups.',
        result: 'When a caller is interested, click "Convert to Lead" to lock their permanent BW-REF #.',
        hotspotKey: 'wf-01',
      },
      {
        title: '03–04 · Lead → Enquiry & Bank Math',
        action: 'Check CBUAE 50% DBR & LTV in Mortgage Desk and generate a 3-bank quote.',
        result: 'Client sees exact monthly EMI, DLD fees, and best bank options clearly.',
        hotspotKey: 'wf-04',
      },
      {
        title: '05 · Client Case Login & Bank Mail',
        action: 'Team Manager opens Case Login with the same BW-REF # → Elton (Ops) reviews & emails the bank.',
        result: 'Bank replies stay inside the platform and Owners receive instant health briefings.',
        alertNote: 'Automatic alerts go to Elton (Ops), Daniel (Team Manager), and Owners.',
        hotspotKey: 'wf-05',
      },
      {
        title: '06 · Disbursal, Commissions & Expenses',
        action: 'Close DLD transfer, log DSA payout, split 50/50 commission, and record expenses.',
        result: 'Full audit trail from first cold call to final bank payout.',
        hotspotKey: 'wf-06',
      },
    ],
  },
  'cold-calling': {
    badge: 'Step 01 · Cold Calling',
    heading: 'How to use Cold Calling & Follow-Ups',
    subtitle: 'Call prospects fast, write short remarks inline, never miss a callback, and turn warm callers into Leads.',
    steps: [
      {
        title: 'Add or paste numbers in bulk',
        action: 'Paste a list of prospect names & numbers or click "+ Add Row".',
        result: 'Every number appears in one clean dial sheet with status tags.',
        hotspotKey: 'cc-add',
      },
      {
        title: 'Dial & type the remark inline',
        action: 'Click the phone icon to call, then pick an outcome (Interested, Callback, No Answer) and remark.',
        result: 'Callbacks move automatically to the separate Follow-Ups queue with a due date.',
        hotspotKey: 'cc-dial',
      },
      {
        title: 'Convert interested callers in 1 click',
        action: 'Click "Convert to Lead" when the borrower wants mortgage numbers.',
        result: 'Creates a permanent BW-REF-2026-XXXX Lead in CRM with all remarks carried over.',
        alertNote: 'Team Manager and Owners see the new lead live on the Dashboard.',
        hotspotKey: 'cc-convert',
      },
    ],
  },
  'crm-leads': {
    badge: 'Step 03 · CRM & Leads',
    heading: 'How to manage Leads, Ref # & Follow-Ups in CRM',
    subtitle: 'Log every enquiry, keep its permanent BW-REF #, track green ongoing vs red cancelled leads, and move ready buyers to Case Login.',
    steps: [
      {
        title: 'Log a new Lead with permanent Ref #',
        action: 'Click "+ New Lead", enter name, phone, source channel, property value & monthly income.',
        result: 'System assigns a locked BW-REF # that stays with the client forever.',
        hotspotKey: 'crm-new',
      },
      {
        title: 'Update live status (Green Ongoing / Red Lost)',
        action: 'Mark active buyers Ongoing (green) or record a clear reason if Cancelled/Lost (red).',
        result: 'Creator, Team Manager, and Owners all see live green/red status immediately.',
        alertNote: 'Red cancellations publish an alert with the exact reason to management.',
        hotspotKey: 'crm-status',
      },
      {
        title: 'Move ready client to Mortgage Desk or Case Login',
        action: 'Click "Eligibility / Proposal" for math or "Open Case Login" when documents are ready.',
        result: 'All client details and the same BW-REF # pre-fill automatically.',
        hotspotKey: 'crm-handoff',
      },
    ],
  },
  'mortgage-math': {
    badge: 'Step 04 · Mortgage Desk',
    heading: 'How to check CBUAE Eligibility & make a 3-Bank Proposal',
    subtitle: 'Test whether a borrower passes CBUAE 50% DBR & LTV rules (Salaried, Self-Employed, or Non-Resident), then compare 3 UAE banks.',
    steps: [
      {
        title: 'Select Employment Type & Residency',
        action: 'Choose Salaried / Self-Employed and UAE Resident / Non-Resident; enter income, cards & property price.',
        result: 'Stress-tested DBR % and max loan update instantly in green (Eligible) or red (Over Limit).',
        hotspotKey: 'math-inputs',
      },
      {
        title: 'Pick 3 UAE banks & adjust fees',
        action: 'Select banks (e.g. ENBD, ADIB, CBD), fixed rate period, and processing fee / valuation fee.',
        result: 'Side-by-side table calculates monthly EMI, DLD 4% + trustee cash-to-close, and total cost.',
        hotspotKey: 'math-compare',
      },
      {
        title: 'Share clean proposal with client',
        action: 'Click Print / PDF or Save Proposal to send a Betterway-branded comparison.',
        result: 'Client picks their preferred bank and proceeds to Case Login.',
        hotspotKey: 'math-export',
      },
    ],
  },
  'case-desk': {
    badge: 'Step 05 · Case Desk',
    heading: 'How the 5-Step Corporate Case Desk works',
    subtitle: 'See who acts next on every case, email banks with the locked Ref #, and alert Elton, Daniel, or Owners in 1 click.',
    steps: [
      {
        title: 'Step 1 · Team Manager opens Case Login',
        action: 'Click "+ New Client Case", complete the 3 short steps, and save.',
        result: 'Creates the Case Login + Client Portal using the exact same BW-REF #.',
        alertNote: 'Elton (Operations Manager) is alerted automatically with all case details.',
        hotspotKey: 'case-open',
      },
      {
        title: 'Step 2 · Ops (Elton) reviews docs & Info Sheet',
        action: 'Elton opens the case, checks documents + CBUAE DBR Info Sheet, and clicks "Approve – ready for bank" (or asks Team Manager for missing docs).',
        result: 'Only Operations can approve & email banks (strict Segregation of Duties).',
        alertNote: 'If docs are missing, Daniel (Team Manager) gets an instant alert.',
        hotspotKey: 'case-ops',
      },
      {
        title: 'Step 3 · Apply to Bank via in-platform email',
        action: 'In "Review & Send to Bank", pick the bank and send the official application email carrying the same Ref #.',
        result: 'Full email thread stays inside Betterway OS — never lost in private inboxes.',
        hotspotKey: 'case-mail',
      },
      {
        title: 'Step 4 · Track Bank Replies & 1-Click Alert Team',
        action: 'Log/reply to bank emails and use "Alert Ops", "Alert Team Manager", or "Brief Owners" anytime.',
        result: 'Bank document requests are extracted automatically and Owners stay briefed live.',
        alertNote: 'Every alert carries the locked Ref # and links straight to the case drawer.',
        hotspotKey: 'case-alert',
      },
    ],
  },
  'deals-board': {
    badge: '12-Stage Pipeline',
    heading: 'How to track every mortgage on the Deals Board',
    subtitle: 'Visual Kanban & Table view from initial enquiry through Pre-Approval, Valuation, FOL, NOC, DLD Transfer, and Disbursal.',
    steps: [
      {
        title: 'Scan cases across all 12 stages',
        action: 'Look across the stage strip or switch between 12-Stage Kanban and Table View.',
        result: 'Spots bottlenecks (e.g. cases stuck at Valuation or Developer NOC) immediately.',
        hotspotKey: 'pipe-board',
      },
      {
        title: 'Click any deal card to open details',
        action: 'Click a borrower card to inspect property, LTV/DBR, parallel bank submissions, and vault docs.',
        result: 'Full case history opens in a fit-to-screen drawer without losing your place.',
        hotspotKey: 'pipe-card',
      },
      {
        title: 'Advance to the next stage with proof',
        action: 'Attach the bank letter/NOC/proof file, add a short note, and click Advance.',
        result: 'Logs the milestone with timestamp and updates executive dashboard totals.',
        hotspotKey: 'pipe-advance',
      },
    ],
  },
  'sales-disbursal': {
    badge: 'Sales & Closing',
    heading: 'How Deal Files, Mandates, FOL & Disbursals work',
    subtitle: 'Manage every legal milestone from Client Mandate & KFS to Pre-Approval, Form F, Developer NOC, Final Offer Letter, and Manager Cheques.',
    steps: [
      {
        title: 'Pick the milestone tab (01–12)',
        action: 'Use the numbered tabs at the top (Deal Files, Mandate & KFS, Offers, Form F, NOC, DLD, FOL, Cheques).',
        result: 'Shows only the records and checklists needed for that exact closing stage.',
        hotspotKey: 'sales-tabs',
      },
      {
        title: 'Attach signed papers & confirm dates',
        action: 'Upload signed Mandate/KFS, Pre-Approval letter, or Developer NOC right on the deal row.',
        result: 'Keeps a clean compliance record ready for DLD transfer day.',
        hotspotKey: 'sales-docs',
      },
      {
        title: 'Verify Manager Cheques & Commission Split',
        action: 'Confirm transfer day cheques and check the 50/50 advisor commission breakdown.',
        result: 'Accounts team can immediately raise the bank DSA tax invoice.',
        hotspotKey: 'sales-close',
      },
    ],
  },
  'expenses-petty-cash': {
    badge: 'Expenses & Petty Cash',
    heading: 'How to log Expenses & track Petty Cash',
    subtitle: 'Submit staff claims with receipts, track the live office petty cash float, and export all-time reports.',
    steps: [
      {
        title: 'Click "+ Log Expense" & upload receipt',
        action: 'Enter amount (AED), category (fuel, valuation, office, travel), note, and attach the receipt photo.',
        result: 'Entry is saved immediately and queued for Owner approval.',
        hotspotKey: 'exp-add',
      },
      {
        title: 'Owner approves & Petty Cash updates live',
        action: 'Owners review pending claims and click Approve or Reject in 1 click.',
        result: 'Office Petty Cash running cash-in-hand float recalculates automatically.',
        alertNote: 'Staff member sees the approval status on their expense sheet.',
        hotspotKey: 'exp-approve',
      },
      {
        title: 'Download All-Time Reports',
        action: 'Switch to All-Time Reports to view monthly/category spend and export PDF or CSV on Betterway letterhead.',
        result: 'Ready for accounting, UAE 5% input VAT, and Owner review.',
        hotspotKey: 'exp-report',
      },
    ],
  },
  'accounts-vat': {
    badge: 'Accounts & UAE VAT',
    heading: 'How Tax Invoices, Bank Receipts & 50/50 Commissions work',
    subtitle: 'Issue UAE 5% VAT invoices to banks/clients, match receipts, split advisor commissions, and prepare VAT 201.',
    steps: [
      {
        title: 'Create a UAE 5% VAT Tax Invoice',
        action: 'Open Tax Invoices (or Custom Invoice Maker), enter bank/deal amount & TRN, and save.',
        result: 'Generates a branded Betterway Tax Invoice with automatic 5% VAT math.',
        hotspotKey: 'acc-inv',
      },
      {
        title: 'Confirm Bank Receipt & Match Statement',
        action: 'Record payment when the bank transfers the DSA payout and reconcile in Bank Matching.',
        result: 'Marks the invoice Paid and updates monthly revenue & cashflow.',
        hotspotKey: 'acc-rec',
      },
      {
        title: 'Calculate 50/50 Advisor Split & VAT 201',
        action: 'Open Commissions (50/50) for advisor payouts and Profit, Balance & VAT for FTA VAT 201 totals.',
        result: 'Clear P&L and exact advisor payout statements.',
        hotspotKey: 'acc-vat',
      },
    ],
  },
  'staff-hr-access': {
    badge: 'Team, HR & Access',
    heading: 'How Staff HR Dossiers, QR Attendance & Role Access work',
    subtitle: 'Keep every employee’s UAE HR file complete, scan daily office check-ins, and control 40 permissions with checkboxes.',
    steps: [
      {
        title: 'Review Staff Master List & UAE HR Dossier',
        action: 'Click any staff member in Staff Master List to see Passport, Emirates ID, Visa expiry, MOHRE WPS salary & docs.',
        result: 'Expiring visas/EIDs are flagged early before penalties happen.',
        hotspotKey: 'hr-list',
      },
      {
        title: 'Track Reception QR Check-In & Leaves',
        action: 'Staff scan the Oud Metha Reception QR on arrival; HR/Owners approve leave requests in 1 click.',
        result: 'Daily attendance posts automatically to #attendance-checkin and Home Live Pulse.',
        hotspotKey: 'hr-qr',
      },
      {
        title: 'Check or adjust Role & Access Permissions',
        action: 'Open Role & Access Checklist to inspect all 7 roles and tick/untick any of the 40 permission overrides.',
        result: 'Every staff account only sees the exact screens and actions approved for them.',
        hotspotKey: 'hr-access',
      },
    ],
  },
  'compliance-kyc': {
    badge: 'CBUAE & AML Compliance',
    heading: 'How KYC Checks, AML Screening & Licences work',
    subtitle: 'Verify borrower identity & source of funds, run sanctions/goAML checks, and track company trade licences.',
    steps: [
      {
        title: 'Run Borrower KYC & CBUAE KFS check',
        action: 'Enter borrower details, verify Emirates ID/Passport, PEP status, and Source of Down Payment.',
        result: 'Logs a timestamped compliance check linked to the case.',
        hotspotKey: 'comp-kyc',
      },
      {
        title: 'Screen AML & export goAML XML if needed',
        action: 'Open AML & goAML Reports to check sanctions lists and document any enhanced due diligence.',
        result: 'Keeps Betterway audit-ready for UAE FIU & CBUAE inspections.',
        hotspotKey: 'comp-aml',
      },
      {
        title: 'Watch Trade Licences & Bank Panel Renewals',
        action: 'Check expiry dates for DET Trade Licence, bank DSA empanelments, and advisor cards.',
        result: 'Highlights renewals due soon so operations never pause.',
        hotspotKey: 'comp-lic',
      },
    ],
  },
  'docs-vault-tools': {
    badge: 'Documents, Vault & Tools',
    heading: 'How Document Studio, Client Vault & PDF/Scan Tools work',
    subtitle: 'Generate 40+ branded mortgage & HR documents on letterhead, store client files safely, and scan/merge PDFs.',
    steps: [
      {
        title: 'Pick a template or client folder',
        action: 'In Document Studio choose from 40+ templates (Mandate, KFS, NOC, Offer, HR letters) — or open Client Vault.',
        result: 'Pre-fills Betterway corporate letterhead, DET licence, and footer address automatically.',
        hotspotKey: 'doc-pick',
      },
      {
        title: 'Edit text or scan Emirates ID / Passport',
        action: 'Adjust fields inline, or use PDF & Scan Tools to read IDs/salary certs and merge multiple PDFs into one bank pack.',
        result: 'Saves hours of manual typing and keeps bank packs crisp.',
        hotspotKey: 'doc-edit',
      },
      {
        title: 'Save, seal & export PDF / Word',
        action: 'Click Save to Register or Download PDF/Word for client signing or bank submission.',
        result: 'Stored permanently in the corporate document register.',
        hotspotKey: 'doc-save',
      },
    ],
  },
  'comms-field-owner': {
    badge: 'Comms, Field, Web & Owner',
    heading: 'How Team Chat, Phone, Field GPS, Website & Owner Controls work',
    subtitle: 'Coordinate instantly on Betterway Inside, call with masked numbers, verify field visits, update website offers, or govern company records.',
    steps: [
      {
        title: 'Collaborate inside Betterway OS',
        action: 'Use Betterway Inside channels (#bank-rm-updates, #pre-approvals), Office Phone, or Video Meetings.',
        result: 'All work communication stays organized by topic instead of scattered across personal chats.',
        hotspotKey: 'comm-chat',
      },
      {
        title: 'Log GPS Field Visits or publish Website Offers',
        action: 'Start a verified GPS check-in at a bank/trustee (with SOS button), or publish live rates in Website Studio.',
        result: 'Management sees verified field presence; website updates reflect live offers.',
        hotspotKey: 'comm-field',
      },
      {
        title: 'Owner Governance & Company Records Gate',
        action: 'Changes to banks, developers, or master records go to Owner Decisions for 1-click sign-off.',
        result: 'Zero accidental edits to master data; Owners retain 100% visibility.',
        alertNote: 'Warda & Shabib receive immediate notifications for approvals.',
        hotspotKey: 'comm-owner',
      },
    ],
  },
};

export const ROLE_HOME_GUIDE: Record<string, RoleHomeGuide> = {
  OWNER: {
    roleLabel: 'Owner',
    welcomeLine: 'Check pending approvals, live mortgage cases & bank replies, and company numbers in one click.',
    primaryCta: { label: 'Owner Decisions', href: '/os/corner?tab=approvals' },
    secondaryCta: { label: 'Mortgage Cases', href: '/os/coordinator' },
    quickActions: [
      {
        step: '01',
        title: 'Approve Waiting Requests',
        hint: 'Expenses, leaves, master records & deletions in one list',
        href: '/os/corner?tab=approvals',
        access: 'owner',
        visualType: 'comms-field-owner',
      },
      {
        step: '02',
        title: 'Live Cases & Bank Alerts',
        hint: 'See who acts next & every bank reply with Ref #',
        href: '/os/coordinator',
        access: 'pipeline',
        visualType: 'case-desk',
      },
      {
        step: '03',
        title: 'Business Dashboard',
        hint: 'Green ongoing leads, red alerts & day-by-day numbers',
        href: '/os/dashboard',
        visualType: 'live-pulse',
      },
      {
        step: '04',
        title: 'Staff HR & Access List',
        hint: 'Every employee dossier, visa dates & permission checklist',
        href: '/os/staff',
        visualType: 'staff-hr-access',
      },
    ],
  },
  TEAM_MANAGER: {
    roleLabel: 'Team Manager',
    welcomeLine: 'Manage team leads, open Client Case Logins with the locked Ref #, and alert Elton (Ops) when docs are ready.',
    primaryCta: { label: 'Mortgage Cases', href: '/os/coordinator' },
    secondaryCta: { label: 'Leads & CRM', href: '/os/crm' },
    quickActions: [
      {
        step: '01',
        title: 'Client Case Desk',
        hint: 'Open new Case Login, upload docs & alert Elton (Ops)',
        href: '/os/coordinator',
        access: 'pipeline',
        visualType: 'case-desk',
      },
      {
        step: '02',
        title: 'Leads & Permanent Ref #',
        hint: 'Track all team enquiries, green ongoing & red lost alerts',
        href: '/os/crm',
        access: 'pipeline',
        visualType: 'crm-leads',
      },
      {
        step: '03',
        title: 'Eligibility & 3-Bank Quote',
        hint: 'Check CBUAE 50% DBR & create client proposals fast',
        href: '/os/mortgage-desk',
        access: 'pipeline',
        visualType: 'mortgage-math',
      },
      {
        step: '04',
        title: 'Team Today & Approvals',
        hint: 'See who is checked in, open tasks & calendar',
        href: '/os/command-center',
        access: 'pipeline',
        visualType: 'live-pulse',
      },
    ],
  },
  OPERATIONS_MANAGER: {
    roleLabel: 'Operations Manager',
    welcomeLine: 'Review cases alerted by Team Manager, email Bank Logins under the same Ref #, and track every bank reply.',
    primaryCta: { label: 'Cases Waiting for Ops', href: '/os/coordinator' },
    secondaryCta: { label: 'Deals Board', href: '/os/pipeline' },
    quickActions: [
      {
        step: '01',
        title: 'Review & Email Banks',
        hint: 'Check Info Sheet, approve cases & send Bank Login emails',
        href: '/os/coordinator',
        access: 'pipeline',
        visualType: 'case-desk',
      },
      {
        step: '02',
        title: '12-Stage Deals Board',
        hint: 'Move cases through Pre-Approval, Valuation, FOL & DLD',
        href: '/os/pipeline',
        access: 'pipeline',
        visualType: 'deals-board',
      },
      {
        step: '03',
        title: 'Client Document Vault',
        hint: 'Verify passports, Emirates IDs, payslips & statements',
        href: '/os/vault',
        access: 'pipeline',
        visualType: 'docs-vault-tools',
      },
      {
        step: '04',
        title: 'Valuations & Deadlines',
        hint: 'Track bank valuations, FOL expiry & trustee dates',
        href: '/os/mortgage-desk?tab=schedule',
        access: 'pipeline',
        visualType: 'mortgage-math',
      },
    ],
  },
  ADVISOR: {
    roleLabel: 'Mortgage Advisor',
    welcomeLine: 'Follow the simple 4-step daily flow: Cold Calls → Leads (Ref #) → Eligibility & Proposal → Your Client Cases.',
    primaryCta: { label: 'Cold Calling Sheet', href: '/os/cold-calling' },
    secondaryCta: { label: 'My Leads & CRM', href: '/os/crm' },
    quickActions: [
      {
        step: '01',
        title: 'Cold Calling & Follow-Ups',
        hint: 'Dial numbers, add remarks & convert warm callers to Leads',
        href: '/os/cold-calling',
        access: 'pipeline',
        visualType: 'cold-calling',
      },
      {
        step: '02',
        title: 'My Leads & Ref #',
        hint: 'Manage your enquiries & log callbacks in one list',
        href: '/os/crm',
        access: 'pipeline',
        visualType: 'crm-leads',
      },
      {
        step: '03',
        title: 'DBR Check & 3-Bank Quote',
        hint: 'Run CBUAE eligibility math & print client proposals',
        href: '/os/mortgage-desk',
        access: 'pipeline',
        visualType: 'mortgage-math',
      },
      {
        step: '04',
        title: 'My Client Cases',
        hint: 'Open Case Login with same Ref # & share client portal',
        href: '/os/coordinator',
        access: 'pipeline',
        visualType: 'case-desk',
      },
    ],
  },
  HR_MANAGER: {
    roleLabel: 'HR Manager',
    welcomeLine: 'Manage staff UAE HR files, daily Reception QR attendance, leave requests, visas, and MOHRE WPS payroll.',
    primaryCta: { label: 'Staff Master List', href: '/os/staff' },
    secondaryCta: { label: 'Office Check-In QR', href: '/os/employees?tab=qr_desk' },
    quickActions: [
      {
        step: '01',
        title: 'Staff Master List & HR',
        hint: 'Complete UAE employee dossiers, salaries & contracts',
        href: '/os/staff',
        visualType: 'staff-hr-access',
      },
      {
        step: '02',
        title: 'Daily QR Attendance',
        hint: 'Who checked in today & reception QR code desk',
        href: '/os/employees?tab=qr_desk',
        visualType: 'staff-hr-access',
      },
      {
        step: '03',
        title: 'Leaves, Visas & WPS',
        hint: 'Approve leaves, watch EID/visa dates & salary slips',
        href: '/os/employees?tab=leaves',
        visualType: 'staff-hr-access',
      },
      {
        step: '04',
        title: 'Role & Access Checklist',
        hint: 'Check what screens and actions each staff role can access',
        href: '/os/roles-access',
        visualType: 'staff-hr-access',
      },
    ],
  },
  IT_MARKETING: {
    roleLabel: 'IT & Marketing',
    welcomeLine: 'Publish live bank rates & hot offers on betterwaymortgages.ae, support staff access, and run office tools.',
    primaryCta: { label: 'Website Studio', href: '/os/website-studio' },
    secondaryCta: { label: 'Role & Access Checklist', href: '/os/roles-access' },
    quickActions: [
      {
        step: '01',
        title: 'Website & Hot Offers',
        hint: 'Update rates, offers & incoming web leads live',
        href: '/os/website-studio',
        access: 'website',
        visualType: 'comms-field-owner',
      },
      {
        step: '02',
        title: 'Role & Access Checklist',
        hint: 'Audit staff permissions & system access across all 7 roles',
        href: '/os/roles-access',
        visualType: 'staff-hr-access',
      },
      {
        step: '03',
        title: 'Document & PDF Tools',
        hint: 'Templates, OCR scanner, QR generator & mobile app setup',
        href: '/os/utilities',
        visualType: 'docs-vault-tools',
      },
      {
        step: '04',
        title: 'Betterway Inside Chat',
        hint: 'Post campaign updates & assist team requests',
        href: '/os/inside',
        visualType: 'comms-field-owner',
      },
    ],
  },
  OFFICE_ADMIN: {
    roleLabel: 'Office Admin',
    welcomeLine: 'Record daily expenses & petty cash, prepare UAE VAT tax invoices, run reception QR, and keep company records clean.',
    primaryCta: { label: 'Expenses & Petty Cash', href: '/os/expenses' },
    secondaryCta: { label: 'Accounts & VAT', href: '/os/accounts' },
    quickActions: [
      {
        step: '01',
        title: 'Expenses & Petty Cash',
        hint: 'Log company bills, petty cash float & all-time reports',
        href: '/os/expenses',
        visualType: 'expenses-petty-cash',
      },
      {
        step: '02',
        title: 'Tax Invoices & Receipts',
        hint: 'Create UAE 5% VAT invoices, receipts & 50/50 commissions',
        href: '/os/accounts',
        access: 'admin',
        visualType: 'accounts-vat',
      },
      {
        step: '03',
        title: 'Reception QR & Staff HR',
        hint: 'Daily check-in screen, staff list & office notices',
        href: '/os/employees?tab=qr_desk',
        visualType: 'staff-hr-access',
      },
      {
        step: '04',
        title: 'Company Records & KYC',
        hint: 'Update partner banks, developers & compliance licences',
        href: '/os/master-log',
        access: 'admin',
        visualType: 'comms-field-owner',
      },
    ],
  },
};

export function getRoleHomeGuide(user: NavUser, hiddenNav: readonly string[] = []): RoleHomeGuide {
  const role = user?.role ?? 'ADVISOR';
  const base = ROLE_HOME_GUIDE[role] ?? ROLE_HOME_GUIDE.ADVISOR;
  const hidden = new Set(user?.role === 'OWNER' ? [] : hiddenNav);
  const filteredActions = base.quickActions.filter((a) => canSee(a.access, user) && !hidden.has(a.href));
  return {
    ...base,
    quickActions: filteredActions.length > 0 ? filteredActions : base.quickActions,
  };
}

/**
 * Plain-English 1-line guide for every page (and `?tab=`) in Betterway OS.
 */
export const PAGE_GUIDES: Record<string, PageGuideInfo> = {
  '/os': {
    title: 'Home — All Workspaces',
    summary: 'Start your day here: pick one of your 4 role buttons, check today’s live pulse & reminders, or open any workspace.',
    whyUsed: 'Gives every team member one clean starting point so nobody gets lost looking for a screen.',
    whoUsesIt: 'All Staff & Owners',
    visualType: 'home-launcher',
  },
  '/os/dashboard': {
    title: 'Business Dashboard',
    summary: 'See live Ongoing leads (green), Cancelled/Lost alerts (red with reason), bank email briefings, and your tasks.',
    whyUsed: 'Gives instant visibility to the Advisor, Team Manager, and Owners without asking for manual status updates.',
    whoUsesIt: 'All Staff · Managers · Owners',
    visualType: 'live-pulse',
    nextStep: { label: 'Open Case Desk', href: '/os/coordinator', access: 'pipeline' },
  },
  '/os/executive': {
    title: 'Executive Overview',
    summary: 'Whole-company Owner view of revenue, loan book, team performance, and urgent exceptions.',
    whyUsed: 'Lets Warda and Shabib check company health across every department in seconds.',
    whoUsesIt: 'Owners Only',
    visualType: 'comms-field-owner',
  },
  '/os/cold-calling': {
    title: 'Cold Calling Sheet',
    summary: 'Paste or add phone numbers, dial prospects, write remarks inline, and turn interested callers into permanent-Ref leads.',
    whyUsed: 'Keeps daily outbound calling fast and organized before leads enter the formal CRM.',
    whoUsesIt: 'Advisors · Team Manager',
    visualType: 'cold-calling',
    nextStep: { label: 'Follow-Ups Queue', href: '/os/cold-calling/followups', access: 'pipeline' },
  },
  '/os/cold-calling/followups': {
    title: 'Cold Calling Follow-Ups',
    summary: 'Dedicated list of scheduled callbacks and overdue prospects from your cold calling sheet.',
    whyUsed: 'Ensures warm callers are called back on time and converted into official Leads.',
    whoUsesIt: 'Advisors · Team Manager',
    visualType: 'cold-calling',
    nextStep: { label: 'Go to Leads & CRM', href: '/os/crm', access: 'pipeline' },
  },
  '/os/crm': {
    title: 'CRM — Leads & Enquiries',
    summary: 'Add incoming leads, lock a permanent BW-REF # for each borrower, track callbacks, and move ready buyers to Mortgage Desk.',
    whyUsed: 'Single source of truth for every prospect so zero leads slip through the cracks.',
    whoUsesIt: 'Advisors · Team Manager · Owners',
    visualType: 'crm-leads',
    nextStep: { label: 'Check Eligibility & Proposal', href: '/os/mortgage-desk', access: 'pipeline' },
  },
  '/os/mortgage-desk': {
    title: 'Mortgage Desk — 3-Bank Proposal & Math',
    summary: 'Check CBUAE 50% DBR & LTV eligibility, compare 3 UAE banks side-by-side with exact fees, and track valuations.',
    whyUsed: 'Helps advisors give accurate, transparent mortgage quotes before opening a bank application.',
    whoUsesIt: 'Advisors · Team Manager · Ops',
    visualType: 'mortgage-math',
    nextStep: { label: 'Open Client Case Login', href: '/os/coordinator', access: 'pipeline' },
  },
  '/os/coordinator': {
    title: 'Mortgage Cases — Simple Case Desk',
    summary: 'Track every client file in 5 simple steps: Team Manager opens case → Elton (Ops) reviews → Bank emailed with same Ref # → Replies tracked.',
    whyUsed: 'Eliminates back-and-forth confusion by showing exactly who acts next and letting you alert Ops, Team Manager, or Owners in 1 click.',
    whoUsesIt: 'Team Manager · Ops (Elton) · Advisors · Owners',
    visualType: 'case-desk',
    nextStep: { label: 'View 12-Stage Deals Board', href: '/os/pipeline', access: 'pipeline' },
  },
  '/os/pipeline': {
    title: 'Deals Board (12-Stage Pipeline)',
    summary: 'Visual board of every mortgage case from Enquiry to Pre-Approval, Valuation, FOL, Developer NOC, DLD Transfer, and Disbursal.',
    whyUsed: 'Shows every deal’s exact milestone and proof documents in one visual board.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'deals-board',
    nextStep: { label: 'Sales & Disbursal Files', href: '/os/sales', access: 'pipeline' },
  },
  '/os/sales': {
    title: 'Sales & Disbursal Files',
    summary: 'Manage each closing step: Client Mandate & KFS, Pre-Approval offers, Form F, Developer NOC, Final Offer Letter, and Manager Cheques.',
    whyUsed: 'Keeps every signed document and payout split ready for Dubai Land Department transfer day.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'sales-disbursal',
  },
  '/os/expenses': {
    title: 'Expenses & Petty Cash Hub',
    summary: 'Log staff expense claims with receipts, track the live office petty cash float, and export all-time reports.',
    whyUsed: 'Replaces scattered paper receipts with one transparent, Owner-approved expense ledger.',
    whoUsesIt: 'All Staff · Office Admin · Owners',
    visualType: 'expenses-petty-cash',
  },
  '/os/accounts': {
    title: 'Accounts, Invoices & UAE VAT',
    summary: 'Issue UAE 5% VAT tax invoices to banks/clients, log confirmed receipts, split 50/50 commissions, and review VAT 201.',
    whyUsed: 'Keeps company invoicing, advisor payouts, and FTA VAT records accurate in one place.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'accounts-vat',
  },
  '/os/compliance': {
    title: 'Compliance, KYC & AML',
    summary: 'Run borrower KYC & CBUAE KFS checks, screen AML/goAML lists, and monitor company trade licence & bank panel renewals.',
    whyUsed: 'Keeps Betterway Mortgages LLC 100% compliant with CBUAE, RERA, and UAE AML rules.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'compliance-kyc',
  },
  '/os/staff': {
    title: 'Staff Master List & Complete UAE HR',
    summary: 'View every team member’s full HR dossier: Passport, Emirates ID, Visa dates, MOHRE WPS salary, documents, and role access.',
    whyUsed: 'One complete HR register so visas, contracts, salaries, and access are never out of date.',
    whoUsesIt: 'HR · Office Admin · Owners',
    visualType: 'staff-hr-access',
    nextStep: { label: 'Role & Access Checklist', href: '/os/roles-access' },
  },
  '/os/roles-access': {
    title: 'Role & Access Checklist',
    summary: 'Interactive checklist of all 7 staff roles and 40 permissions — check or adjust exactly what each person can view or do.',
    whyUsed: 'Protects sensitive data and makes every staff member’s responsibilities crystal clear.',
    whoUsesIt: 'Owners · HR · Office Admin',
    visualType: 'staff-hr-access',
  },
  '/os/employees': {
    title: 'Team Directory, QR Check-In & Leaves',
    summary: 'Manage daily Reception QR attendance, leave approvals, visa/EID renewals, WPS salary slips, and advisor leaderboard.',
    whyUsed: 'Runs daily people operations and office attendance automatically.',
    whoUsesIt: 'All Staff · HR · Owners',
    visualType: 'staff-hr-access',
  },
  '/os/documents': {
    title: 'Document Studio (40+ Corporate Templates)',
    summary: 'Create official mortgage, ops, HR, and compliance letters on editable Betterway corporate letterhead and export PDF/Word.',
    whyUsed: 'Guarantees every letter leaving Betterway looks consistent, official, and error-free.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
  },
  '/os/vault': {
    title: 'Client Document Vault',
    summary: 'Store and verify each client’s Passport, Emirates ID, payslips, salary certificate, and 6-month bank statements.',
    whyUsed: 'Keeps every borrower’s document checklist in one safe place for Ops and bank submission.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'docs-vault-tools',
  },
  '/os/calculators': {
    title: 'UAE Mortgage Calculators Suite',
    summary: 'Run instant EMI, CBUAE DBR, LTV, Self-Employed CTO, Non-Resident haircut, DLD cash-to-close, and buyout savings math.',
    whyUsed: 'Gives fast, accurate UAE mortgage answers while speaking with a client.',
    whoUsesIt: 'All Mortgage Staff',
    visualType: 'mortgage-math',
  },
  '/os/utilities': {
    title: 'Office Utility Tools & Master Backup',
    summary: 'Merge/split PDFs, scan Emirates IDs (OCR), validate UAE IBANs, generate WhatsApp QR codes, or download the full Excel backup.',
    whyUsed: 'Puts everyday document and UAE utility tools right inside Betterway OS.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
  },
  '/os/inside': {
    title: 'Betterway Inside (Team Chat)',
    summary: 'Organized company channels (#attendance-checkin, #bank-rm-updates, #pre-approvals) plus direct staff messages.',
    whyUsed: 'Keeps work conversations searchable and separate from personal messaging apps.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
  },
  '/os/sip-calls': {
    title: 'Betterway Phone & Dialer',
    summary: 'Make office calls with masked caller ID, view staff extensions & bank RM direct lines, and check call logs.',
    whyUsed: 'Protects client privacy and keeps every office call logged automatically.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
  },
  '/os/meetings': {
    title: 'Video & Team Meetings',
    summary: 'Start or join in-house video rooms, team huddles, Google Meet, or Zoom sessions.',
    whyUsed: 'Run daily standups, client consultations, and Owner briefings in one click.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
  },
  '/os/field-gps': {
    title: 'Field Visits & GPS Check-In',
    summary: 'Check in with live location when visiting a bank, property valuation, developer, or DLD trustee — includes SOS button.',
    whyUsed: 'Verifies outside meetings automatically and keeps field staff safe.',
    whoUsesIt: 'Advisors · Ops · Managers · Owners',
    visualType: 'comms-field-owner',
  },
  '/os/website-studio': {
    title: 'Website & Social Studio',
    summary: 'Publish updated UAE bank rates, hot mortgage offers, and review incoming leads from betterwaymortgages.ae.',
    whyUsed: 'Keeps the public website synchronized with live rates and captures every online enquiry.',
    whoUsesIt: 'IT & Marketing · Office Admin · Owners',
    visualType: 'comms-field-owner',
  },
  '/os/master-log': {
    title: 'Company Master Records',
    summary: 'Maintain master lists of UAE partner banks, developers, communities, office branches, and departments.',
    whyUsed: 'Changes go through Owner approval so company reference data stays 100% clean.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'comms-field-owner',
  },
  '/os/command-center': {
    title: 'Team Today (Operations Command)',
    summary: 'Live view of who is in the office today, cases by stage, manager approvals, delete bin, and closing calendar.',
    whyUsed: 'Lets managers coordinate the whole team’s daily workload from one screen.',
    whoUsesIt: 'Team Manager · Ops · Owners',
    visualType: 'live-pulse',
  },
  '/os/place': {
    title: 'Owner Home & Executive Suite',
    summary: 'Dedicated Owner command hub for daily plans, verified field visits, closing files, vault, live rates, and commissions.',
    whyUsed: 'Gives Warda and Shabib every executive tool grouped cleanly in one workspace.',
    whoUsesIt: 'Owners Only',
    visualType: 'comms-field-owner',
  },
  '/os/corner': {
    title: 'Owner Decisions & Private Deals',
    summary: 'Approve/reject company requests in one list, manage confidential VIP deals, and view combined VAT & P&L.',
    whyUsed: 'Centralizes all executive sign-offs and private high-net-worth files.',
    whoUsesIt: 'Owners Only',
    visualType: 'comms-field-owner',
  },
  '/os/office': {
    title: 'Sticky Notes, Alarms & Office Tools',
    summary: 'Post Home board reminders & timed alarms, manage custom invoices, agent commissions, and the warning register.',
    whyUsed: 'Handles everyday office announcements and admin records cleanly.',
    whoUsesIt: 'All Staff · Office Admin · Owners',
    visualType: 'reminders-tasks',
  },
  '/os/ai': {
    title: 'Betterway In-House Intelligence',
    summary: 'Private UAE mortgage underwriting playbook and free local/cloud assistant with zero monthly AI bill.',
    whyUsed: 'Helps staff look up UAE bank policies and complex scenarios fast without leaking client PII.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
  },
  '/os/account': {
    title: 'My Password',
    summary: 'Change your own sign-in password, or give a staff member a new temporary password.',
    whyUsed: 'Keeps every account protected with a password only its owner knows.',
    whoUsesIt: 'All Staff · Owners, HR & Office Admin for resets',
    visualType: 'comms-field-owner',
  },
  '/os/settings': {
    title: 'Company Settings',
    summary: 'Configure Oud Metha office Wi-Fi, GPS geofence, reception QR code, and website integration.',
    whyUsed: 'Controls company-wide technical setup from one Admin screen.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'comms-field-owner',
  },
  '/os/sidebar': {
    title: 'Dedicated All-Pages Directory',
    summary: 'Browse or search every single screen in Betterway OS in one full-page directory.',
    whyUsed: 'Fast map of the whole system whenever you want to jump straight to any sub-page.',
    whoUsesIt: 'All Staff',
    visualType: 'home-launcher',
  },
  '/os/academy': {
    title: 'Betterway Self-Learning Academy & Workbook',
    summary: 'Learn every UAE mortgage rule, 68 jargons, live formulas, role checklists, and printable corporate workbooks in plain English.',
    whyUsed: 'Trains new joiners and sharpens advisors without jargon confusion.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
  },
  '/os/digital-cards': {
    title: 'Quiet-Luxury NFC Cards & Individual Staff Kits',
    summary: 'Export print-ready Matte Obsidian, Alabaster, or Titanium NFC cards, vCards, email signatures, LinkedIn banners, and Zoom backdrops for every team member.',
    whyUsed: 'Equips every owner and staff member with restrained private-banking corporate identity assets.',
    whoUsesIt: 'All Staff · HR · Owners',
    visualType: 'staff-hr-access',
  },
  '/os/qr-scanner': {
    title: 'Fixed QR Attendance Scanner & Reception Kiosk',
    summary: 'Scan the 20-second rotating QR or run full-screen Fixed Reception Kiosk mode locked strictly to Betterway_Mortgage office Wi-Fi.',
    whyUsed: 'Guarantees verified Oud Metha office attendance via live camera, USB desk scanner, or mobile badge.',
    whoUsesIt: 'All Staff · Reception · HR · Owners',
    visualType: 'staff-hr-access',
  },
  '/os/demo-scenarios': {
    title: 'Full Niche UAE Mortgage Scenarios Showcase',
    summary: 'Walk through 16 complete Dubai mortgage Wins, Rescues, Bank Reverts, and Educational Losses with exact numbers & CBUAE lessons.',
    whyUsed: 'Demonstrates every real-world niche scenario cleanly inside an isolated Demo Sandbox.',
    whoUsesIt: 'Demo Account · Training · All Staff',
    visualType: 'case-desk',
  },
};

export function getPageGuide(pathname: string, search = ''): PageGuideInfo {
  const tab = new URLSearchParams(search).get('tab');
  const nav = findNav(pathname, search);
  const basePath = pathname.startsWith('/os/master-log/') ? '/os/master-log' : pathname;
  const exact = PAGE_GUIDES[basePath];
  if (exact) {
    if (tab && nav?.item?.desc) {
      return {
        ...exact,
        title: nav.item.label,
        summary: `${nav.item.desc}. ${exact.summary}`,
      };
    }
    return exact;
  }
  if (nav) {
    return {
      title: nav.item.label,
      summary: nav.item.desc || `Open and manage ${nav.item.label} inside ${nav.section.label}.`,
      whyUsed: `Part of the ${nav.section.label} workspace to keep team work structured and traceable.`,
      whoUsesIt: 'Authorized Staff',
      visualType: 'home-launcher',
    };
  }
  return {
    title: 'Betterway OS Workspace',
    summary: 'Work on this screen and turn ON Guide (?) at the top anytime to inspect any section or box.',
    whyUsed: 'Every screen follows Betterway Mortgages LLC corporate standards.',
    whoUsesIt: 'Authorized Staff',
    visualType: 'home-launcher',
  };
}

/**
 * Explicit section & box explanations keyed by `data-bw-guide="..."`.
 */
export const SECTION_GUIDES: Record<string, GuideEntry> = {
  'home-hero': {
    id: 'home-hero',
    title: 'Welcome Banner & Instant Search',
    whatItIs: 'Your daily greeting header with live Dubai time, 4 quick numbers, and an instant search bar for every tool in Betterway OS.',
    whyUsed: 'Lets you jump directly to any screen, calculator, or page by typing 2–3 letters instead of clicking through menus.',
    whoUsesIt: 'All Staff & Owners',
    visualType: 'home-launcher',
  },
  'home-quick-start': {
    id: 'home-quick-start',
    title: 'Start Here — Your 4 Daily Actions',
    whatItIs: 'Four big shortcut cards picked automatically for your exact role (Owner, Team Manager, Ops, Advisor, HR, IT, or Admin).',
    whyUsed: 'So you never feel overwhelmed by all 21 company modules — your top daily jobs are right at the top.',
    whoUsesIt: 'Tailored to Your Signed-In Role',
    visualType: 'home-launcher',
  },
  'home-sections': {
    id: 'home-sections',
    title: 'All Workspaces Grid',
    whatItIs: 'Every department workspace your account has permission to open, grouped cleanly in 6 clear categories.',
    whyUsed: 'Use the category filter buttons to focus on just Mortgage Flow, Money & Docs, or Team — and click any card to open it.',
    whoUsesIt: 'Filtered Automatically by Role',
    visualType: 'home-launcher',
  },
  'home-live-pulse': {
    id: 'home-live-pulse',
    title: 'Today · Live Pulse',
    whatItIs: 'A live snapshot of today’s new enquiries, how many staff have checked in via QR, and how many approvals are waiting.',
    whyUsed: 'Shows what is happening in the office right now in 1 second, plus 1-click buttons for Check-In, Expenses, and Inside Chat.',
    whoUsesIt: 'All Staff & Owners',
    visualType: 'live-pulse',
  },
  'home-reminders': {
    id: 'home-reminders',
    title: 'Office Reminders & Alerts',
    whatItIs: 'Pinned company sticky notes, daily announcements, and timed pop-up office alarms.',
    whyUsed: 'Makes sure nobody misses important bank rate updates, office schedules, or urgent Owner reminders.',
    whoUsesIt: 'All Staff (Owners/Admin can pin)',
    visualType: 'reminders-tasks',
  },
  'home-tasks': {
    id: 'home-tasks',
    title: 'Assigned Tasks & Follow-Ups',
    whatItIs: 'Your personal and team task checklist, highlighted green for Ongoing and red for Overdue.',
    whyUsed: 'Tracks every daily action and client callback with proof attachments so nothing gets forgotten.',
    whoUsesIt: 'All Staff & Managers',
    visualType: 'reminders-tasks',
  },
  'home-pinned-workflow': {
    id: 'home-pinned-workflow',
    title: 'Pinned 6-Step Mortgage Workflow',
    whatItIs: 'The exact step-by-step path every client follows: 01 Cold Calling → 02 Follow-Ups → 03 Leads (Ref #) → 04 Enquiry & Math → 05 Case Login → 06 Expenses.',
    whyUsed: 'Acts as a visual checklist so even a brand-new advisor knows the exact order of work in 1 second.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'pinned-workflow',
  },
  'home-expenses': {
    id: 'home-expenses',
    title: 'Quick Expense Sheet & Petty Cash',
    whatItIs: 'A fast box right on Home to log an expense with a receipt photo or check the office petty cash balance.',
    whyUsed: 'Saves time by letting staff submit claims on the spot without leaving Home.',
    whoUsesIt: 'All Staff · Office Admin · Owners',
    visualType: 'expenses-petty-cash',
  },
  'workflow-stepper': {
    id: 'workflow-stepper',
    title: 'Step-by-Step Section Bar (Prev / Next)',
    whatItIs: 'Shows all sub-screens inside the current section in numbered order, with Prev and Next buttons on the right.',
    whyUsed: 'Lets you move through multi-step desks one screen after another without reopening the menu.',
    whoUsesIt: 'All Staff',
    visualType: 'pinned-workflow',
  },
  'case-desk-header': {
    id: 'case-desk-header',
    title: 'Client Case Desk Header',
    whatItIs: 'Top control bar showing how many cases are waiting for YOU right now, plus "+ New Client Case" and "Client Portal".',
    whyUsed: 'Tells you immediately if anything needs your action and lets Team Managers open a new Case Login in 3 short steps.',
    whoUsesIt: 'Team Manager · Ops (Elton) · Advisors · Owners',
    visualType: 'case-desk',
  },
  'case-desk-steps': {
    id: 'case-desk-steps',
    title: '5-Step Case Progress Filter',
    whatItIs: 'Five clickable steps showing how many cases sit at: 1 New case → 2 Sent to Ops → 3 Ops review → 4 Sent to bank → 5 Bank reply.',
    whyUsed: 'Click any step to filter the list instantly and spot where files are waiting.',
    whoUsesIt: 'Team Manager · Ops (Elton) · Owners',
    visualType: 'case-desk',
  },
  'case-desk-todo': {
    id: 'case-desk-todo',
    title: 'Your To-Do List (Waiting on You)',
    whatItIs: 'A focused shortlist showing ONLY the cases currently waiting on your desk.',
    whyUsed: 'Zero noise — just click the action button on each row to move the case to the next person.',
    whoUsesIt: 'Tailored to Your Role (TM vs Ops)',
    visualType: 'case-desk',
  },
  'case-desk-list': {
    id: 'case-desk-list',
    title: 'All Active Case Cards',
    whatItIs: 'Every mortgage case with its locked Ref #, client name, 5-dot progress, who it is waiting on, and a 1-click action or Remind button.',
    whyUsed: 'Even a 3rd person looking at the screen understands in 1 second where every case is and who acts next.',
    whoUsesIt: 'Team Manager · Ops · Advisors (own) · Owners',
    visualType: 'case-desk',
  },
  'dash-lead-monitor': {
    id: 'dash-lead-monitor',
    title: 'Live Lead Status Monitor (Green / Red)',
    whatItIs: 'Live table of every lead highlighted GREEN when Ongoing/In Process and RED when Cancelled/Lost with the exact reason.',
    whyUsed: 'Gives instant clarity to the Advisor, Main Manager, and Owners on what is moving vs why a deal dropped.',
    whoUsesIt: 'Advisors (own) · Managers · Owners',
    visualType: 'crm-leads',
  },
  'dash-bank-intel': {
    id: 'dash-bank-intel',
    title: 'Owner Bank Mail Intelligence',
    whatItIs: 'Live summary of all bank emails sent by Elton (Ops) and replies received from banks, including missing docs requested by banks.',
    whyUsed: 'Keeps Owners briefed automatically on every bank conversation without chasing staff for screenshots.',
    whoUsesIt: 'Owners · Operations · Team Manager',
    visualType: 'case-desk',
  },
  'dash-lifecycle': {
    id: 'dash-lifecycle',
    title: '3-Stage Lifecycle Funnel (Leads → Enquiry → Client)',
    whatItIs: 'Counts moving cleanly from incoming Leads to qualified Enquiries to committed Client Case Logins.',
    whyUsed: 'Shows conversion health at a glance using Betterway’s exact 3-stage terminology.',
    whoUsesIt: 'All Mortgage Staff & Owners',
    visualType: 'pinned-workflow',
  },
  'pipe-stages': {
    id: 'pipe-stages',
    title: '12-Stage Deal Counts Strip',
    whatItIs: 'Shows how many active mortgage files are sitting in each of the 12 official Dubai mortgage stages from Enquiry to Disbursal.',
    whyUsed: 'Spots pile-ups at Pre-Approval, Valuation, or Developer NOC in one glance.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'deals-board',
  },
  // Home category wrappers
  'cat:crm': {
    id: 'cat:crm',
    title: '1. Mortgage Workflow Apps',
    whatItIs: 'All 5 workspaces that take a client from first Cold Call to Lead (Ref #), Bank Proposal, Case Login, and Disbursal.',
    whyUsed: 'Follow these cards from left to right for every client mortgage.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'pinned-workflow',
  },
  'cat:internal': {
    id: 'cat:internal',
    title: '2. Dashboards, Owner Suite & Team Comms',
    whatItIs: 'Live Business Dashboard, Owner Decisions, Team Today command, Betterway Inside chat, and Office Phone.',
    whyUsed: 'Stay aligned across the team and monitor live progress every day.',
    whoUsesIt: 'All Staff & Owners',
    visualType: 'live-pulse',
  },
  'cat:erp': {
    id: 'cat:erp',
    title: '3. Money, Documents & Compliance',
    whatItIs: 'Expenses & Petty Cash, Tax Invoices & VAT, Document Studio & Client Vault, Company Records, and KYC/AML Compliance.',
    whyUsed: 'Handles every financial, legal, and document record for Betterway Mortgages LLC.',
    whoUsesIt: 'All Staff (Finance/Compliance for Admin & Owners)',
    visualType: 'accounts-vat',
  },
  'cat:hrm': {
    id: 'cat:hrm',
    title: '4. Team, HR & Field Visits',
    whatItIs: 'Staff HR Master List, Role & Access Checklist, Reception QR check-in, leaves, visas, WPS payroll, and GPS Field Visits.',
    whyUsed: 'Manages people, office attendance, access permissions, and outside bank/trustee meetings.',
    whoUsesIt: 'All Staff · HR · Owners',
    visualType: 'staff-hr-access',
  },
  'cat:social': {
    id: 'cat:social',
    title: '5. Website & Social Media',
    whatItIs: 'Control panel for betterwaymortgages.ae live bank rates, hot offers, and incoming website enquiries.',
    whyUsed: 'Publishes marketing offers live and feeds website leads straight into Betterway OS.',
    whoUsesIt: 'IT & Marketing · Admin · Owners',
    visualType: 'comms-field-owner',
  },
  'cat:tools': {
    id: 'cat:tools',
    title: '6. Tools, Calculators & Settings',
    whatItIs: 'PDF/OCR tools, 12 UAE mortgage calculators, private underwriting playbook, and company settings.',
    whyUsed: 'Everyday helpers to calculate, scan, translate, and configure Betterway OS.',
    whoUsesIt: 'All Staff (Settings for Admin & Owners)',
    visualType: 'docs-vault-tools',
  },
  // Home individual launcher module cards (`app:<key>`)
  'app:cold_calling': {
    id: 'app:cold_calling',
    title: 'Cold Calling',
    whatItIs: 'Dialing sheet with inline remarks, separate Follow-Ups queue, and 1-click conversion into permanent-Ref Leads.',
    whyUsed: 'Step 01 of the mortgage workflow — turn raw phone numbers into tracked leads.',
    whoUsesIt: 'Advisors · Team Manager',
    visualType: 'cold-calling',
    href: '/os/cold-calling',
  },
  'app:clients': {
    id: 'app:clients',
    title: 'CRM (Leads & Enquiries)',
    whatItIs: 'Central register of all Leads with locked BW-REF #, borrower contacts, WhatsApp/Email inbox, and follow-up calls.',
    whyUsed: 'Step 03 — track every prospect cleanly until they qualify for a mortgage proposal.',
    whoUsesIt: 'Advisors · Team Manager · Owners',
    visualType: 'crm-leads',
    href: '/os/crm',
  },
  'app:mortgage_desk': {
    id: 'app:mortgage_desk',
    title: 'Mortgage Desk & Case Cases',
    whatItIs: '3-bank proposal maker, CBUAE DBR/LTV eligibility checker, valuation schedule, and the simple 5-step Case Desk.',
    whyUsed: 'Steps 04 & 05 — calculate eligibility, send quotes, and hand cases to Elton (Ops) for bank login.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'mortgage-math',
    href: '/os/mortgage-desk',
  },
  'app:pipeline': {
    id: 'app:pipeline',
    title: 'Deals Board (12 Stages)',
    whatItIs: 'Visual Kanban & Table tracker for every mortgage from Enquiry through Pre-Approval, FOL, NOC, DLD, and Disbursal.',
    whyUsed: 'Shows every live deal side by side so managers spot delays immediately.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'deals-board',
    href: '/os/pipeline',
  },
  'app:sales': {
    id: 'app:sales',
    title: 'Sales & Disbursal',
    whatItIs: 'Closing workspace for Mandates/KFS, Pre-Approval letters, Form F, Developer NOC, FOL, Manager Cheques, and refunds.',
    whyUsed: 'Tracks every legal paper and payout needed to complete DLD property transfer.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'sales-disbursal',
    href: '/os/sales',
  },
  'app:dashboard': {
    id: 'app:dashboard',
    title: 'Business Dashboard',
    whatItIs: 'Real-time overview of green Ongoing leads, red Cancelled/Lost alerts, bank email intelligence, and daily ledger.',
    whyUsed: 'Check company or personal mortgage performance in one glance.',
    whoUsesIt: 'All Staff · Managers · Owners',
    visualType: 'live-pulse',
    href: '/os/dashboard',
  },
  'app:shabib_corner': {
    id: 'app:shabib_corner',
    title: 'Owner Suite',
    whatItIs: 'Executive workspace for Approvals/Decisions, VIP Private Deals, Owner Vault, Live Bank Rates, and Combined VAT.',
    whyUsed: 'Gives Warda and Shabib 1-click governance over the entire company.',
    whoUsesIt: 'Owners Only',
    visualType: 'comms-field-owner',
    href: '/os/place',
  },
  'app:command': {
    id: 'app:command',
    title: 'Team Today',
    whatItIs: 'Live attendance board, team stage counts, manager approvals, delete bin, and closing calendar.',
    whyUsed: 'Helps managers run the daily morning huddle and clear bottlenecks.',
    whoUsesIt: 'Team Manager · Ops · Owners',
    visualType: 'live-pulse',
    href: '/os/command-center',
  },
  'app:messages': {
    id: 'app:messages',
    title: 'Betterway Inside',
    whatItIs: 'Internal team chat with dedicated channels for check-ins, bank RM updates, pre-approvals, and urgent alerts.',
    whyUsed: 'Keeps internal updates fast and organized inside the company platform.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
    href: '/os/inside',
  },
  'app:phone': {
    id: 'app:phone',
    title: 'Betterway Phone & Meetings',
    whatItIs: 'Office softphone with masked calling, bank RM extensions directory, call log, and in-house video meetings.',
    whyUsed: 'Call borrowers and banks professionally while keeping client numbers protected.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
    href: '/os/sip-calls',
  },
  'app:expenses': {
    id: 'app:expenses',
    title: 'Expenses & Reports',
    whatItIs: 'Staff expense claims with receipt uploads, live office Petty Cash cashbook, and all-time downloadable reports.',
    whyUsed: 'Tracks every dirham spent with Owner approval and VAT-ready exports.',
    whoUsesIt: 'All Staff · Office Admin · Owners',
    visualType: 'expenses-petty-cash',
    href: '/os/expenses',
  },
  'app:finance': {
    id: 'app:finance',
    title: 'Accounts & VAT',
    whatItIs: 'UAE 5% VAT Tax Invoices, Bank DSA receipts, 50/50 Advisor Commission splits, supplier bills, and VAT 201 reports.',
    whyUsed: 'Runs company accounting and advisor payouts cleanly without external spreadsheets.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'accounts-vat',
    href: '/os/accounts',
  },
  'app:vault': {
    id: 'app:vault',
    title: 'Documents & Client Vault',
    whatItIs: '40+ corporate letterhead templates (Document Studio), borrower KYC/statement folders, and PDF/OCR scan tools.',
    whyUsed: 'Stores client papers safely and produces official Betterway letters in seconds.',
    whoUsesIt: 'All Staff (Vault for Mortgage Staff)',
    visualType: 'docs-vault-tools',
    href: '/os/documents',
  },
  'app:master_log': {
    id: 'app:master_log',
    title: 'Company Records',
    whatItIs: 'Official company registries for 24 UAE banks, developers, Dubai communities, branches, and payment plans.',
    whyUsed: 'Keeps dropdowns and bank policies consistent everywhere — edits require Owner approval.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'comms-field-owner',
    href: '/os/master-log',
  },
  'app:compliance': {
    id: 'app:compliance',
    title: 'Compliance (KYC & AML)',
    whatItIs: 'Borrower KYC/KFS checks, AML/goAML screening, corporate trade licences, and bank panel approvals.',
    whyUsed: 'Protects Betterway Mortgages LLC during CBUAE, RERA, and bank audits.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'compliance-kyc',
    href: '/os/compliance',
  },
  'app:team': {
    id: 'app:team',
    title: 'Team, HR & Access',
    whatItIs: 'Staff Master List (complete UAE HR files), Role & Access 40-permission checklist, QR attendance, leaves, visas & WPS.',
    whyUsed: 'Manages every employee’s HR file, daily attendance, and system permissions in one place.',
    whoUsesIt: 'All Staff · HR · Owners',
    visualType: 'staff-hr-access',
    href: '/os/staff',
  },
  'app:field': {
    id: 'app:field',
    title: 'Field Visits (GPS)',
    whatItIs: 'Start a verified location check-in at a bank, property valuation, developer, or DLD trustee — includes SOS alert.',
    whyUsed: 'Logs outside meetings transparently and keeps field staff safe.',
    whoUsesIt: 'All Staff',
    visualType: 'comms-field-owner',
    href: '/os/field-gps',
  },
  'app:website': {
    id: 'app:website',
    title: 'Website & Social Studio',
    whatItIs: 'Update live rates, publish hot offers, and view incoming leads from betterwaymortgages.ae.',
    whyUsed: 'Keeps public marketing offers fresh and connects website enquiries to the OS.',
    whoUsesIt: 'IT & Marketing · Admin · Owners',
    visualType: 'comms-field-owner',
    href: '/os/website-studio',
  },
  'app:tools': {
    id: 'app:tools',
    title: 'Utility Tools & Calculators',
    whatItIs: 'PDF merge/split, ID OCR reader, UAE IBAN/EID validator, translator, 12 mortgage calculators, and full Excel backup.',
    whyUsed: 'One toolkit for every daily calculation, scan, or document task.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
    href: '/os/utilities',
  },
  'app:ai_lab': {
    id: 'app:ai_lab',
    title: 'In-House Intelligence',
    whatItIs: 'Private UAE mortgage underwriting playbook and zero-cost local/cloud assistant.',
    whyUsed: 'Answers policy and structuring questions quickly without sending client PII to paid tools.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
    href: '/os/ai',
  },
  'app:admin': {
    id: 'app:admin',
    title: 'Settings & Access Control',
    whatItIs: 'Office Wi-Fi, GPS geofence, reception QR setup, and the 40-permission Role & Access Checklist.',
    whyUsed: 'Lets Owners and Admins control office rules and permissions centrally.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'staff-hr-access',
    href: '/os/settings',
  },
};

const KEYWORD_MATCHERS: Array<{
  pattern: RegExp;
  whatItIs: string;
  whyUsed: string;
  whoUsesIt: string;
  visualType: VisualUsageType;
}> = [
  {
    pattern: /cold call|follow.?up|callback|dial/i,
    whatItIs: 'Outbound calling & callback queue for logging remarks and converting interested callers into Leads.',
    whyUsed: 'Keeps daily calling organized and ensures every warm prospect gets a permanent BW-REF #.',
    whoUsesIt: 'Advisors · Team Manager',
    visualType: 'cold-calling',
  },
  {
    pattern: /bank mail|bank email|bank login|ops review|case desk|case login|waiting on|your to-do/i,
    whatItIs: 'Live mortgage case workflow showing who acts next, document readiness, and in-platform bank emails.',
    whyUsed: 'Ensures smooth handoff from Team Manager to Elton (Ops) to the Bank with instant Owner briefings.',
    whoUsesIt: 'Team Manager · Ops (Elton) · Owners',
    visualType: 'case-desk',
  },
  {
    pattern: /dbr|ltv|eibor|proposal|eligib|calculat|cto|average balance|credit card|stress/i,
    whatItIs: 'UAE CBUAE mortgage math and bank comparison tool (Salaried, Self-Employed & Non-Resident).',
    whyUsed: 'Verifies max loan eligibility and builds clear 3-bank quotes with DLD & bank fees before applying.',
    whoUsesIt: 'Advisors · Team Manager · Ops',
    visualType: 'mortgage-math',
  },
  {
    pattern: /lead|enquir|crm|contact|whatsapp|routing|opportunit/i,
    whatItIs: 'Borrower Lead & Enquiry register carrying each prospect’s permanent BW-REF # and live green/red status.',
    whyUsed: 'Tracks every enquiry from first contact until the client is ready to apply for a mortgage.',
    whoUsesIt: 'Advisors · Team Manager · Owners',
    visualType: 'crm-leads',
  },
  {
    pattern: /kanban|12-step|12-stage|pipeline|stage/i,
    whatItIs: '12-stage mortgage progress board tracking deals from Enquiry to Pre-Approval, Valuation, FOL, NOC, and Disbursal.',
    whyUsed: 'Lets everyone see where each deal stands and what proof is required to move forward.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'deals-board',
  },
  {
    pattern: /mandate|kfs|form f|noc|dld|fol|cheque|disburs|refund|deal file/i,
    whatItIs: 'Closing and disbursal tracker for signed legal forms, bank offers, developer clearance, and transfer cheques.',
    whyUsed: 'Keeps every closing requirement verified ahead of Dubai Land Department transfer day.',
    whoUsesIt: 'Advisors · Team Manager · Ops · Owners',
    visualType: 'sales-disbursal',
  },
  {
    pattern: /expense|petty cash|voucher|claim/i,
    whatItIs: 'Expense & petty cash ledger with receipt uploads, Owner approval, and running cash-in-hand totals.',
    whyUsed: 'Keeps every company and staff expense documented and ready for monthly accounting.',
    whoUsesIt: 'All Staff · Office Admin · Owners',
    visualType: 'expenses-petty-cash',
  },
  {
    pattern: /invoice|receipt|commission|vat|bill|payment|matching|ledger|profit/i,
    whatItIs: 'Accounting & UAE 5% VAT tool for bank invoices, payment receipts, 50/50 advisor commissions, and VAT 201.',
    whyUsed: 'Maintains accurate company revenue, advisor payouts, and FTA VAT records.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'accounts-vat',
  },
  {
    pattern: /staff|hr|visa|emirates id|payroll|wps|leave|attendance|qr|role|access|permission|employee|warning/i,
    whatItIs: 'Staff HR, attendance, and permission control panel for Betterway’s team in Dubai.',
    whyUsed: 'Tracks check-ins, leaves, expiring visas/EIDs, WPS salaries, and exact screen access per person.',
    whoUsesIt: 'HR · Office Admin · Owners',
    visualType: 'staff-hr-access',
  },
  {
    pattern: /kyc|aml|goaml|licence|cbuae|rera|compliance|risk/i,
    whatItIs: 'Regulatory compliance panel for borrower KYC, AML screening, and corporate trade/bank licences.',
    whyUsed: 'Ensures full compliance with CBUAE, RERA, and UAE FIU rules.',
    whoUsesIt: 'Office Admin · Owners',
    visualType: 'compliance-kyc',
  },
  {
    pattern: /document|template|letterhead|vault|pdf|ocr|scan|backup|excel|word|translat/i,
    whatItIs: 'Document generation, client file storage, or PDF/OCR utility inside Betterway OS.',
    whyUsed: 'Produces branded letterhead files, organizes borrower documents, and speeds up bank pack prep.',
    whoUsesIt: 'All Staff',
    visualType: 'docs-vault-tools',
  },
  {
    pattern: /task|reminder|sticky|note|alarm|to-do/i,
    whatItIs: 'Action list and office reminders box with live status tracking and follow-up notes.',
    whyUsed: 'Keeps daily priorities and office alerts visible so nothing is missed.',
    whoUsesIt: 'All Staff',
    visualType: 'reminders-tasks',
  },
  {
    pattern: /chat|inside|channel|phone|sip|dialpad|meeting|video|gps|field|sos|website|hot offer|master log|owner|approval|decision/i,
    whatItIs: 'Internal collaboration, field verification, public website, or Owner governance module.',
    whyUsed: 'Keeps team communication, outside visits, live offers, and approvals traceable inside one OS.',
    whoUsesIt: 'Authorized Staff & Owners',
    visualType: 'comms-field-owner',
  },
];

export interface ResolveSectionInput {
  guideId?: string | null;
  heading?: string | null;
  ariaLabel?: string | null;
  textSnippet?: string | null;
  hasForm?: boolean;
  hasTable?: boolean;
  isTabBar?: boolean;
  pathname: string;
  search?: string;
}

/**
 * Resolves a clear plain-English GuideEntry for ANY section or box on ANY page.
 */
export function resolveSectionGuide(input: ResolveSectionInput): GuideEntry {
  const { guideId, heading, ariaLabel, textSnippet, hasForm, hasTable, isTabBar, pathname, search = '' } = input;
  if (guideId && SECTION_GUIDES[guideId]) {
    return SECTION_GUIDES[guideId];
  }

  const pageGuide = getPageGuide(pathname, search);
  const rawTitle = (heading || ariaLabel || '').replace(/\s+/g, ' ').trim();
  const cleanTitle = rawTitle.length > 68 ? `${rawTitle.slice(0, 65)}…` : rawTitle;
  const combined = `${cleanTitle} ${ariaLabel ?? ''} ${textSnippet ?? ''}`;

  if (isTabBar) {
    return {
      id: guideId || `tabbar:${pathname}`,
      title: cleanTitle || `${pageGuide.title} — Section Tabs`,
      whatItIs: `Switches between the different views inside ${pageGuide.title} without leaving the page.`,
      whyUsed: 'Keeps related work neatly separated so each screen stays clean, simple, and uncluttered.',
      whoUsesIt: pageGuide.whoUsesIt,
      visualType: pageGuide.visualType,
    };
  }

  for (const m of KEYWORD_MATCHERS) {
    if (m.pattern.test(combined)) {
      return {
        id: guideId || `matched:${pathname}:${cleanTitle || 'box'}`,
        title: cleanTitle || pageGuide.title,
        whatItIs: cleanTitle
          ? `The "${cleanTitle}" box inside ${pageGuide.title}. ${m.whatItIs}`
          : m.whatItIs,
        whyUsed: m.whyUsed,
        whoUsesIt: m.whoUsesIt,
        visualType: m.visualType,
      };
    }
  }

  // Intelligent contextual fallback using the page guide + element type
  const kindHint = hasForm
    ? 'Use this form box to enter details and save directly into Betterway OS.'
    : hasTable
      ? 'This live register lists records so you can review, filter, or act on each row.'
      : 'This summary box shows live information and quick actions for this screen.';

  return {
    id: guideId || `auto:${pathname}:${cleanTitle || 'box'}`,
    title: cleanTitle || pageGuide.title,
    whatItIs: cleanTitle
      ? `"${cleanTitle}" — part of ${pageGuide.title}. ${kindHint}`
      : `${pageGuide.title}. ${pageGuide.summary}`,
    whyUsed: pageGuide.whyUsed,
    whoUsesIt: pageGuide.whoUsesIt,
    visualType: pageGuide.visualType,
  };
}
