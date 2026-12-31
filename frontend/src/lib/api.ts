import axios, { type AxiosRequestConfig } from 'axios';

// Mantida apenas para limpar tokens legados que possam existir em navegadores antigos
export const LEGACY_TOKEN_STORAGE_KEY = 'hteasy_auth_token';

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3333/api';

let csrfTokenMemory: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfTokenMemory = token;
}

export function getCsrfToken(): string | null {
  return csrfTokenMemory;
}

// Limpa qualquer token antigo deixado no localStorage por versões anteriores
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  } catch {
    // Ignora caso localStorage esteja indisponível
  }
}

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 60000,
});

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

let csrfFetchPromise: Promise<string | null> | null = null;

async function ensureCsrfToken(): Promise<string | null> {
  if (csrfTokenMemory) return csrfTokenMemory;
  if (!csrfFetchPromise) {
    csrfFetchPromise = axios
      .get<{ csrfToken?: string }>(`${baseURL}/auth/csrf`, {
        withCredentials: true,
        timeout: 15000,
      })
      .then(({ data }) => {
        if (typeof data?.csrfToken === 'string' && data.csrfToken.length > 0) {
          setCsrfToken(data.csrfToken);
          return data.csrfToken;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        csrfFetchPromise = null;
      });
  }
  return csrfFetchPromise;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const token = csrfTokenMemory || (await ensureCsrfToken());
    if (token) {
      config.headers['X-CSRF-Token'] = token;
    }
  }
  return config;
});

let refreshPromise: Promise<boolean> | null = null;

const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<{ csrfToken?: string }>(
        `${baseURL}/auth/refresh`,
        {},
        { withCredentials: true, timeout: 30000 }
      )
      .then(({ data }) => {
        if (data?.csrfToken) {
          setCsrfToken(data.csrfToken);
        }
        return true;
      })
      .catch(() => {
        setCsrfToken(null);
        return false;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

interface RetryableConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

api.interceptors.response.use(
  (response) => {
    const incomingCsrf = (response.data as { csrfToken?: unknown } | undefined)
      ?.csrfToken;
    if (typeof incomingCsrf === 'string' && incomingCsrf.length > 0) {
      setCsrfToken(incomingCsrf);
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config as RetryableConfig | undefined;
    const status = error.response?.status;
    const url = originalRequest?.url || '';

    const shouldSkipRefresh = NO_REFRESH_PATHS.some((path) =>
      url.includes(path)
    );

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !shouldSkipRefresh
    ) {
      originalRequest._retry = true;
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        if (csrfTokenMemory) {
          originalRequest.headers = {
            ...originalRequest.headers,
            'X-CSRF-Token': csrfTokenMemory,
          };
        }
        return api(originalRequest);
      }
    }

    return Promise.reject(error);
  }
);