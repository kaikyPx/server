import { apiClient, ApiError } from '@/lib/api';
import type { AuthMeResponse, AuthUser } from '@/types/auth';

export interface LoginPayload {
  login: string;
  password: string;
  activationPassword?: string;
  legalAccepted?: boolean;
  termsVersion?: string;
  privacyVersion?: string;
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  referralCode?: string;
  legalAccepted: boolean;
  termsVersion: string;
  privacyVersion: string;
}

export interface AuthSuccessResponse {
  user: AuthUser;
  starterChoicePending?: boolean;
}

export async function fetchSession(): Promise<AuthUser | null> {
  try {
    const data = await apiClient.get<AuthMeResponse>('/api/auth/me', {
      skipAuthRedirect: true,
      silentError: true,
    });
    return data.user ?? null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
      return null;
    }
    throw error;
  }
}

export async function fetchAdminAccess(): Promise<boolean> {
  try {
    const data = await apiClient.get<{ canManage?: boolean }>('/api/admin/access', {
      skipAuthRedirect: true,
      silentError: true,
    });
    return Boolean(data?.canManage);
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403 || error.status === 404)
    ) {
      return false;
    }
    throw error;
  }
}

export async function loginWithPassword(payload: LoginPayload): Promise<AuthSuccessResponse> {
  return apiClient.post<AuthSuccessResponse>('/api/auth/login', payload, {
    skipAuthRedirect: true,
    silentError: true,
    cache: 'no-store',
  });
}

export async function registerAccount(payload: RegisterPayload): Promise<AuthSuccessResponse> {
  return apiClient.post<AuthSuccessResponse>('/api/auth/register', payload, {
    skipAuthRedirect: true,
    silentError: true,
    cache: 'no-store',
  });
}

export async function requestPasswordReset(
  email: string,
): Promise<{ ok: boolean; message?: string }> {
  return apiClient.post<{ ok: boolean; message?: string }>(
    '/api/auth/password/forgot',
    { email },
    {
      skipAuthRedirect: true,
      silentError: true,
      cache: 'no-store',
    },
  );
}

export async function validateResetToken(token: string): Promise<{ valid: boolean }> {
  return apiClient.post<{ valid: boolean }>(
    '/api/auth/password/reset/validate',
    { token },
    {
      skipAuthRedirect: true,
      silentError: true,
      cache: 'no-store',
    },
  );
}

export async function confirmPasswordReset(payload: {
  token: string;
  newPassword: string;
}): Promise<{ ok: boolean; message?: string }> {
  return apiClient.post<{ ok: boolean; message?: string }>(
    '/api/auth/password/reset',
    payload,
    {
      skipAuthRedirect: true,
      silentError: true,
      cache: 'no-store',
    },
  );
}

export async function logoutSession(): Promise<void> {
  await apiClient.post<{ ok: boolean }>('/api/auth/logout', undefined, {
    skipAuthRedirect: true,
  });
}
