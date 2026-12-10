'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AuthAlert, AuthCard, authButtonCls, authInputCls, authLabelCls } from '@/components/auth/AuthCard';

type State = { kind: 'checking' } | { kind: 'dead'; message: string } | { kind: 'ready'; email: string } | { kind: 'done' };

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [state, setState] = useState<State>({ kind: 'checking' });
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Survives React StrictMode's effect re-run, which would otherwise see the already-stripped URL.
  const tokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (tokenRef.current === null) {
      tokenRef.current = new URLSearchParams(window.location.search).get('token') || '';
    }
    const t = tokenRef.current;
    setToken(t);
    // Keep the secret out of the address bar, history and any later page's Referer.
    window.history.replaceState(null, '', '/reset-password');
    if (!t) {
      setState({ kind: 'dead', message: 'This page needs the reset link from your email. Open the link exactly as you received it.' });
      return;
    }
    fetch(`/api/v1/auth/reset-password?token=${encodeURIComponent(t)}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.valid) setState({ kind: 'ready', email: j.email });
        else setState({ kind: 'dead', message: j.error || 'This reset link does not work.' });
      })
      .catch(() => setState({ kind: 'dead', message: 'Could not check the link. Check your connection and reload.' }));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (next !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: next }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 410) {
        setState({ kind: 'dead', message: j.error });
        return;
      }
      if (!r.ok) throw new Error(j.error || 'Could not reset the password.');
      setState({ kind: 'done' });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="Staff sign in" title="Choose a new password">
      {state.kind === 'checking' && <p className="m-0 text-[13px] text-[#516075]">Checking your link…</p>}
      {state.kind === 'dead' && (
        <div className="space-y-4">
          <AuthAlert kind="error">{state.message}</AuthAlert>
          <Link href="/forgot-password" className="block text-[13px] font-semibold text-[#0e6954] hover:underline no-underline">
            Ask for a new link
          </Link>
        </div>
      )}
      {state.kind === 'done' && (
        <div className="space-y-4">
          <AuthAlert kind="ok">Your password has been changed. Sign in with the new one.</AuthAlert>
          <Link href="/login" className={`${authButtonCls} no-underline`}>Go to sign in</Link>
        </div>
      )}
      {state.kind === 'ready' && (
        <form onSubmit={submit} className="space-y-4">
          <p className="m-0 text-[13px] text-[#516075]">
            For <span className="font-semibold text-[#07382f]">{state.email}</span>
          </p>
          <input type="email" autoComplete="username" value={state.email} readOnly hidden />
          <div>
            <label htmlFor="rp-new" className={authLabelCls}>New password</label>
            <input id="rp-new" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} className={authInputCls} />
          </div>
          <div>
            <label htmlFor="rp-confirm" className={authLabelCls}>Confirm new password</label>
            <input id="rp-confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={authInputCls} />
          </div>
          <p className="m-0 text-[11.5px] text-[#516075]">At least 10 characters, with letters and numbers. Don&apos;t use your email name.</p>
          {error && <AuthAlert kind="error">{error}</AuthAlert>}
          <button type="submit" disabled={busy} className={authButtonCls}>
            {busy ? 'Saving…' : 'Set new password'}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
