import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

export const TOKEN_STORAGE_KEY = 'hteasy_auth_token';

const baseURL =
  process.env.EXPO_PUBLIC_API_URL || 'https://hteasy-api.onrender.com/api';

let cachedToken: string | null = null;

export async function getStoredToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    cachedToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    return cachedToken;
  } catch {
    return null;
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  cachedToken = token;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Fallback em ambientes sem SecureStore
  }
}

export const api = axios.create({
  baseURL,
  timeout: 25000, // Tempo extra para acordar o plano Free da Render
});

api.interceptors.request.use(async (config) => {
  const token = await getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});