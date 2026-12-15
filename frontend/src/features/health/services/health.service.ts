import { apiClient } from '@/lib/api';

export interface BackendHealthResponse {
  ok: boolean;
  service: string;
}

export async function fetchBackendHealth(): Promise<BackendHealthResponse> {
  return apiClient.get<BackendHealthResponse>('/health', {
    skipAuthRedirect: true,
    silentError: true,
  });
}
