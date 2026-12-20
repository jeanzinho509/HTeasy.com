import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppError } from './appError';

const statelessAuthOptions = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
} as const;

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    throw new AppError(
      'INTERNAL_ERROR',
      'Konfigirasyon Supabase Auth sou sèvè a manke.',
      500
    );
  }

  return { url, anonKey, serviceRoleKey };
}

let cachedAdminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }

  const { url, serviceRoleKey } = getSupabaseConfig();
  cachedAdminClient = createClient(url, serviceRoleKey, statelessAuthOptions);
  return cachedAdminClient;
}

export function createSupabaseAnonClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  return createClient(url, anonKey, statelessAuthOptions);
}

export function extractJwtAal(accessToken: string): 'aal1' | 'aal2' {
  try {
    const parts = accessToken.split('.');
    if (parts.length < 2) return 'aal1';
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as { aal?: string };
    return payload.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

async function supabaseAuthRequest<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const { url, anonKey } = getSupabaseConfig();
  const res = await fetch(`${url}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  const rawText = await res.text();
  const body = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};

  if (!res.ok) {
    const msg =
      typeof body.msg === 'string'
        ? body.msg
        : typeof body.error_description === 'string'
          ? body.error_description
          : 'Erè nan verifikasyon sekirite a.';
    throw new AppError('MFA_ERROR', msg, res.status >= 400 && res.status < 500 ? res.status : 400);
  }

  return body as T;
}

export interface SupabaseTotpEnrollResponse {
  id: string;
  type: 'totp';
  friendly_name?: string;
  totp: {
    qr_code: string;
    secret: string;
    uri: string;
  };
}

export interface SupabaseMfaVerifyResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

function toSafeQrDataUri(rawQr: string): string {
  const trimmed = rawQr.trim();

  if (trimmed.startsWith('data:image/svg+xml;base64,')) {
    return trimmed;
  }

  if (trimmed.startsWith('data:image/svg+xml')) {
    const commaIndex = trimmed.indexOf(',');
    if (commaIndex !== -1) {
      let svgBody = trimmed.slice(commaIndex + 1);
      if (svgBody.includes('%3C') || svgBody.includes('%3c')) {
        try {
          svgBody = decodeURIComponent(svgBody);
        } catch {
          // Mantém o conteúdo original caso não esteja percent-encoded
        }
      }
      return `data:image/svg+xml;base64,${Buffer.from(svgBody, 'utf8').toString('base64')}`;
    }
  }

  if (trimmed.startsWith('<svg')) {
    return `data:image/svg+xml;base64,${Buffer.from(trimmed, 'utf8').toString('base64')}`;
  }

  return trimmed;
}

export const supabaseMfaApi = {
  async enrollTotp(accessToken: string, friendlyName = 'HTEasy Authenticator') {
    const enrolled = await supabaseAuthRequest<SupabaseTotpEnrollResponse>(
      '/factors',
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          factor_type: 'totp',
          friendly_name: friendlyName,
          issuer: 'HTEasy',
        }),
      }
    );

    return {
      ...enrolled,
      totp: {
        ...enrolled.totp,
        qr_code: toSafeQrDataUri(enrolled.totp.qr_code),
      },
    };
  },

  async challengeAndVerify(
    accessToken: string,
    factorId: string,
    code: string
  ) {
    const challenge = await supabaseAuthRequest<{ id: string }>(
      `/factors/${encodeURIComponent(factorId)}/challenge`,
      accessToken,
      { method: 'POST', body: JSON.stringify({}) }
    );

    return supabaseAuthRequest<SupabaseMfaVerifyResponse>(
      `/factors/${encodeURIComponent(factorId)}/verify`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          challenge_id: challenge.id,
          code: code.trim(),
        }),
      }
    );
  },

  async unenrollFactor(accessToken: string, factorId: string) {
    return supabaseAuthRequest<{ id: string }>(
      `/factors/${encodeURIComponent(factorId)}`,
      accessToken,
      { method: 'DELETE' }
    );
  },

  async deleteFactorAsAdmin(supabaseUserId: string, factorId: string) {
    const { url, serviceRoleKey } = getSupabaseConfig();
    const res = await fetch(
      `${url}/auth/v1/admin/users/${encodeURIComponent(supabaseUserId)}/factors/${encodeURIComponent(factorId)}`,
      {
        method: 'DELETE',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );

    if (!res.ok && res.status !== 404) {
      throw new AppError(
        'MFA_ERROR',
        'Nou pa t ka netwaye ansyen demann 2FA a. Eseye ankò.',
        500
      );
    }
  },

  async listFactorsForUser(supabaseUserId: string) {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.auth.admin.mfa.listFactors({
      userId: supabaseUserId,
    });
    if (error) {
      throw new AppError(
        'MFA_ERROR',
        'Nou pa t ka verifye faktè 2FA kont ou a.',
        500
      );
    }
    return data.factors || [];
  },
};

export async function revokeSupabaseSession(accessToken: string): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    await admin.auth.admin.signOut(accessToken, 'global');
  } catch (err) {
    console.error('[supabase] Erro ao revogar sessão:', err);
  }
}

export async function banSupabaseUser(supabaseUserId: string): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    await admin.auth.admin.updateUserById(supabaseUserId, {
      ban_duration: '876000h', // ~100 anos
    });
  } catch (err) {
    console.error('[supabase] Erro ao suspender usuário:', err);
  }
}