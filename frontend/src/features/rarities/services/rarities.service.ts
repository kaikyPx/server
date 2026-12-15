import { apiClient } from '@/lib/api';
import type { CardRarity, RarityCardsResponse } from '@/features/rarities/types/rarity.types';

export async function fetchRarityCards(params: {
  q: string;
  page: number;
}): Promise<RarityCardsResponse> {
  const search = new URLSearchParams({
    q: params.q.trim(),
    page: String(params.page),
  });
  return apiClient.get<RarityCardsResponse>(`/api/rarities/cards?${search.toString()}`, {
    cache: 'no-store',
  });
}

export async function saveCardRarity(
  id: number,
  rarity: CardRarity,
): Promise<{ ok: boolean; id: number; rarity: CardRarity }> {
  return apiClient.put<{ ok: boolean; id: number; rarity: CardRarity }>(
    `/api/rarities/cards/${id}`,
    { rarity },
  );
}

export async function restoreCardRarity(
  id: number,
): Promise<{ ok: boolean; id: number; restored: boolean }> {
  return apiClient.delete<{ ok: boolean; id: number; restored: boolean }>(
    `/api/rarities/cards/${id}`,
  );
}

export async function batchUpdateCardRarities(
  ids: number[],
  rarity: CardRarity,
): Promise<{ ok: boolean; updated: number; rarity: CardRarity }> {
  return apiClient.put<{ ok: boolean; updated: number; rarity: CardRarity }>('/api/rarities/batch', {
    ids,
    rarity,
  });
}
