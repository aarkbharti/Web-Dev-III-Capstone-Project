import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  clearStoredAuth,
  getStoredTokens,
  getStoredUser,
  setStoredAuth,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(() => Boolean(getStoredTokens().accessToken));

  const syncMe = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await apiRequest('/api/auth/me');
      setUser(res.data.user);
      setStoredAuth({ user: res.data.user });
    } catch {
      clearStoredAuth();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    syncMe();
  }, [syncMe]);

  useEffect(() => {
    const onExpired = () => {
      clearStoredAuth();
      setUser(null);
    };
    window.addEventListener('parkeasy:auth-expired', onExpired);
    return () => window.removeEventListener('parkeasy:auth-expired', onExpired);
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      auth: false,
      body: { email, password },
    });
    setStoredAuth(res.data);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      auth: false,
      body: payload,
    });
    setStoredAuth(res.data);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await apiRequest('/api/auth/logout', {
        method: 'POST',
        auth: false,
        body: { refreshToken },
      });
    } catch {
      // Ignore network errors on logout
    }
    clearStoredAuth();
    setUser(null);
  }, []);

  const updateUserLocal = useCallback((nextUser) => {
    setUser(nextUser);
    setStoredAuth({ user: nextUser });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        updateUserLocal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
