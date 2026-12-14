import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, TOKEN_STORAGE_KEY } from '../lib/api';
import type { User } from '../types';

interface LoginInput {
  email: string;
  password: string;
}

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role?: 'BUYER' | 'SELLER';
}

interface RegisterResult {
  user: User;
  token: string;
  requiresEmailVerification?: boolean;
  devVerificationCode?: string;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<RegisterResult>;
  logout: () => void;
  updateUser: (nextUser: User) => void;
  setAuthSession: (nextUser: User, token: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      setIsLoading(false);
      return;
    }

    api
      .get<{ user: User }>('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setUser(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const setAuthSession = useCallback((nextUser: User, token: string) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (input: LoginInput): Promise<User> => {
      const { data } = await api.post<{ user: User; token: string }>(
        '/auth/login',
        input
      );
      setAuthSession(data.user, data.token);
      return data.user;
    },
    [setAuthSession]
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<RegisterResult> => {
      const { data } = await api.post<RegisterResult>(
        '/auth/register',
        input
      );
      setAuthSession(data.user, data.token);
      return data;
    },
    [setAuthSession]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        updateUser,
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