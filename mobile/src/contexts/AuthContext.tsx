import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  getStoredToken,
  setStoredSessionTokens,
} from '../lib/api';
import type { User } from '../types';

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginResult {
  user: User;
  aal: 'aal1' | 'aal2';
  mfaRequired: boolean;
  mfaFactorId: string | null;
  mfaSetupRequired: boolean;
}

export interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
  wantsToSell?: boolean;
}

export interface RegisterResult {
  user: User;
  requiresEmailVerification?: boolean;
  sellerOnboardingRequired?: boolean;
  devVerificationCode?: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  aal: 'aal1' | 'aal2';
  mfaRequired: boolean;
  mfaSetupRequired: boolean;
  login: (input: LoginInput) => Promise<LoginResult>;
  register: (input: RegisterInput) => Promise<RegisterResult>;
  verifyMfa: (factorId: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
  updateUser: (nextUser: User) => void;
  refreshUser: () => Promise<User | null>;
  setAuthSession: (nextUser: User, token?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [aal, setAal] = useState<'aal1' | 'aal2'>('aal1');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaSetupRequired, setMfaSetupRequired] = useState(false);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const token = await getStoredToken();
    if (!token) {
      setUser(null);
      return null;
    }

    try {
      const { data } = await api.get<{
        user: User;
        aal?: 'aal1' | 'aal2';
        mfaRequired?: boolean;
        mfaSetupRequired?: boolean;
      }>('/auth/me');
      setUser(data.user);
      setAal(data.aal || 'aal1');
      setMfaRequired(Boolean(data.mfaRequired));
      setMfaSetupRequired(Boolean(data.mfaSetupRequired));
      return data.user;
    } catch {
      await setStoredSessionTokens(null, null);
      setUser(null);
      setAal('aal1');
      setMfaRequired(false);
      setMfaSetupRequired(false);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    refreshUser().finally(() => {
      if (active) setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshUser]);

  async function login(input: LoginInput): Promise<LoginResult> {
    const { data } = await api.post<
      LoginResult & { token: string; refreshToken?: string }
    >('/auth/login', input);

    await setStoredSessionTokens(data.token, data.refreshToken ?? null);
    setUser(data.user);
    setAal(data.aal || 'aal1');
    setMfaRequired(Boolean(data.mfaRequired));
    setMfaSetupRequired(Boolean(data.mfaSetupRequired));

    return {
      user: data.user,
      aal: data.aal || 'aal1',
      mfaRequired: Boolean(data.mfaRequired),
      mfaFactorId: data.mfaFactorId ?? null,
      mfaSetupRequired: Boolean(data.mfaSetupRequired),
    };
  }

  async function register(input: RegisterInput): Promise<RegisterResult> {
    const { data } = await api.post<
      RegisterResult & { token: string; refreshToken?: string }
    >('/auth/register', input);

    await setStoredSessionTokens(data.token, data.refreshToken ?? null);
    setUser(data.user);
    setAal('aal1');
    setMfaRequired(false);
    setMfaSetupRequired(false);

    return data;
  }

  async function verifyMfa(factorId: string, code: string): Promise<User> {
    const { data } = await api.post<{
      user: User;
      token: string;
      refreshToken?: string;
      aal?: 'aal1' | 'aal2';
    }>('/auth/mfa/verify', { factorId, code });

    await setStoredSessionTokens(data.token, data.refreshToken ?? null);
    setUser(data.user);
    setAal(data.aal || 'aal2');
    setMfaRequired(false);
    setMfaSetupRequired(false);
    return data.user;
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignora erro caso token já tenha expirado
    } finally {
      await setStoredSessionTokens(null, null);
      setUser(null);
      setAal('aal1');
      setMfaRequired(false);
      setMfaSetupRequired(false);
    }
  }

  function updateUser(nextUser: User) {
    setUser(nextUser);
  }

  async function setAuthSession(nextUser: User, token?: string) {
    if (token) {
      await setStoredSessionTokens(token);
    }
    setUser(nextUser);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        aal,
        mfaRequired,
        mfaSetupRequired,
        login,
        register,
        verifyMfa,
        logout,
        updateUser,
        refreshUser,
        setAuthSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}