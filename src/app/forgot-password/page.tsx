'use client';

import React, { useEffect, useState } from 'react';
import { AuthAlert, AuthCard, authButtonCls, authInputCls, authLabelCls } from '@/components/auth/AuthCard';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('email');
    if (q) setEmail(q.slice(0, 160));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await fetch('/api/v1/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not send the request.');
      setDone(j.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard eyebrow="Staff sign in" title="Forgot your password?">
      {done ? (
        <AuthAlert kind="ok">{done}</AuthAlert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="m-0 mb-1 text-[13px] text-[#516075] leading-relaxed">
            Enter your work email. An admin will be told, and they&apos;ll email you a link to choose a new password.
          </p>
          <div>
            <label htmlFor="fp-email" className={authLabelCls}>Work email</label>
            <input
              id="fp-email"
              type="email"
              autoComplete="email"
              required
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@betterwaymortgages.com"
              className={authInputCls}
            />
          </div>
          {error && <AuthAlert kind="error">{error}</AuthAlert>}
          <button type="submit" disabled={busy} className={authButtonCls}>
            {busy ? 'Sending…' : 'Ask for a reset link'}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
