import { apiClient } from '@/lib/api';

/**
 * Resposta de GET /api/cards/localized-names.
 * Somente exibição: nunca substitui `card.name`, IDs, payloads ou logs do duelo.
 */
export interface LocalizedCardNamesResponse {
  byId?: Record<string, string>;
  byCanonicalName?: Record<string, string>;
  descriptionsById?: Record<string, string>;
  descriptionsByCanonicalName?: Record<string, string>;
  /** Traduções automáticas ainda pendentes no servidor (chegam em etapas). */
  pendingAutoCount?: number;
  autoRetryAt?: string | null;
}

export function fetchLocalizedCardNames() {
  return apiClient.get<LocalizedCardNamesResponse>('/api/cards/localized-names', {
    cache: 'no-store',
    // A interface segue utilizável em inglês se a tradução estiver indisponível.
    silentError: true,
    skipAuthRedirect: true,
  });
}
