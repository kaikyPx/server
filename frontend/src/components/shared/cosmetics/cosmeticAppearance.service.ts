import { apiClient } from '@/lib/api';

/** Chaves públicas equipadas por um jogador (nunca inventário ou saldo). */
export interface PlayerAppearance {
  deckbox_key: string | null;
  sleeve_key: string | null;
  playmat_key: string | null;
  frame_key: string | null;
  nickname_color: string | null;
}

export interface CosmeticCatalogItem {
  key: string;
  type: string;
  name?: string;
  imageUrl?: string | null;
  colorHex?: string | null;
}

/** Limite por requisição usado no cliente (o servidor aceita até 80). */
export const APPEARANCE_BATCH_SIZE = 65;

export function fetchCosmeticCatalog() {
  return apiClient.get<{ items?: CosmeticCatalogItem[] }>('/api/cosmetics/catalog', {
    cache: 'no-store',
    silentError: true,
    skipAuthRedirect: true,
  });
}

export function fetchPlayerAppearances(ids: number[]) {
  return apiClient.get<{ appearances?: Record<string, Partial<PlayerAppearance> | null> }>(
    `/api/cosmetics/appearance?ids=${ids.join(',')}`,
    {
      cache: 'no-store',
      // O site e o duelo continuam funcionais sem a API cosmética.
      silentError: true,
      skipAuthRedirect: true,
    },
  );
}
