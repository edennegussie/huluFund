import { createContext, useContext, useEffect, useState } from 'react';
import {
  api,
  clearSession,
  getRefreshToken,
  storeSession,
  UNAUTHORIZED_EVENT,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [kyc, setKyc] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem('hulufund_token') && !getRefreshToken()) {
      setLoading(false);
      return;
    }
    api('/api/auth/me', { auth: true })
      .then((data) => {
        setUser(data.user);
        setKyc(data.kyc);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      setUser(null);
      setKyc(null);
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  function acceptAuth(data) {
    storeSession(data);
    setUser(data.user);
    return data.user;
  }

  async function signIn(email, password) {
    const data = await api('/api/auth/signin', {
      method: 'POST',
      body: { email, password },
    });
    return acceptAuth(data);
  }

  async function signUp(payload) {
    const data = await api('/api/auth/signup', { method: 'POST', body: payload });
    return acceptAuth(data);
  }

  async function requestOtp(payload) {
    return api('/api/auth/otp/request', { method: 'POST', body: payload });
  }

  async function verifyOtp(payload) {
    const data = await api('/api/auth/otp/verify', { method: 'POST', body: payload });
    return acceptAuth(data);
  }

  function signOut() {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      api('/api/auth/signout', { method: 'POST', body: { refreshToken } }).catch(() => {});
    }
    clearSession();
    setUser(null);
    setKyc(null);
  }

  async function refreshMe() {
    const data = await api('/api/auth/me', { auth: true });
    setUser(data.user);
    setKyc(data.kyc);
    return data;
  }

  async function updateProfile(payload) {
    const data = await api('/api/auth/me', { method: 'PATCH', body: payload, auth: true });
    setUser(data.user);
    return data.user;
  }

  async function changePassword(currentPassword, newPassword) {
    const data = await api('/api/auth/me/password', {
      method: 'POST',
      auth: true,
      body: { currentPassword: currentPassword || undefined, newPassword },
    });
    acceptAuth(data);
    return data;
  }

  async function deactivateAccount() {
    await api('/api/auth/me/deactivate', { method: 'POST', auth: true });
    signOut();
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        kyc,
        loading,
        signIn,
        signUp,
        requestOtp,
        verifyOtp,
        signOut,
        refreshMe,
        updateProfile,
        changePassword,
        deactivateAccount,
        setKyc,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
