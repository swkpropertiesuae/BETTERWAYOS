import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api, ApiError, hydratePreferredServerUrl, setAuthToken, setUnauthorizedHandler } from './api';
import { secure } from './secure';
import { startLive, stopLive } from './live';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  designation?: string;
  initials?: string;
}

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);
const K_TOKEN = 'inside.token';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);

  const clear = useCallback(async () => {
    setAuthToken(null);
    stopLive();
    await secure.del(K_TOKEN);
    setUser(null);
    setStatus('signedOut');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clear());
    (async () => {
      await hydratePreferredServerUrl();
      const token = await secure.get(K_TOKEN).catch(() => null);
      if (!token) return setStatus('signedOut');
      setAuthToken(token);
      try {
        const me = await api<{ authenticated?: boolean; user?: SessionUser }>('/auth/me');
        if (me.authenticated && me.user) {
          setUser(me.user);
          setStatus('signedIn');
          void startLive();
          return;
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) {
          // Offline: keep the token and let screens retry.
          setStatus('signedIn');
          return;
        }
      }
      await clear();
    })();
    return () => setUnauthorizedHandler(null);
  }, [clear]);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api<{ user: SessionUser; token?: string }>('/auth/login', {
      body: { email: email.trim().toLowerCase(), password },
      skipUnauthorizedHandler: true,
    });
    if (!res.token) throw new ApiError('Server does not support the mobile apps yet. Update Betterway OS.', 500);
    setAuthToken(res.token);
    await secure.set(K_TOKEN, res.token);
    setUser(res.user);
    setStatus('signedIn');
    void startLive();
  }, []);

  const value = useMemo<AuthState>(() => ({ status, user, signIn, signOut: clear }), [status, user, signIn, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
