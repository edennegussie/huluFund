import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getRefreshToken, getToken, setToken, UNAUTHORIZED_EVENT } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await api('/api/admin/me');
      setUser(data.user);
      return data.user;
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setToken(null);
        setUser(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    function onUnauthorized() {
      setUser(null);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const signIn = useCallback(async (email, password) => {
    const data = await api('/api/admin/signin', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
    setToken(data);
    setUser(data.user);
    return data.user;
  }, []);

  const signOut = useCallback(() => {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      api('/api/auth/signout', { method: 'POST', body: { refreshToken }, auth: false }).catch(
        () => {}
      );
    }
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      signIn,
      signOut,
      refresh,
      isSuperAdmin: user?.role === 'super_admin' || user?.role === 'admin',
      isManager: user?.role === 'manager',
    }),
    [user, loading, signIn, signOut, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
