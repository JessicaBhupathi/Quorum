import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../api';
import type { Dealer, RegisterInput } from '../types';

const DRAFT_PREFIX = 'bulkbuy.dealer.purchase-draft.';

/** Sale details typed into a purchase form must not outlive the dealer's session on a shared device. */
function clearPurchaseDrafts(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFT_PREFIX)) sessionStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing was saved */
  }
}

interface AuthValue {
  dealer: Dealer | null;
  /** False until the saved session (if any) has been checked with the server. */
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput, document?: File) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [dealer, setDealer] = useState<Dealer | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingRegistration, setPendingRegistration] = useState<Dealer | null>(null);

  // Restore the session from the server (httpOnly cookie) or the mock's saved session.
  useEffect(() => {
    let active = true;
    api.getSession().then(
      (d) => {
        if (active) {
          setDealer(d);
          setReady(true);
        }
      },
      () => {
        if (active) setReady(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  // A protected request that comes back 401 (expired session) signs the dealer out of the UI.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setDealer(null);
      clearPurchaseDrafts();
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const signOut = useCallback(async () => {
    setDealer(null);
    clearPurchaseDrafts();
    try {
      await api.logout();
    } catch {
      /* the local state is already cleared; a failed network call must not trap the user */
    }
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      dealer,
      ready,
      signIn: async (email, password) => setDealer(await api.login(email, password)),
      register: async (input, document) => {
        const created = pendingRegistration ?? await api.register(input);
        setPendingRegistration(created);
        if (document) await api.uploadDocument(document);
        setDealer(created);
        setPendingRegistration(null);
      },
      signOut,
    }),
    [dealer, ready, pendingRegistration, signOut],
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
