import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { PIPELINE_STAGES } from '@/lib/domain/workflow';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { getLatestLiveRatesSnapshot } from '@/lib/rates/live-eibor-engine';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { hydrateTasksWithMeta } from '@/lib/workspace/task-followups-server';
import { canManageAllTasks, dubaiDateIso, dubaiDayFromIso, normalizeUnifiedTask, sortUnifiedTasks } from '@/lib/tasks/unified';
import { dubaiDateString, listCaseLoginsForUser, listCorporateNotificationsForUser } from '@/lib/case-logins/store';
import { isDocRequestForDeclinedOnlyBank } from '@/lib/case-logins/mail-analyzer';
import type { CaseLoginRecord } from '@/lib/case-logins/types';
import {
  canViewAllLeadStatuses,
  classifyLeadStatus,
  listUnifiedLeadsForUser,
  type UnifiedLeadRecord,
} from '@/lib/leads/store';
import {
  getDemoCaseLogins,
  getDemoNotifications,
  getDemoPipelineCases,
  getDemoUnifiedLeads,
  isDemoSandboxUser,
} from '@/lib/demo/demo-sandbox';
import {
  buildHardMaskedVaultName,
  buildVaultPhoneIndex,
  canUserAccessVaultLead,
  isVaultPrivilegedUser,
  matchPhoneInVaultIndex,
  redactVaultSecretsFromText,
  VAULT_HARD_MASK_PHONE,
} from '@/lib/vault/lead-vault';
import { usesSharedDatabase } from '@/lib/supabase/configured';

const isSupabaseConfigured = usesSharedDatabase;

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

function isEnquiryStatus(statusRaw: unknown): boolean {
  const s = String(statusRaw || '').toLowerCase();
  return (
    s.includes('enquir') ||
    s.includes('qualif') ||
    s.includes('proposal') ||
    s.includes('dbr') ||
    s.includes('contacted') ||
    s.includes('interested') ||
    s.includes('in process') ||
    s.includes('ongoing') ||
    s.includes('logged in') ||
    s.includes('pre-approved') ||
    s.includes('convert')
  );
}

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const caps = getCapabilitiesForRole(auth.user.role);
  const isSupervisor = canManageAllTasks(auth.user.role);
  const todayDubai = dubaiDateIso();
  const isDemo = isDemoSandboxUser(auth.user);

  // Always load creator-isolated (or Owner-global) Case Logins + Unified Leads (or isolated Demo Sandbox)
  const [caseLogins, unifiedLeads]: [CaseLoginRecord[], UnifiedLeadRecord[]] = isDemo
    ? [getDemoCaseLogins(), getDemoUnifiedLeads()]
    : await Promise.all([
        listCaseLoginsForUser(auth.user).catch(() => []),
        listUnifiedLeadsForUser(auth.user).catch(() => []),
      ]);

  let cases: Array<Record<string, any>> = isDemo ? getDemoPipelineCases() : [];
  let dbLeads: Array<Record<string, any>> = [];
  let staffList: Array<Record<string, any>> = [];
  let allTasks: any[] = [];
  let myTasks: any[] = [];
  let checkedInUserIds = new Set<string>();
  let activeFieldVisits: any[] = [];
  let criticalAlerts: any[] = isDemo ? getDemoNotifications() : [];
  let pendingApprovals: any[] = [];
  let upcomingDeadlines: any[] = [];

  if (!isDemo && isSupabaseConfigured()) {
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
        corpNotifs,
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
        listCorporateNotificationsForUser(auth.user).catch(() => []),
      ]);

      cases = casesRes.data ?? [];
      dbLeads = leadsRes.data ?? [];
      staffList = usersRes.data ?? [];
      const nameOf = new Map<string, string>(staffList.map((s: any) => [s.id, s.name]));
      const hydratedTasks = await hydrateTasksWithMeta(db, tasksRes.data ?? [], auth.user);
      allTasks = sortUnifiedTasks(hydratedTasks.map((t) => normalizeUnifiedTask(t as Record<string, unknown>, nameOf)));
      myTasks = allTasks.filter((t) => t.assigned_to === auth.user.id || t.created_by === auth.user.id);
      checkedInUserIds = new Set((attendanceRes.data ?? []).filter((a: any) => a.event_kind === 'CHECK_IN').map((a: any) => a.user_id));
      activeFieldVisits = fieldRes.data ?? [];
      const seenAlertIds = new Set<string>();
      criticalAlerts = [...corpNotifs, ...(notifsRes.data ?? [])]
        .filter((n: any) => {
          const id = String(n?.id || '');
          if (!id || seenAlertIds.has(id)) return false;
          seenAlertIds.add(id);
          return true;
        })
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 30);
      pendingApprovals = approvalsRes.data ?? [];
      upcomingDeadlines = eventsRes.data ?? [];
    } catch {
      staffList = OFFICIAL_ROSTER.map((s) => ({
        id: s.id,
        emp_code: s.empCode,
        name: s.name,
        designation: s.designation,
        department: s.department,
        role: s.role,
        avatar_url: s.avatarUrl,
        portrait_url: s.portraitUrl,
        initials: s.initials,
      }));
      criticalAlerts = await listCorporateNotificationsForUser(auth.user).catch(() => []);
    }
  } else {
    staffList = OFFICIAL_ROSTER.map((s) => ({
      id: s.id,
      emp_code: s.empCode,
      name: s.name,
      designation: s.designation,
      department: s.department,
      role: s.role,
      avatar_url: s.avatarUrl,
      portrait_url: s.portraitUrl,
      initials: s.initials,
    }));
    criticalAlerts = await listCorporateNotificationsForUser(auth.user).catch(() => []);
  }

  // Merge unified persistent leads (with permanent BW-REF, notice & cancellation reason) + legacy DB leads
  const seenRefs = new Set(unifiedLeads.map((l) => l.reference_code.toUpperCase()));
  const PERM_REF_RE = /\[Permanent Ref:\s*(BW-REF-[A-Z0-9-]+)\]/i;
  const leads: Array<Record<string, any>> = [
    ...unifiedLeads,
    ...dbLeads.filter((l) => {
      const refUpper = String(l.reference_code || '').trim().toUpperCase();
      if (refUpper && seenRefs.has(refUpper)) return false;
      const embedded = PERM_REF_RE.exec(String(l.notes || ''))?.[1]?.toUpperCase();
      if (embedded && seenRefs.has(embedded)) return false;
      return true;
    }),
  ];

  // Merge legacy pipeline cases + new Creator-Isolated Case Logins (deduped by case_code/refId and excluding all-declined)
  const seenDbCaseCodes = new Set(
    cases.map((c) => String(c.case_code || '').trim().toUpperCase()).filter(Boolean),
  );
  const isAllDeclinedLogin = (l: CaseLoginRecord) => {
    const bl = l.bankLogins ?? [];
    return bl.length > 0 && bl.every((b) => b.status === 'Declined');
  };
  const activeCaseLogins = caseLogins.filter((l) => !isAllDeclinedLogin(l));
  const nonDupActiveCaseLogins = activeCaseLogins.filter((l) => {
    const ref = String(l.refId || '').trim().toUpperCase();
    return !ref || !seenDbCaseCodes.has(ref);
  });

  const syntheticCasesFromLogins = nonDupActiveCaseLogins.map((l) => ({
    id: l.id,
    case_code: l.refId,
    stage_code: l.pipelineStage,
    requested_loan_aed: Number(l.propertyDetails?.requestedLoanAed || 0),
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
  const todayCaseLoginsList = nonDupActiveCaseLogins.filter((l) => l.createdDateDubai === todayDubai);

  // Exact 14-Day Dubai GST Day-by-Day Executive Operations Matrix (Leads -> Enquiries -> Logins -> Stages)
  const dateSlots = buildRecentDubaiDates(14);
  const dayByDayLedger = dateSlots.map(({ date, dayLabel, isToday }) => {
    const dayLeads = leads.filter((l) => l.received_date_dubai === date);
    const dayEnquiries = dayLeads.filter((l) => isEnquiryStatus(l.status));
    const dayLogins = nonDupActiveCaseLogins.filter((l) => l.createdDateDubai === date);
    const dayCases = cases.filter((c) => dubaiDayFromIso(String(c.created_at || '')) === date);
    const dayAllDeals = [
      ...dayLogins.map((l) => ({ stage: l.pipelineStage, loan: Number(l.propertyDetails?.requestedLoanAed || 0) })),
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

        const stageOrderByCode = new Map(PIPELINE_STAGES.map((s) => [s.code as string, s.order]));

        for (const lg of caseLogins) {
          const declined = isAllDeclinedLogin(lg);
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
          if (!declined && lg.createdDateDubai === todayDubai) row.todayLoginsCount += 1;
          if (!declined && (stageOrderByCode.get(lg.pipelineStage) ?? 0) >= 6) row.preApprovalCount += 1;
          if (
            !declined &&
            (lg.pipelineStage === '10_DISBURSAL' || lg.pipelineStage === '11_COMMISSION' || lg.pipelineStage === '12_CLIENT_CARE')
          ) {
            row.disbursedCount += 1;
          }
          if (!declined) {
            row.loanVolumeAed += Number(lg.propertyDetails?.requestedLoanAed || 0);
          }
          if (lg.clientPortal?.activated) row.portalsActivated += 1;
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

  const vaultPrivileged = isVaultPrivilegedUser(auth.user);
  let vaultIdx: Awaited<ReturnType<typeof buildVaultPhoneIndex>> | null = null;
  let vaultUnavailable = false;
  if (!vaultPrivileged) {
    try {
      vaultIdx = await buildVaultPhoneIndex();
    } catch {
      vaultUnavailable = true;
    }
  }

  const safeLeadsForUi = vaultPrivileged
    ? leads
    : vaultUnavailable || !vaultIdx
      ? []
      : leads
          .map((l) => {
            const vHit = matchPhoneInVaultIndex(vaultIdx!, String(l.contact_phone || ''));
            if (!vHit) return l;
            if (!canUserAccessVaultLead(vHit, auth.user)) return null;
            return {
              ...l,
              contact_name: buildHardMaskedVaultName(vHit),
              contact_phone: VAULT_HARD_MASK_PHONE,
              status_notice: redactVaultSecretsFromText(String(l.status_notice || ''), vHit),
              cancellation_reason: redactVaultSecretsFromText(String(l.cancellation_reason || ''), vHit),
              follow_up_condition: redactVaultSecretsFromText(String(l.follow_up_condition || ''), vHit),
              _vaultHardMasked: true,
            };
          })
          .filter((l): l is NonNullable<typeof l> => Boolean(l));

  const assignedClients = safeLeadsForUi.slice(0, 12).map((l) => ({
    id: l.id,
    referenceCode: l.reference_code,
    contactName: l.contact_name,
    phoneDisplay: (l as { _vaultHardMasked?: boolean })._vaultHardMasked
      ? VAULT_HARD_MASK_PHONE
      : maskPhoneForRole(l.contact_phone, auth.user, false),
    sourceChannel: l.source_channel,
    referrerName: l.referrer_name || l.partner_agency || 'Direct',
    assignedTo: l.assigned_to,
    propertyPriceAed: Number(l.property_price_aed || 0),
    status: l.status,
    receivedDateDubai: l.received_date_dubai,
  }));

  const staffNameMap = new Map<string, string>(staffList.map((s: any) => [String(s.id), String(s.name)]));
  const leadStatusMonitor = safeLeadsForUi.map((l) => {
    const statusCategory = classifyLeadStatus(l.status);
    const creatorId = String(l.created_by_user_id || l.assigned_to || '');
    const creatorName = String(l.created_by_name || staffNameMap.get(creatorId) || 'Advisor');
    const assignedId = String(l.assigned_to || creatorId);
    const assignedToName = String(l.assigned_to_name || staffNameMap.get(assignedId) || creatorName);
    return {
      id: String(l.id),
      referenceCode: String(l.reference_code || ''),
      contactName: String(l.contact_name || 'Lead'),
      phoneDisplay: (l as { _vaultHardMasked?: boolean })._vaultHardMasked
        ? VAULT_HARD_MASK_PHONE
        : maskPhoneForRole(String(l.contact_phone || ''), auth.user, false),
      sourceChannel: String(l.source_channel || 'Direct'),
      community: String(l.community || 'Dubai'),
      propertyPriceAed: Number(l.property_price_aed || 0),
      monthlyIncomeAed: Number(l.monthly_income_aed || 0),
      status: String(l.status || 'New'),
      statusCategory,
      statusNotice: String(l.status_notice || ''),
      cancellationReason: String(l.cancellation_reason || ''),
      followUpCondition: String(l.follow_up_condition || ''),
      nextFollowUpDate: String(l.next_follow_up_date || ''),
      creatorId,
      creatorName,
      creatorRole: String(l.created_by_role || ''),
      assignedTo: assignedId,
      assignedToName,
      caseLoginRefId: String(l.case_login_ref_id || ''),
      receivedDateDubai: String(l.received_date_dubai || todayDubai),
    };
  });

  const ongoingLeadsCount = leadStatusMonitor.filter((l) => l.statusCategory === 'ONGOING').length;
  const cancelledLostLeadsCount = leadStatusMonitor.filter((l) => l.statusCategory === 'CANCELLED_LOST').length;
  const leadVisibilityScope = auth.user.isOwner
    ? 'OWNER_ALL_COMPANY'
    : canViewAllLeadStatuses(auth.user.role)
      ? 'MANAGER_ALL_LEADS'
      : 'CREATOR_ONLY';

  // Live Bank Mail Conversation Analysis & Owner Executive Intelligence across visible Case Logins
  const casesWithMail = caseLogins.filter((c) => (c.bankMailThread?.length ?? 0) > 0 || (c.bankLogins?.length ?? 0) > 0);
  const bankLoginsEmailedCount = caseLogins.reduce((sum, c) => sum + (c.bankLogins?.length ?? 0), 0);
  const pendingAdditionalDocsCount = caseLogins.reduce(
    (sum, c) =>
      sum +
      (c.bankConversationIntel?.openAdditionalDocRequests ??
        (c.bankAdditionalDocRequests ?? []).filter(
          (d) => d.status !== 'SENT_TO_BANK' && !isDocRequestForDeclinedOnlyBank(d, c.bankLogins ?? []),
        ).length),
    0,
  );
  const bankRevertsAwaitingDocsCount = caseLogins.filter(
    (c) =>
      c.bankConversationIntel?.overallHealth === 'DOCS_PENDING' ||
      c.bankConversationIntel?.overallHealth === 'CLARIFICATION_OPEN' ||
      (c.bankConversationIntel?.openAdditionalDocRequests ?? 0) > 0,
  ).length;
  const atRiskCount = caseLogins.filter((c) => c.bankConversationIntel?.overallHealth === 'AT_RISK').length;
  const opsUnreadAlertsCount = caseLogins.filter((c) => Boolean(c.opsHandoff?.unreadByOps)).length;

  const recentBriefings = caseLogins
    .filter((c) => (c.bankMailThread?.length ?? 0) > 0)
    .map((c) => {
      const latestMail = c.bankMailThread![0];
      const intel = c.bankConversationIntel;
      const openDocs = (c.bankAdditionalDocRequests ?? []).filter(
        (d) => d.status !== 'SENT_TO_BANK' && !isDocRequestForDeclinedOnlyBank(d, c.bankLogins ?? []),
      );
      return {
        caseLoginId: c.id,
        refId: c.refId,
        clientName: c.mainApplicant?.fullName || 'Client',
        teamManagerName: c.teamManagerName || c.createdByName,
        operationsManagerName: c.operationsManagerName || 'Elton Frank',
        loanAmountAed: Number(c.propertyDetails?.requestedLoanAed || 0),
        bankName: latestMail.bankName || 'Partner Bank',
        direction: latestMail.direction,
        intent: latestMail.analysis?.intent ?? 'OPS_REPLY_SENT',
        urgency: latestMail.analysis?.urgency ?? 'LOW',
        sentiment: latestMail.analysis?.sentiment ?? 'NEUTRAL',
        overallHealth: intel?.overallHealth ?? 'ON_TRACK',
        whoHoldsAction: intel?.whoHoldsAction ?? latestMail.analysis?.nextActorLabel ?? 'Operations Manager',
        requestedDocuments: Array.isArray(latestMail.analysis?.requestedDocuments) ? latestMail.analysis.requestedDocuments : [],
        openAdditionalDocs: openDocs.map((d) => ({
          id: d.id,
          docName: d.docName,
          status: d.status,
          bankName: d.bankName,
          fileName: d.fileName,
        })),
        ownerBriefingHeadline: latestMail.analysis?.ownerBriefingHeadline || `Bank mail update on ${c.refId}`,
        ownerBriefingSummary: intel?.ownerExecutiveSummary || latestMail.analysis?.ownerBriefingSummary || '',
        totalMailMessages: c.bankMailThread?.length ?? 0,
        sentAt: latestMail.sentAt || c.updatedAt || c.createdAt || '',
        banksAppliedCount: c.bankLogins?.length ?? 0,
        bankLoginsSummary: (c.bankLogins ?? []).map((bl) => ({
          id: bl.id,
          bankName: bl.bankName,
          status: bl.status,
        })),
      };
    })
    .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))
    .slice(0, 12);

  const ownerBankIntelligence = {
    totalBankMailThreads: casesWithMail.length,
    bankLoginsEmailedCount,
    bankRevertsAwaitingDocsCount,
    pendingAdditionalDocsCount,
    atRiskCount,
    opsUnreadAlertsCount,
    recentBriefings,
  };

  let liveEibor3m = EIBOR_SNAPSHOT.latest.threeMonth;
  let liveEiborAsOf = EIBOR_SNAPSHOT.asOfDate;
  try {
    const latestLiveSnap = await getLatestLiveRatesSnapshot({ autoRefreshIfStale: true });
    if (Number.isFinite(Number(latestLiveSnap?.eibor?.threeMonth))) {
      liveEibor3m = Number(latestLiveSnap.eibor.threeMonth);
      if (latestLiveSnap.eibor.asOfDate) liveEiborAsOf = latestLiveSnap.eibor.asOfDate;
    }
  } catch {
    /* keep baseline EIBOR */
  }

  return NextResponse.json(
    {
      user: auth.user,
      todayDubai,
      visibilityScope: auth.user.isOwner ? 'OWNER_ALL_COMPANY' : 'CREATOR_ONLY',
      leadVisibilityScope,
      kpis: {
        loanBookAed,
        expectedDsaAed,
        activeCasesCount: mergedCases.length,
        totalLeadsCount: leads.length,
        ongoingLeadsCount,
        cancelledLostLeadsCount,
        todayEnquiriesCount: todayLeadsList.length,
        todayNewLeadsCount: todayLeadsList.length,
        todayQualifiedEnquiriesCount: todayEnquiriesList.length,
        todayCaseLoginsCount: todayCaseLoginsList.length,
        totalCaseLoginsCount: activeCaseLogins.length,
        activatedPortalsCount: caseLogins.filter((l) => Boolean(l.clientPortal?.activated)).length,
        checkedInCount: checkedInUserIds.size,
        totalStaffCount: staffList.length,
        activeFieldVisitsCount: activeFieldVisits.length,
        pendingApprovalsCount: pendingApprovals.length,
        eibor3m: liveEibor3m,
        eiborAsOfDate: liveEiborAsOf,
      },
      lifecycleSummary: {
        totalLeads: leads.length,
        todayLeads: todayLeadsList.length,
        totalEnquiries: enquiriesList.length,
        todayEnquiries: todayEnquiriesList.length,
        totalClientsLogins: nonDupActiveCaseLogins.length + cases.length,
        todayClientsLogins: todayCaseLoginsList.length,
        caseLoginsLoanVolumeAed: activeCaseLogins.reduce((s, l) => s + Number(l.propertyDetails?.requestedLoanAed || 0), 0),
        activatedPortalsCount: caseLogins.filter((l) => Boolean(l.clientPortal?.activated)).length,
      },
      ownerBankIntelligence,
      leadStatusMonitor,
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
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
  );
}
