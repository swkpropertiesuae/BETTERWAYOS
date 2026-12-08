import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';

let mockUser: SessionUser | null = null;

vi.mock('@/lib/auth/session', () => ({
  requireSession: vi.fn(async () => {
    if (!mockUser) {
      const { NextResponse } = await import('next/server');
      return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
    }
    return { user: mockUser };
  }),
}));

vi.mock('@/lib/auth/approvals', () => ({
  logAudit: vi.fn(async () => {}),
}));

const memSettings = new Map<string, unknown>();

vi.mock('@/lib/office/store', () => ({
  readSetting: vi.fn(async <T,>(key: string, fallback: T): Promise<T> => {
    return memSettings.has(key) ? (memSettings.get(key) as T) : fallback;
  }),
  writeSetting: vi.fn(async (key: string, value: unknown) => {
    memSettings.set(key, value);
  }),
  withSharedLock: vi.fn(async <T,>(_key: string, fn: () => Promise<T>): Promise<T> => fn()),
}));

function userByEmail(email: string): SessionUser {
  const s = OFFICIAL_ROSTER.find((u) => u.email === email)!;
  return toSessionUser({
    id: s.id,
    emp_code: s.empCode,
    slug: s.slug,
    name: s.name,
    name_ar: s.nameAr,
    email: s.email,
    phone: s.phone,
    role: s.role,
    tier: s.tier,
    designation: s.designation,
    department: s.department,
    avatar_url: s.avatarUrl,
    portrait_url: s.portraitUrl,
    initials: s.initials,
  });
}

describe('Owner & Office Admin UI Customisation, Page Edit UI & Sticky Board API Contracts', () => {
  beforeEach(() => {
    memSettings.clear();
    mockUser = null;
  });

  it('allows OWNER & OFFICE_ADMIN on PUT /api/v1/office/ui-config and strictly returns 403 for ADVISOR', async () => {
    const { GET, PUT } = await import('@/app/api/v1/office/ui-config/route');

    // 1. Advisor blocked with 403
    mockUser = userByEmail('reshma@betterwaymortgages.com');
    const advRes = await PUT(
      new Request('http://localhost:3000/api/v1/office/ui-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { presetId: '21st-bento-ivory', bgColor: '#f7f7f5' } }),
      }),
    );
    expect(advRes.status).toBe(403);

    // 2. Office Admin allowed with 200
    mockUser = userByEmail('admin@betterwaymortgages.com');
    const adminRes = await PUT(
      new Request('http://localhost:3000/api/v1/office/ui-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            presetId: '21st-bento-ivory',
            bgColor: '#f7f7f5',
            cardStyle: '21st-bento-elevated',
            buttonStyle: '21st-shimmer-beam',
            stickyTheme: '21st-frosted-pastel',
          },
        }),
      }),
    );
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as { ok: boolean; config: Record<string, unknown> };
    expect(adminBody.ok).toBe(true);
    expect(adminBody.config.cardStyle).toBe('21st-bento-elevated');

    // 3. Owner allowed and GET returns persisted config
    mockUser = userByEmail('warda@betterwaymortgages.com');
    const getRes = await GET();
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { config: Record<string, unknown> };
    expect(getBody.config.presetId).toBe('21st-bento-ivory');
    expect(getBody.config.stickyTheme).toBe('21st-frosted-pastel');
  });

  it('persists inside-sticky department overrides & pinned stickies for OWNER & OFFICE_ADMIN and blocks ADVISOR (403)', async () => {
    const { GET, POST } = await import('@/app/api/v1/office/sticky-board/route');

    // Advisor blocked on update_dept
    mockUser = userByEmail('reshma@betterwaymortgages.com');
    const advRes = await POST(
      new Request('http://localhost:3000/api/v1/office/sticky-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_dept',
          deptKey: 'sales',
          override: { label: 'Hacked' },
        }),
      }),
    );
    expect(advRes.status).toBe(403);

    // Owner updates Sales department sticky heading, KPI labels, colors, font, tags & checklist inside sticky
    mockUser = userByEmail('warda@betterwaymortgages.com');
    const ownerRes = await POST(
      new Request('http://localhost:3000/api/v1/office/sticky-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_dept',
          deptKey: 'sales',
          override: {
            label: 'Sales Desk · VIP',
            subtitle: 'Focus on ENBD & DIB pre-approvals',
            color: 'green',
            fontStyle: 'serif',
            kpiLabels: ['Today', 'Closed', 'Pipeline'],
            tags: ['VIP', 'DIFC'],
            checklist: [{ id: 'chk_1', text: 'Call ENBD RM at 2 PM', done: false }],
          },
        }),
      }),
    );
    expect(ownerRes.status).toBe(200);
    const ownerBody = (await ownerRes.json()) as {
      ok: boolean;
      state: { deptOverrides?: Record<string, { label?: string; checklist?: Array<{ text: string }> }> };
    };
    expect(ownerBody.ok).toBe(true);
    expect(ownerBody.state.deptOverrides?.sales?.label).toBe('Sales Desk · VIP');
    expect(ownerBody.state.deptOverrides?.sales?.checklist?.[0]?.text).toBe('Call ENBD RM at 2 PM');

    // Office Admin can also read & reset department sticky
    mockUser = userByEmail('admin@betterwaymortgages.com');
    const getRes = await GET();
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { state: { deptOverrides?: Record<string, { label?: string }> } };
    expect(getBody.state.deptOverrides?.sales?.label).toBe('Sales Desk · VIP');

    const resetRes = await POST(
      new Request('http://localhost:3000/api/v1/office/sticky-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_dept', deptKey: 'sales' }),
      }),
    );
    expect(resetRes.status).toBe(200);
    const resetBody = (await resetRes.json()) as { state: { deptOverrides?: Record<string, unknown> } };
    expect(resetBody.state.deptOverrides?.sales).toBeUndefined();
  });

  it('persists Edit UI elementStyles, sectionStyles, and freeStickies for OWNER & OFFICE_ADMIN while keeping /os/executive OWNER-only', async () => {
    const { PUT } = await import('@/app/api/v1/office/page-layouts/route');

    // Advisor blocked (403)
    mockUser = userByEmail('reshma@betterwaymortgages.com');
    const advRes = await PUT(
      new Request('http://localhost:3000/api/v1/office/page-layouts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: '/os', layout: { hidden: [], added: [] } }),
      }),
    );
    expect(advRes.status).toBe(403);

    // Office Admin allowed on /os, blocked on /os/executive (OWNER-only)
    mockUser = userByEmail('admin@betterwaymortgages.com');
    const adminOsRes = await PUT(
      new Request('http://localhost:3000/api/v1/office/page-layouts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page: '/os',
          layout: {
            hidden: [],
            added: [],
            elementStyles: {
              'h2::0': { text: 'Daily Executive Desk', color: '#0e6954', fontWeight: '700' },
            },
            sectionStyles: {
              'Daily tasks': { bgColor: '#ffffff', accentStyle: '21st-beam', radiusPx: 20 },
            },
            freeStickies: [
              {
                id: 'fstk_1',
                title: 'VIP Follow-Up Note',
                body: 'Check DLD valuation fee status',
                color: 'yellow',
                fontStyle: 'handwritten',
                tags: ['Urgent'],
                checklist: [{ id: 'c1', text: 'Confirm EIBOR rate', done: false }],
                xPct: 20,
                yPx: 40,
              },
            ],
          },
        }),
      }),
    );
    expect(adminOsRes.status).toBe(200);
    const adminOsBody = (await adminOsRes.json()) as {
      ok: boolean;
      layout: {
        elementStyles?: Record<string, { text?: string }>;
        freeStickies?: Array<{ title: string; checklist?: Array<{ text: string }> }>;
      };
    };
    expect(adminOsBody.ok).toBe(true);
    expect(adminOsBody.layout.elementStyles?.['h2::0']?.text).toBe('Daily Executive Desk');
    expect(adminOsBody.layout.freeStickies?.[0]?.checklist?.[0]?.text).toBe('Confirm EIBOR rate');

    const adminExecRes = await PUT(
      new Request('http://localhost:3000/api/v1/office/page-layouts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: '/os/executive', layout: { hidden: [], added: [] } }),
      }),
    );
    expect(adminExecRes.status).toBe(403);
  });
});
