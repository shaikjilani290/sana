import axios, { AxiosError, AxiosRequestConfig } from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
console.log('ENV API URL:', import.meta.env.VITE_API_BASE_URL);
console.log('Actual API Base URL:', baseURL);

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

const ACCESS_KEY = 'sana-eic.accessToken';
const REFRESH_KEY = 'sana-eic.refreshToken';

export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string): void {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

api.interceptors.request.use((config) => {
  const token = tokenStore.access;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) return null;
  try {
    const response = await axios.post(`${baseURL}/auth/refresh`, { refreshToken });
    const { accessToken, refreshToken: newRefresh } = response.data as {
      accessToken: string;
      refreshToken: string;
    };
    tokenStore.set(accessToken, newRefresh);
    return accessToken;
  } catch {
    tokenStore.clear();
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as AxiosRequestConfig & { _retry?: boolean };
    const status = error.response?.status;
    const isAuthCall = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh');

    if (status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      refreshPromise = refreshPromise ?? refreshAccessToken();
      const token = await refreshPromise;
      refreshPromise = null;
      if (token) {
        original.headers = { ...(original.headers ?? {}), Authorization: `Bearer ${token}` };
        return api.request(original);
      }
      tokenStore.clear();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);

export interface ApiErrorShape {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
}

export function getApiError(error: unknown): ApiErrorShape {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ApiErrorShape> | undefined;
    if (data && typeof data.message === 'string') {
      return {
        statusCode: data.statusCode ?? error.response?.status ?? 500,
        error: data.error ?? 'ERROR',
        message: data.message,
        details: data.details,
      };
    }
    if (error.code === 'ERR_NETWORK') {
      return { statusCode: 0, error: 'NETWORK_ERROR', message: 'Cannot reach the API server' };
    }
    return {
      statusCode: error.response?.status ?? 500,
      error: 'ERROR',
      message: error.message,
    };
  }
  if (error instanceof Error) {
    return { statusCode: 500, error: 'ERROR', message: error.message };
  }
  return { statusCode: 500, error: 'ERROR', message: 'Unexpected error' };
}

export function errorMessage(error: unknown): string {
  const parsed = getApiError(error);
  if (Array.isArray(parsed.details) && parsed.details.length > 0) {
    return `${parsed.message}: ${parsed.details.join(', ')}`;
  }
  return parsed.message;
}
