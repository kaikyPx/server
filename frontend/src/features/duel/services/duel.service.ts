import { apiClient } from '@/lib/api';
import type {
  DuelHistoryResponse,
  DuelLobbyOverview,
  EffectDefinition,
} from '@/features/duel/types/duel.types';

export function fetchDuelLobbyOverview() {
  return apiClient.get<DuelLobbyOverview>('/api/duel-lobby/overview', { cache: 'no-store' });
}

export function fetchDuelHistory() {
  return apiClient.get<DuelHistoryResponse>('/api/duel-lobby/history', { cache: 'no-store' });
}

export async function fetchEffectCatalog(): Promise<EffectDefinition[]> {
  const result = await apiClient.get<{ effects: EffectDefinition[] }>('/api/cards/effect-catalog');
  return result.effects ?? [];
}
