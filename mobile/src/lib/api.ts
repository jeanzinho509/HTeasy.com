import axios, { type AxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';

export const TOKEN_STORAGE_KEY = 'hteasy_auth_token';
export const REFRESH_TOKEN_STORAGE_KEY = 'hteasy_refresh_token';

const baseURL =
  process.env.EXPO_PUBLIC_API_URL || 'https://hteasy-api.onrender.com/api';

let cachedToken: string | null = null;
let cachedRefreshToken: string | null = null;

function clearInMemorySession(): void {
  cachedToken = null;
  cachedRefreshToken = null;
}

function logSecureStoreFailure(operation: 'read' | 'write' | 'delete'): void {
  // Mensagem redigida: nunca expor token nem detalhes brutos da excecao nativa
  console.warn(
    `[HTEasy Auth] SecureStore ${operation} failed; session cleared (fail-closed).`
  );
}

export async function getStoredToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    const value = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    cachedToken = value;
    return cachedToken;
  } catch {
    clearInMemorySession();
    logSecureStoreFailure('read');
    return null;
  }
}

export async function getStoredRefreshToken(): Promise<string | null> {
  if (cachedRefreshToken) return cachedRefreshToken;
  try {
    const value = await SecureStore.getItemAsync(REFRESH_TOKEN_STORAGE_KEY);
    cachedRefreshToken = value;
    return cachedRefreshToken;
  } catch {
    clearInMemorySession();
    logSecureStoreFailure('read');
    return null;
  }
}

export async function setStoredSessionTokens(
  accessToken: string | null,
  refreshToken?: string | null
): Promise<void> {
  try {
    if (accessToken) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, accessToken);
      cachedToken = accessToken;
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
      cachedToken = null;
    }

    if (refreshToken !== undefined) {
      if (refreshToken) {
        await SecureStore.setItemAsync(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
        cachedRefreshToken = refreshToken;
      } else {
        await SecureStore.deleteItemAsync(REFRESH_TOKEN_STORAGE_KEY);
        cachedRefreshToken = null;
      }
    }
  } catch {
    // Fail-closed: limpa qualquer sessao em memoria e remove chaves persistidas
    clearInMemorySession();
    logSecureStoreFailure(accessToken || refreshToken ? 'write' : 'delete');
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_STORAGE_KEY).catch(() => {});

    if (accessToken || refreshToken) {
      throw new Error('SECURE_STORAGE_UNAVAILABLE');
    }
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  await setStoredSessionTokens(token, token === null ? null : undefined);
}

export const api = axios.create({
  baseURL,
  timeout: 25000,
});

api.interceptors.request.use(async (config) => {
  const token = await getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

async function refreshMobileSession(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = await getStoredRefreshToken();
      if (!refreshToken) return null;

      try {
        const { data } = await axios.post<{
          token: string;
          refreshToken?: string;
        }>(`${baseURL}/auth/refresh`, { refreshToken }, { timeout: 25000 });

        await setStoredSessionTokens(
          data.token,
          data.refreshToken ?? refreshToken
        );
        return data.token;
      } catch {
        await setStoredSessionTokens(null, null);
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

interface RetryableConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const url = originalRequest?.url || '';
    const skipRefresh = NO_REFRESH_PATHS.some((path) => url.includes(path));

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !skipRefresh
    ) {
      originalRequest._retry = true;
      const newToken = await refreshMobileSession();
      if (newToken) {
        originalRequest.headers = {
          ...originalRequest.headers,
          Authorization: `Bearer ${newToken}`,
        };
        return api(originalRequest);
      }
    }

    return Promise.reject(error);
  }
);