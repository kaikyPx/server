import { apiClient } from '@/lib/api';

export interface DeckFeaturedMonster {
  id: number;
  name: string;
  imageUrl?: string | null;
}

export interface DeckSummary {
  id: number;
  name: string;
  isActive: boolean;
  mainCount: number;
  extraCount: number;
  sideCount: number;
  disabledCount?: number;
  deckboxKey?: string | null;
  deckboxImageUrl?: string | null;
  deckboxName?: string | null;
  deckboxCustomized?: boolean;
  featuredMonsters?: DeckFeaturedMonster[];
}

export interface DeckCardEntry {
  copyIdentity?: string;
  id?: number;
  cardId?: number;
  name: string;
  quantity?: number;
  section?: 'main' | 'extra' | 'side';
  type?: string | null;
  frameType?: string | null;
  attribute?: string | null;
  imageUrl?: string | null;
}

export interface DeckDetailResponse {
  deck: {
    id: number;
    name: string;
    isActive: boolean;
    cards?: {
      main?: DeckCardEntry[];
      extra?: DeckCardEntry[];
      side?: DeckCardEntry[];
    };
  };
  cards?: {
    main?: DeckCardEntry[];
    extra?: DeckCardEntry[];
    side?: DeckCardEntry[];
  };
}

export interface BanlistEntry {
  copyIdentity?: string;
  cardId: number;
  name?: string;
  status: string;
  maxCopies: number;
}

export interface BanlistResponse {
  entries: BanlistEntry[];
  resolvedEntries?: BanlistEntry[];
  copyIdentities?: Record<string, string>;
}

export function fetchMyDecks() {
  return apiClient.get<{ data: DeckSummary[] }>('/api/decks', { cache: 'no-store' });
}

export function fetchDeckDetail(id: number) {
  return apiClient.get<DeckDetailResponse>(`/api/decks/${id}`, { cache: 'no-store' });
}

export function createDeck(name: string) {
  return apiClient.post<{ deck: DeckSummary }>('/api/decks', { name });
}

export function saveDeck(
  id: number,
  payload: {
    name: string;
    cards: {
      main: Array<{ cardId: number; quantity: number }>;
      extra: Array<{ cardId: number; quantity: number }>;
      side: Array<{ cardId: number; quantity: number }>;
    };
  },
) {
  return apiClient.put<{ ok: boolean }>(`/api/decks/${id}`, payload);
}

export function deleteDeck(id: number) {
  return apiClient.delete<{ ok: boolean }>(`/api/decks/${id}`);
}

export function activateDeck(id: number) {
  return apiClient.post<{ ok: boolean; activeDeckId: number }>(`/api/decks/${id}/activate`);
}

export function fetchPublicBanlist() {
  return apiClient.get<BanlistResponse>('/api/decks/banlist', { cache: 'no-store' });
}

export function updateDeckBox(deckId: number, key: string | null) {
  return apiClient.put<{ ok: boolean; deckId: number; deckboxKey: string | null }>(
    '/api/cosmetics/deckbox',
    { deckId, key },
  );
}

export interface StarterDeckClaimResponse {
  ok: boolean;
  alreadyClaimed?: boolean;
  deck?: DeckSummary | null;
  message?: string;
}

/** Resgate único do pacote inicial: as 40 cartas entram na coleção e viram um deck. */
export function claimStarterDeck() {
  return apiClient.post<StarterDeckClaimResponse>('/api/decks/starter', {}, { silentError: true });
}
