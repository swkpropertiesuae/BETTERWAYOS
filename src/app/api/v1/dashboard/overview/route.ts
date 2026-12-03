import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { PIPELINE_STAGES } from '@/lib/domain/workflow';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { hydrateTasksWithMeta } from '@/lib/workspace/task-followups-server';
import { canManageAllTasks, dubaiDateIso, normalizeUnifiedTask, sortUnifiedTasks } from '@/lib/tasks/unified';
import { dubaiDateString, listCaseLoginsForUser } from '@/lib/case-logins/store';
import type { CaseLoginRecord } from '@/lib/case-logins/types';

function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function buildRecentDubaiDates(days = 14): Array<{ date: string; dayLabel: string; isToday: boolean }> {
  const out: Array<{ date: string; dayLabel: string; isToday: boolean }> = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86_400_000);
    const date = dubaiDateString(d);
    const dayLabel = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    }).format(d);
    out.push({ date, dayLabel, isToday: i === 0 });
  }
  return out;
}

function buildOfflineSampleLeads(todayDubai: string): Array<Record<string, any>> {
  const daysAgo = (n: number) => dubaiDateString(new Date(Date.now() - n * 86_400_000));
  return [
    { id: 'ld-01', reference_code: 'BW-LD-901', contact_name: 'Hassan Al Falasi', contact_phone: '+971504112233', source_channel: 'Property Finder', referrer_name: 'Direct', assigned_to: 'local-reshma', property_price_aed: 3_400_000, status: 'Enquiry', received_date_dubai: todayDubai },
    { id: 'ld-02', reference_code: 'BW-LD-902', contact_name: 'Elena Petrova', contact_phone: '+971559028811', source_channel: 'Website', referrer_name: 'Direct', assigned_to: 'local-asif', property_price_aed: 4_100_000, status: 'Qualified', received_date_dubai: todayDubai },
    { id: 'ld-03', reference_code: 'BW-LD-903', contact_name: 'Rohan Kapoor', contact_phone: '+971528841100', source_channel: 'Bayut', referrer_name: 'Direct', assigned_to: 'local-daniel', property_price_aed: 2_600_000, status: 'New', received_date_dubai: todayDubai },
    { id: 'ld-04', reference_code: 'BW-LD-904', contact_name: 'Marcus Weber', contact_phone: '+491709988123', source_channel: 'WhatsApp', referrer_name: 'Non-Resident Desk', assigned_to: 'local-warda', property_price_aed: 5_500_000, status: 'Proposal Sent', received_date_dubai: daysAgo(1) },
    { id: 'ld-05', reference_code: 'BW-LD-905', contact_name: 'Mariam Al Zaabi', contact_phone: '+971507741290', source_channel: 'Referral', referrer_name: 'RERA Partner', assigned_to: 'local-shabib', property_price_aed: 4_800_000, status: 'Enquiry', received_date_dubai: daysAgo(1) },
    { id: 'ld-06', reference_code: 'BW-LD-906', contact_name: 'James Thornton', contact_phone: '+971583349901', source_channel: 'Website', referrer_name: 'Direct', assigned_to: 'local-reshma', property_price_aed: 3_100_000, status: 'New', received_date_dubai: daysAgo(2) },
    { id: 'ld-07', reference_code: 'BW-LD-907', contact_name: 'Aisha Siddiqui', contact_phone: '+971564420198', source_channel: 'Property Finder', referrer_name: 'Direct', assigned_to: 'local-elton', property_price_aed: 2_900_000, status: 'Converted', received_date_dubai: daysAgo(3) },
  ];
}

function isEnquiryStatus(statusRaw: unknown): boolean {
  const s = String(statusRaw || '').toLowerCase();
  return (
    s.includes('enquir') ||
    s.includes('qualif') ||
    s.includes('proposal') ||
    s.includes('dbr') ||
    s.includes('contacted') ||
    s.includes('interested') ||
    s.includes('convert')
  );
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const caps = getCapabilitiesForRole(auth.user.role);
  const isSupervisor = canManageAllTasks(auth.user.role);
  const todayDubai = dubaiDateIso();

  // Always load creator-isolated (or Owner-global) Case Logins
  const caseLogins: CaseLoginRecord[] = await listCaseLoginsForUser(auth.user).catch(() => []);

  let cases: Array<Record<string, any>> = [];
  let leads: Array<Record<string, any>> = [];
  let staffList: Array<Record<string, any>> = [];
  let allTasks: any[] = [];
  let myTasks: any[] = [];
  let checkedInUserIds = new Set<string>();
  let activeFieldVisits: any[] = [];
  let criticalAlerts: any[] = [];
  let pendingApprovals: any[] = [];
  let upcomingDeadlines: any[] = [];

  if (isSupabaseConfigured()) {
    try {
      const db = await getSupabaseAdmin();
      let casesQ = db.from('mortgage_cases').select('*').eq('deleted_soft', false);
      let leadsQ = db.from('leads').select('*').eq('deleted_soft', false);
      if (caps.pipelineScope === 'OWN') {
        casesQ = casesQ.eq('advisor_id', auth.user.id);
        leadsQ = leadsQ.eq('assigned_to', auth.user.id);
      }

      let tasksQ = db.from('tasks').select('*').order('due_date', { ascending: true }).limit(250);
      if (!isSupervisor) {
        tasksQ = tasksQ.or(`assigned_to.eq.${auth.user.id},created_by.eq.${auth.user.id}`);
      }

      let fieldQ = db.from('field_visits').select('*').in('status', ['ACTIVE', 'SOS']).order('started_at', { ascending: false });
      if (!caps.canViewFieldGpsAll) {
        fieldQ = fieldQ.eq('user_id', auth.user.id);
      }

      let eventsQ = db.from('calendar_events').select('*').eq('status', 'Scheduled').order('starts_at', { ascending: true }).limit(15);
      if (caps.pipelineScope === 'OWN') {
        eventsQ = eventsQ.eq('assigned_to', auth.user.id);
      }

      const [
        casesRes,
        leadsRes,
        tasksRes,
        notifsRes,
        attendanceRes,
        fieldRes,
        approvalsRes,
        usersRes,
        eventsRes,
      ] = await Promise.all([
        caps.pipelineScope === 'NONE' ? Promise.resolve({ data: [] }) : casesQ,
        caps.pipelineScope === 'NONE' ? Promise.resolve({ data: [] }) : leadsQ.order('created_at', { ascending: false }).limit(250),
        tasksQ,
        db.from('notifications').select('*').eq('recipient_user_id', auth.user.id).order('created_at', { ascending: false }).limit(30),
        db.from('attendance_events').select('id,user_id,event_kind,attendance_date_dubai').eq('attendance_date_dubai', todayDubai).order('created_at', { ascending: false }),
        fieldQ,
        auth.user.isOwner
          ? db.from('owner_approvals').select('id,approval_kind,approval_mode,title,status').in('status', ['PENDING', 'OWNER_1_APPROVED'])
          : Promise.resolve({ data: [] }),
        db.from('users').select('id,emp_code,name,designation,department,role,avatar_url,portrait_url,initials').eq('active', true),
        caps.pipelineScope === 'NONE' ? Promise.resolve({ data: [] }) : eventsQ,
      ]);

      cases = casesRes.data ?? [];
      leads = leadsRes.data ?? [];
      staffList = usersRes.data ?? [];
      const nameOf = new Map<string, string>(staffList.map((s: any) => [s.id, s.name]));
      const hydratedTasks = await hydrateTasksWithMeta(db, tasksRes.data ?? [], auth.user);
      allTasks = sortUnifiedTasks(hydratedTasks.map((t) => normalizeUnifiedTask(t as Record<string, unknown>, nameOf)));
      myTasks = allTasks.filter((t) => t.assigned_to === auth.user.id || t.created_by === auth.user.id);
      checkedInUserIds = new Set((attendanceRes.data ?? []).filter((a: any) => a.event_kind === 'CHECK_IN').map((a: any) => a.user_id));
      activeFieldVisits = fieldRes.data ?? [];
      criticalAlerts = notifsRes.data ?? [];
      pendingApprovals = approvalsRes.data ?? [];
      upcomingDeadlines = eventsRes.data ?? [];
    } catch {
      // Fallback safely to offline roster + Case Logins if Supabase is unreachable
      staffList = OFFICIAL_ROSTER.map((s) => ({
        id: `local-${s.slug}`,
        emp_code: s.empCode,
        name: s.name,
        designation: s.designation,
        department: s.department,
        role: s.role,
        avatar_url: s.avatarUrl,
        portrait_url: s.portraitUrl,
        initials: s.initials,
      }));
      const sampleLeads = buildOfflineSampleLeads(todayDubai);
      leads = auth.user.isOwner ? sampleLeads : sampleLeads.filter((l) => l.assigned_to === auth.user.id);
    }
  } else {
    staffList = OFFICIAL_ROSTER.map((s) => ({
      id: `local-${s.slug}`,
      emp_code: s.empCode,
      name: s.name,
      designation: s.designation,
      department: s.department,
      role: s.role,
      avatar_url: s.avatarUrl,
      portrait_url: s.portraitUrl,
      initials: s.initials,
    }));
    const sampleLeads = buildOfflineSampleLeads(todayDubai);
    leads = auth.user.isOwner ? sampleLeads : sampleLeads.filter((l) => l.assigned_to === auth.user.id);
  }

  // Merge legacy pipeline cases + new Creator-Isolated Case Logins for unified stage & volume visibility
  const syntheticCasesFromLogins = caseLogins.map((l) => ({
    id: l.id,
    case_code: l.refId,
    stage_code: l.pipelineStage,
    requested_loan_aed: l.propertyDetails.requestedLoanAed,
    dsa_rate_pct: 0.85,
    created_date_dubai: l.createdDateDubai,
    advisor_id: l.createdByUserId,
    advisor_name: l.createdByName,
  }));

  const mergedCases = [...cases, ...syntheticCasesFromLogins];

  const stageCounts = PIPELINE_STAGES.map((st) => {
    const items = mergedCases.filter((c) => c.stage_code === st.code);
    return {
      code: st.code,
      order: st.order,
      label: st.label,
      shortLabel: st.shortLabel,
      count: items.length,
      loanVolumeAed: items.reduce((s, c) => s + Number(c.requested_loan_aed || 0), 0),
      accentHex: st.accentHex,
    };
  });

  const loanBookAed = mergedCases.reduce((s, c) => s + Number(c.requested_loan_aed || 0), 0);
  const expectedDsaAed = Math.round(
    mergedCases.reduce((s, c) => s + (Number(c.requested_loan_aed || 0) * Number(c.dsa_rate_pct || 0.85)) / 100, 0),
  );
  const todayLeadsList = leads.filter((l) => l.received_date_dubai === todayDubai);
  const enquiriesList = leads.filter((l) => isEnquiryStatus(l.status));
  const todayEnquiriesList = todayLeadsList.filter((l) => isEnquiryStatus(l.status));
  const todayCaseLoginsList = caseLogins.filter((l) => l.createdDateDubai === todayDubai);

  // Exact 14-Day Dubai GST Day-by-Day Executive Operations Matrix (Leads -> Enquiries -> Logins -> Stages)
  const dateSlots = buildRecentDubaiDates(14);
  const dayByDayLedger = dateSlots.map(({ date, dayLabel, isToday }) => {
    const dayLeads = leads.filter((l) => l.received_date_dubai === date);
    const dayEnquiries = dayLeads.filter((l) => isEnquiryStatus(l.status));
    const dayLogins = caseLogins.filter((l) => l.createdDateDubai === date);
    const dayCases = cases.filter((c) => String(c.created_at || '').slice(0, 10) === date);
    const dayAllDeals = [
      ...dayLogins.map((l) => ({ stage: l.pipelineStage, loan: l.propertyDetails.requestedLoanAed })),
      ...dayCases.map((c) => ({ stage: c.stage_code, loan: Number(c.requested_loan_aed || 0) })),
    ];

    return {
      date,
      dayLabel,
      isToday,
      newLeads: dayLeads.length,
      enquiries: dayEnquiries.length,
      caseLogins: dayLogins.length + dayCases.length,
      preApprovals: dayAllDeals.filter((d) => d.stage === '06_PRE_APPROVAL').length,
      valuations: dayAllDeals.filter((d) => d.stage === '07_VALUATION').length,
      folSigned: dayAllDeals.filter((d) => d.stage === '08_FOL').length,
      developerNoc: dayAllDeals.filter((d) => d.stage === '09_DEVELOPER_NOC').length,
      disbursed: dayAllDeals.filter((d) => d.stage === '10_DISBURSAL').length,
      commissions: dayAllDeals.filter((d) => d.stage === '11_COMMISSION' || d.stage === '12_CLIENT_CARE').length,
      loggedVolumeAed: dayAllDeals.reduce((s, d) => s + d.loan, 0),
    };
  });

  // Owner-Only Staff Creator Breakdown (shows exact attribution of Leads, Enquiries, Logins & Loan Volume per creator)
  const ownerCreatorBreakdown = auth.user.isOwner
    ? (() => {
        const byCreator = new Map<
          string,
          {
            userId: string;
            name: string;
            role: string;
            leadsCount: number;
            enquiriesCount: number;
            caseLoginsCount: number;
            todayLoginsCount: number;
            preApprovalCount: number;
            disbursedCount: number;
            loanVolumeAed: number;
            portalsActivated: number;
          }
        >();

        for (const s of staffList) {
          byCreator.set(s.id, {
            userId: s.id,
            name: s.name,
            role: s.designation || s.role,
            leadsCount: 0,
            enquiriesCount: 0,
            caseLoginsCount: 0,
            todayLoginsCount: 0,
            preApprovalCount: 0,
            disbursedCount: 0,
            loanVolumeAed: 0,
            portalsActivated: 0,
          });
        }

        for (const l of leads) {
          const uid = String(l.assigned_to || '');
          if (!uid) continue;
          const row = byCreator.get(uid);
          if (row) {
            row.leadsCount += 1;
            if (isEnquiryStatus(l.status)) row.enquiriesCount += 1;
          }
        }

        for (const lg of caseLogins) {
          let row = byCreator.get(lg.createdByUserId);
          if (!row) {
            row = {
              userId: lg.createdByUserId,
              name: lg.createdByName,
              role: lg.createdByRole,
              leadsCount: 0,
              enquiriesCount: 0,
              caseLoginsCount: 0,
              todayLoginsCount: 0,
              preApprovalCount: 0,
              disbursedCount: 0,
              loanVolumeAed: 0,
              portalsActivated: 0,
            };
            byCreator.set(lg.createdByUserId, row);
          }
          row.caseLoginsCount += 1;
          if (lg.createdDateDubai === todayDubai) row.todayLoginsCount += 1;
          if (lg.pipelineStage === '06_PRE_APPROVAL') row.preApprovalCount += 1;
          if (lg.pipelineStage === '10_DISBURSAL' || lg.pipelineStage === '11_COMMISSION' || lg.pipelineStage === '12_CLIENT_CARE') {
            row.disbursedCount += 1;
          }
          row.loanVolumeAed += lg.propertyDetails.requestedLoanAed || 0;
          if (lg.clientPortal.activated) row.portalsActivated += 1;
        }

        return [...byCreator.values()].sort(
          (a, b) => b.caseLoginsCount - a.caseLoginsCount || b.loanVolumeAed - a.loanVolumeAed || b.leadsCount - a.leadsCount,
        );
      })()
    : [];

  const teamTaskSummary = staffList.map((s) => {
    const stTasks = isSupervisor
      ? allTasks.filter((t) => t.assigned_to === s.id)
      : s.id === auth.user.id
        ? myTasks
        : [];
    return {
      userId: s.id,
      name: s.name,
      designation: s.designation,
      avatarUrl: s.avatar_url,
      initials: s.initials,
      openCount: stTasks.filter((t) => t.status !== 'Done').length,
      criticalCount: stTasks.filter((t) => t.status !== 'Done' && t.priority === 'Critical').length,
      doneCount: stTasks.filter((t) => t.status === 'Done').length,
      checkedInToday: checkedInUserIds.has(s.id),
    };
  });

  const assignedClients = leads.slice(0, 12).map((l) => ({
    id: l.id,
    referenceCode: l.reference_code,
    contactName: l.contact_name,
    phoneDisplay: maskPhoneForRole(l.contact_phone, auth.user, false),
    sourceChannel: l.source_channel,
    referrerName: l.referrer_name || l.partner_agency || 'Direct',
    assignedTo: l.assigned_to,
    propertyPriceAed: Number(l.property_price_aed || 0),
    status: l.status,
    receivedDateDubai: l.received_date_dubai,
  }));

  return NextResponse.json({
    user: auth.user,
    todayDubai,
    visibilityScope: auth.user.isOwner ? 'OWNER_ALL_COMPANY' : 'CREATOR_ONLY',
    kpis: {
      loanBookAed,
      expectedDsaAed,
      activeCasesCount: mergedCases.length,
      totalLeadsCount: leads.length,
      todayEnquiriesCount: todayLeadsList.length,
      todayNewLeadsCount: todayLeadsList.length,
      todayQualifiedEnquiriesCount: todayEnquiriesList.length,
      todayCaseLoginsCount: todayCaseLoginsList.length,
      totalCaseLoginsCount: caseLogins.length,
      activatedPortalsCount: caseLogins.filter((l) => l.clientPortal.activated).length,
      checkedInCount: checkedInUserIds.size,
      totalStaffCount: staffList.length,
      activeFieldVisitsCount: activeFieldVisits.length,
      pendingApprovalsCount: pendingApprovals.length,
      eibor3m: EIBOR_SNAPSHOT.latest.threeMonth,
    },
    lifecycleSummary: {
      totalLeads: leads.length,
      todayLeads: todayLeadsList.length,
      totalEnquiries: enquiriesList.length,
      todayEnquiries: todayEnquiriesList.length,
      totalClientsLogins: caseLogins.length + cases.length,
      todayClientsLogins: todayCaseLoginsList.length,
      caseLoginsLoanVolumeAed: caseLogins.reduce((s, l) => s + (l.propertyDetails.requestedLoanAed || 0), 0),
      activatedPortalsCount: caseLogins.filter((l) => l.clientPortal.activated).length,
    },
    dayByDayLedger,
    ownerCreatorBreakdown,
    stageCounts,
    myTasks,
    teamTasks: isSupervisor ? allTasks : myTasks,
    teamTaskSummary,
    assignedClients,
    upcomingDeadlines,
    activeFieldVisits,
    criticalAlerts,
    pendingApprovals,
  });
}
