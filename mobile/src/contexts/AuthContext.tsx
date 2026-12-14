import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import type { User } from '../types';
import {
  clearDevicePushToken,
  registerDevicePushToken,
} from '../lib/pushNotifications';

interface LoginInput {
  email: string;
  password: string;
}

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: 'BUYER' | 'SELLER';
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (nextUser: User) => void;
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
        api
      .get<{ user: User }>('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        registerDevicePushToken();
      })
        if (active) setUser(res.data.user);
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

  async function login(input: LoginInput) {
    const { data } = await api.post<{ user: User; token: string }>(
      '/auth/login',
      input
    );
    await setStoredToken(data.token);
    setUser(data.user);
    registerDevicePushToken();
  }

  async function register(input: RegisterInput) {
    const { data } = await api.post<{ user: User; token: string }>(
      '/auth/register',
      input
    );
    await setStoredToken(data.token);
    setUser(data.user);
    registerDevicePushToken();
  }

  async function logout() {
    const logout = useCallback(async () => {
    await clearDevicePushToken();
    await setStoredToken(null);
    setUser(null);
  }, []);
    await setStoredToken(null);
    setUser(null);
  }

  function updateUser(nextUser: User) {
    setUser(nextUser);
  }

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, register, logout, updateUser }}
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