import { apiClient } from '@/lib/api';

export interface GameCardItem {
  id: number;
  name: string;
  type?: string | null;
  frameType?: string | null;
  description?: string | null;
  atk?: number | null;
  def?: number | null;
  level?: number | null;
  race?: string | null;
  attribute?: string | null;
  archetype?: string | null;
  imageUrl?: string | null;
  rarity?: string;
  quantity?: number;
  requiredCopies?: number;
  diamondResaleLots?: Array<{ quantity: number; unitPrice: number }>;
  supportsEffect?: boolean;
  supportedEffectDescription?: string | null;
}

export interface CollectionResponse {
  wallet: { coins: number; diamonds: number };
  totalUniqueVariants: number;
  totalCards: number;
  totalInGame: number;
  cards: GameCardItem[];
}

export interface CatalogResponse {
  data: GameCardItem[];
  count: number;
  totalInGame?: number;
  total?: number;
}

export function fetchMyCollection() {
  return apiClient.get<CollectionResponse>('/api/collection', { cache: 'no-store' });
}

export function fetchCatalogCards(params: { q: string; offset: number; limit?: number }) {
  const qs = new URLSearchParams({
    q: params.q.trim(),
    offset: String(params.offset),
    limit: String(params.limit ?? 48),
  });
  return apiClient.get<CatalogResponse>(`/api/cards?${qs.toString()}`);
}
