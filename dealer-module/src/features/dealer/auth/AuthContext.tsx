import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';
import { readJson, removeKey, writeJson } from '../api/storage';
import type { Dealer, RegisterInput } from '../types';

const SESSION_KEY = 'bulkbuy.dealer.session';

interface AuthValue {
  dealer: Dealer | null;
  /** False until the saved session (if any) has been checked. */
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [dealer, setDealer] = useState<Dealer | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const savedId = readJson<string>(SESSION_KEY);
    if (!savedId) {
      setReady(true);
      return;
    }
    api.getDealer(savedId).then(
      (d) => {
        if (active) {
          setDealer(d);
          setReady(true);
        }
      },
      () => {
        removeKey(SESSION_KEY);
        if (active) setReady(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const start = useCallback((d: Dealer) => {
    writeJson(SESSION_KEY, d.id);
    setDealer(d);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      dealer,
      ready,
      signIn: async (email, password) => start(await api.login(email, password)),
      register: async (input) => start(await api.register(input)),
      signOut: () => {
        removeKey(SESSION_KEY);
        setDealer(null);
      },
    }),
    [dealer, ready, start],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For screens behind <ProtectedRoute>, where a dealer is always present. */
export function useDealer(): Dealer {
  const { dealer } = useAuth();
  if (!dealer) throw new Error('useDealer must be used on a protected route');
  return dealer;
}
