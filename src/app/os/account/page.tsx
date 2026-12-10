'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Copy, Lock, Mail, ShieldCheck } from '@/components/ui/icons';
import { PageHeader } from '@/components/os/UiKit';

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  designation?: string | null;
}

interface ResetRequestRow {
  userId: string;
  name: string;
  email: string;
  requestedAt: string;
  count: number;
}

interface IssuedLink {
  name: string;
  email: string;
  link: string;
  expiresAt: string;
  emailed: boolean;
  subject: string;
  emailBody: string;
}

const inputCls = 'w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-sm';
const labelCls = 'block text-[10.5px] font-bold uppercase text-[var(--bw-muted)] mb-1';

export default function AccountPasswordPage() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [target, setTarget] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [issued, setIssued] = useState<{ name: string; email: string; tempPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [requests, setRequests] = useState<ResetRequestRow[]>([]);
  const [linkIssued, setLinkIssued] = useState<IssuedLink | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const loadStaff = useCallback(async () => {
    const r = await fetch('/api/v1/staff/password-reset', { cache: 'no-store' });
    if (!r.ok) return; // not allowed to reset others: the panel stays hidden
    const j = (await r.json()) as { staff: StaffRow[]; requests?: ResetRequestRow[] };
    setStaff(j.staff);
    setRequests(j.requests ?? []);
  }, []);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (next !== confirm) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/v1/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not change the password.');
      setCurrent('');
      setNext('');
      setConfirm('');
      setNotice('Your password has been changed. Use the new one next time you sign in.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  }

  async function resetStaff() {
    const person = staff?.find((s) => s.id === target);
    if (!person) return;
    if (!window.confirm(`Give ${person.name} a new temporary password? Their current password will stop working.`)) return;
    setResetBusy(true);
    setResetError('');
    setIssued(null);
    setLinkIssued(null);
    setCopied(false);
    try {
      const r = await fetch('/api/v1/staff/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: person.id }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not reset the password.');
      setIssued({ name: j.user.name, email: j.user.email, tempPassword: j.tempPassword });
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : 'Could not reset the password.');
    } finally {
      setResetBusy(false);
    }
  }

  async function emailResetLink(userId: string) {
    const person = staff?.find((s) => s.id === userId) ?? requests.find((r) => r.userId === userId);
    if (!person) return;
    if (!window.confirm(`Email ${person.name} a link to reset their password? Any earlier link for them stops working.`)) return;
    setResetBusy(true);
    setResetError('');
    setIssued(null);
    setLinkIssued(null);
    setLinkCopied(false);
    try {
      const r = await fetch('/api/v1/staff/password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, mode: 'link' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not make the reset link.');
      setLinkIssued({
        name: j.user.name,
        email: j.user.email,
        link: j.link,
        expiresAt: j.expiresAt,
        emailed: Boolean(j.emailed),
        subject: j.subject,
        emailBody: j.emailBody,
      });
      setRequests((rs) => rs.filter((x) => x.userId !== userId));
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : 'Could not make the reset link.');
    } finally {
      setResetBusy(false);
    }
  }

  async function dismissRequest(userId: string) {
    setResetError('');
    const r = await fetch(`/api/v1/staff/password-reset?userId=${encodeURIComponent(userId)}`, { method: 'DELETE' });
    if (r.ok) setRequests((rs) => rs.filter((x) => x.userId !== userId));
    else setResetError('Could not dismiss the request.');
  }

  async function copyLink() {
    if (!linkIssued) return;
    try {
      await navigator.clipboard.writeText(linkIssued.link);
      setLinkCopied(true);
    } catch {
      setLinkCopied(false);
    }
  }

  async function copyTemp() {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.tempPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader
        eyebrow="Your account"
        title="My"
        accent="password"
        subtitle="Change the password you use to sign in to Betterway OS."
      />

      <form onSubmit={changePassword} className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4">
        <h2 className="text-sm font-extrabold flex items-center gap-1.5">
          <Lock size={15} className="text-[var(--bw-emerald)]" /> Change password
        </h2>
        {error && (
          <div role="alert" className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] p-3 text-xs font-semibold text-[var(--bw-primary-ink)] flex items-center gap-2">
            <CheckCircle2 size={14} /> {notice}
          </div>
        )}
        <div className="grid gap-3">
          <div>
            <label htmlFor="pw-current" className={labelCls}>Current password</label>
            <input id="pw-current" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pw-new" className={labelCls}>New password</label>
              <input id="pw-new" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="pw-confirm" className={labelCls}>Confirm new password</label>
              <input id="pw-confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
            </div>
          </div>
          <p className="text-[11px] text-[var(--bw-muted)]">At least 10 characters, with letters and numbers. Don&apos;t reuse your email name.</p>
        </div>
        <button disabled={busy} className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50">
          {busy ? 'Saving…' : 'Change password'}
        </button>
      </form>

      {staff && (
        <div className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4">
          <h2 className="text-sm font-extrabold flex items-center gap-1.5">
            <ShieldCheck size={15} className="text-[var(--bw-emerald)]" /> Reset a staff member&apos;s password
          </h2>
          <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
            Use this when someone forgets their password. <strong>Email reset link</strong> sends them a single-use link (valid 24 hours) to choose a new password themselves. <strong>Temporary password</strong> gives you a password, shown here once, to pass on privately. Only an Owner can reset an Owner&apos;s password.
          </p>
          {requests.length > 0 && (
            <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-3 space-y-2">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <BellRing size={14} /> Waiting for a reset link ({requests.length})
              </div>
              <ul className="space-y-2 m-0 p-0 list-none">
                {requests.map((rq) => (
                  <li key={rq.userId} className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="flex-1 min-w-[200px]">
                      <div className="font-bold">{rq.name}</div>
                      <div className="text-[var(--bw-muted)]">
                        {rq.email} · asked {new Date(rq.requestedAt).toLocaleString()}
                        {rq.count > 1 ? ` · ${rq.count} times` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={resetBusy}
                      onClick={() => void emailResetLink(rq.userId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--bw-primary-hover)] text-white px-3 py-1.5 font-bold cursor-pointer disabled:opacity-45"
                    >
                      <Mail size={12} /> Email reset link
                    </button>
                    <button
                      type="button"
                      onClick={() => void dismissRequest(rq.userId)}
                      className="rounded-lg border border-[var(--bw-line)] px-3 py-1.5 font-bold cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {resetError && (
            <div role="alert" className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">
              {resetError}
            </div>
          )}
          <div className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[220px]">
              <label htmlFor="pw-target" className={labelCls}>Staff member</label>
              <select
                id="pw-target"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-sm text-[var(--bw-ink)]"
              >
                <option value="">Choose…</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.email}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!target || resetBusy}
              onClick={() => void emailResetLink(target)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bw-primary-hover)] text-white px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-45"
            >
              <Mail size={13} /> {resetBusy ? 'Working…' : 'Email reset link'}
            </button>
            <button
              type="button"
              disabled={!target || resetBusy}
              onClick={() => void resetStaff()}
              className="rounded-xl bg-[var(--bw-danger)] text-white px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-45"
            >
              {resetBusy ? 'Working…' : 'Temporary password'}
            </button>
          </div>
          {linkIssued && (
            <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] p-4 text-xs space-y-2">
              <div className="font-semibold text-[var(--bw-primary-ink)]">
                {linkIssued.emailed
                  ? `Reset link emailed to ${linkIssued.name} (${linkIssued.email}).`
                  : `Reset link for ${linkIssued.name} is ready. Automatic email isn't set up, so send it yourself:`}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`mailto:${encodeURIComponent(linkIssued.email)}?subject=${encodeURIComponent(linkIssued.subject)}&body=${encodeURIComponent(linkIssued.emailBody)}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--bw-primary-hover)] text-white px-3 py-1.5 font-bold no-underline"
                >
                  <Mail size={12} /> {linkIssued.emailed ? 'Send again from my mail app' : 'Open in my mail app'}
                </a>
                <button type="button" onClick={() => void copyLink()} className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] px-2.5 py-1.5 font-bold cursor-pointer">
                  <Copy size={12} /> {linkCopied ? 'Link copied' : 'Copy link'}
                </button>
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Works once, until {new Date(linkIssued.expiresAt).toLocaleString()}. Send it only to their work email.
              </div>
            </div>
          )}
          {issued && (
            <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] p-4 text-xs space-y-2">
              <div className="font-semibold text-[var(--bw-primary-ink)]">
                New temporary password for {issued.name} ({issued.email}):
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="font-mono-num text-base font-extrabold bg-[var(--bw-card)] rounded-lg px-3 py-1.5 select-all">{issued.tempPassword}</code>
                <button type="button" onClick={() => void copyTemp()} className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] px-2.5 py-1.5 font-bold cursor-pointer">
                  <Copy size={12} /> {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">This is shown only once. It isn&apos;t stored anywhere you can read it later.</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
