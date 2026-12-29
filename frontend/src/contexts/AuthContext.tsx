import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, setCsrfToken } from '../lib/api';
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
  acceptTerms: boolean;
  isAdultConfirmed: boolean;
  captchaToken?: string;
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
  mfaFactorId: string | null; // <-- novo
  mfaSetupRequired: boolean;
  login: (input: LoginInput) => Promise<LoginResult>;
  register: (input: RegisterInput) => Promise<RegisterResult>;
  verifyMfa: (factorId: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
  updateUser: (nextUser: User) => void;
  refreshUser: () => Promise<User | null>;
  setAuthSession: (nextUser: User, _token?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [aal, setAal] = useState<'aal1' | 'aal2'>('aal1');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null); // <-- novo
  const [mfaSetupRequired, setMfaSetupRequired] = useState(false);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const { data } = await api.get<{
        user: User;
        csrfToken?: string;
        aal?: 'aal1' | 'aal2';
        mfaRequired?: boolean;
        mfaFactorId?: string | null; // <-- novo
        mfaSetupRequired?: boolean;
      }>('/auth/me');

      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      setUser(data.user);
      setAal(data.aal || 'aal1');
      setMfaRequired(Boolean(data.mfaRequired));
      setMfaFactorId(data.mfaFactorId ?? null); // <-- novo
      setMfaSetupRequired(Boolean(data.mfaSetupRequired));
      return data.user;
    } catch {
      setUser(null);
      setAal('aal1');
      setMfaRequired(false);
      setMfaFactorId(null); // <-- novo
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

  const setAuthSession = useCallback((nextUser: User) => {
    setUser(nextUser);
    const isPrivileged =
      nextUser.role === 'SELLER' || nextUser.role === 'ADMIN';
    setMfaSetupRequired(isPrivileged && !nextUser.twoFactorEnabled);
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<LoginResult> => {
    const { data } = await api.post<LoginResult & { csrfToken?: string }>(
      '/auth/login',
      input
    );

    if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }

    setUser(data.user);
    setAal(data.aal || 'aal1');
    setMfaRequired(Boolean(data.mfaRequired));
    setMfaFactorId(data.mfaFactorId ?? null); // <-- novo
    setMfaSetupRequired(Boolean(data.mfaSetupRequired));

    return {
      user: data.user,
      aal: data.aal || 'aal1',
      mfaRequired: Boolean(data.mfaRequired),
      mfaFactorId: data.mfaFactorId ?? null,
      mfaSetupRequired: Boolean(data.mfaSetupRequired),
    };
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<RegisterResult> => {
      const { data } = await api.post<
        RegisterResult & { csrfToken?: string }
      >('/auth/register', input);

      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }

      setUser(data.user);
      setAal('aal1');
      setMfaRequired(false);
      setMfaFactorId(null); // <-- novo
      setMfaSetupRequired(false);

      return data;
    },
    []
  );

  const verifyMfa = useCallback(
    async (factorId: string, code: string): Promise<User> => {
      const { data } = await api.post<{
        user: User;
        aal?: 'aal1' | 'aal2';
        csrfToken?: string;
      }>('/auth/mfa/verify', { factorId, code });

      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }

      setUser(data.user);
      setAal(data.aal || 'aal2');
      setMfaRequired(false);
      setMfaFactorId(null); // <-- novo
      setMfaSetupRequired(false);
      return data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Mesmo se a sessão já expirou, limpa o estado local
    } finally {
      setCsrfToken(null);
      setUser(null);
      setAal('aal1');
      setMfaRequired(false);
      setMfaFactorId(null); // <-- novo
      setMfaSetupRequired(false);
    }
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
    const isPrivileged =
      nextUser.role === 'SELLER' || nextUser.role === 'ADMIN';
    setMfaSetupRequired(isPrivileged && !nextUser.twoFactorEnabled);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        aal,
        mfaRequired,
        mfaFactorId, // <-- novo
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

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}