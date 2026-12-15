import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';

export interface LegalPublicMeta {
  operatorName: string;
  operatorDocument: string;
  privacyContactEmail: string | null;
  termsVersion: string;
  privacyVersion: string;
}

const FALLBACK_META: LegalPublicMeta = {
  operatorName: 'Identificação do operador pendente',
  operatorDocument: 'Não informada',
  privacyContactEmail: null,
  termsVersion: '2026-12-10',
  privacyVersion: '2026-12-10',
};

export async function fetchLegalMeta(): Promise<LegalPublicMeta> {
  try {
    return await apiClient.get<LegalPublicMeta>('/api/legal/meta', {
      skipAuthRedirect: true,
      silentError: true,
    });
  } catch {
    return FALLBACK_META;
  }
}

export function useLegalMeta() {
  return useQuery({
    queryKey: queryKeys.legal.meta,
    queryFn: fetchLegalMeta,
    staleTime: CACHE_TIMES.STATIC.staleTime,
    gcTime: CACHE_TIMES.STATIC.gcTime,
    placeholderData: FALLBACK_META,
  });
}
