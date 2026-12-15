import { apiClient } from '@/lib/api';

export type StarterCardSection = 'main' | 'extra' | 'side';

export interface StarterOptionCard {
  cardId: number;
  section: StarterCardSection;
  quantity: number;
  name: string;
  imageUrl: string | null;
}

/** Um dos três modelos públicos de GET /api/auth/starter-options. */
export interface StarterOption {
  slot: number;
  name: string;
  description: string;
  coverImageUrl: string | null;
  total: number;
  available: boolean;
  cards: StarterOptionCard[];
}

export interface StarterChoiceResult {
  ok: boolean;
  starterDeck?: { id: number; name?: string } | null;
}

export function fetchStarterChoiceStatus() {
  return apiClient.get<{ pending: boolean }>('/api/auth/starter-choice/status', {
    cache: 'no-store',
    silentError: true,
  });
}

export async function fetchStarterOptions(): Promise<StarterOption[]> {
  const data = await apiClient.get<{ options?: StarterOption[] }>('/api/auth/starter-options', {
    cache: 'no-store',
  });
  return data.options ?? [];
}

export function chooseStarterDeck(starterSlot: number) {
  return apiClient.post<StarterChoiceResult>('/api/auth/starter-choice', { starterSlot });
}
