import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import {
  clearDevicePushToken,
  registerDevicePushToken,
} from '../lib/pushNotifications';
import type { User } from '../types';

interface LoginInput {
  email: string;
  password: string;
}

interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role: 'BUYER' | 'SELLER';
}

export interface RegisterResult {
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
  logout: () => Promise<void>;
  updateUser: (nextUser: User) => void;
  setAuthSession: (nextUser: User, token: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const token = await getStoredToken();
      if (!token) {
        if (active) setIsLoading(false);
        return;
      }

      try {
        const res = await api.get<{ user: User }>('/auth/me');
        if (active) {
          setUser(res.data.user);
          registerDevicePushToken();
        }
      } catch {
        await setStoredToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const setAuthSession = useCallback(async (nextUser: User, token: string) => {
    await setStoredToken(token);
    setUser(nextUser);
    registerDevicePushToken();
  }, []);

  const login = useCallback(
    async (input: LoginInput): Promise<User> => {
      const { data } = await api.post<{ user: User; token: string }>(
        '/auth/login',
        input
      );
      await setAuthSession(data.user, data.token);
      return data.user;
    },
    [setAuthSession]
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<RegisterResult> => {
      const { data } = await api.post<RegisterResult>('/auth/register', input);
      await setAuthSession(data.user, data.token);
      return data;
    },
    [setAuthSession]
  );

  const logout = useCallback(async () => {
    await clearDevicePushToken();
    await setStoredToken(null);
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