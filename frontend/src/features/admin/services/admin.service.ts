import { apiClient, ApiError } from '@/lib/api';
import type {
  AdminAnalyticsResponse,
  AdminLiveResponse,
  AdminOverviewResponse,
} from '@/features/admin/types/admin.types';

export async function fetchAdminOverview(days: number): Promise<AdminOverviewResponse> {
  return apiClient.get<AdminOverviewResponse>(`/api/admin/overview?days=${days}`, {
    cache: 'no-store',
  });
}

export async function fetchAdminLive(): Promise<AdminLiveResponse> {
  return apiClient.get<AdminLiveResponse>('/api/admin/live', {
    cache: 'no-store',
    silentError: true,
  });
}

export async function fetchAdminAnalytics(days: number): Promise<AdminAnalyticsResponse> {
  return apiClient.get<AdminAnalyticsResponse>(`/api/admin/analytics?days=${days}`, {
    cache: 'no-store',
  });
}

/**
 * Envia uma imagem binária (PNG, JPEG ou WEBP) para endpoints `express.raw` do `/api/admin/*`.
 * Usa `credentials: 'include'` para respeitar cookie HttpOnly e validação de Origin.
 */
export async function uploadAdminRawImage<T = { imageUrl?: string; bannerUrl?: string }>(
  endpoint: string,
  file: File,
): Promise<T> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new ApiError(400, 'Formato não suportado. Envie uma imagem PNG, JPG ou WEBP.');
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof data.error === 'string' ? data.error : 'Falha ao enviar imagem.',
      data,
    );
  }
  return data as T;
}
