import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AuthUser, getAuthToken, getStoredAuthUser, login as loginRequest, storeAuthToken } from '@/lib/api';
import { refreshLocalBarcodeCatalog } from '@/lib/barcode-catalog';

type AuthContextValue = {
  ready: boolean;
  signedIn: boolean;
  isAdmin: boolean;
  user: AuthUser | null;
  signIn: (username: string, password: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    Promise.all([getAuthToken(), getStoredAuthUser()])
      .then(([token, user]) => {
        setSignedIn(Boolean(token));
        setIsAdmin(Boolean(token && user?.isAdmin));
        setUser(token ? user : null);
        if (token) void refreshLocalBarcodeCatalog();
      })
      .catch(() => {
        setSignedIn(false);
        setIsAdmin(false);
        setUser(null);
      })
      .finally(() => setReady(true));
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const user = await loginRequest(username, password);
    await refreshLocalBarcodeCatalog();
    setSignedIn(true);
    setIsAdmin(user.isAdmin);
    setUser(user);
    return user;
  }, []);

  const signOut = useCallback(async () => {
    await storeAuthToken(null);
    setSignedIn(false);
    setIsAdmin(false);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ ready, signedIn, isAdmin, user, signIn, signOut }), [ready, signedIn, isAdmin, user, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used within AuthProvider');
  return value;
}
