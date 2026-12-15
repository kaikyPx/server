import { apiClient } from '@/lib/api';

export interface HomeBanlistEntry {
  cardId?: number;
  id?: number;
  name: string;
  status: 'forbidden' | 'limited' | 'semi-limited' | string;
}

export interface SectionHeroItem {
  pageKey: string;
  published?: boolean;
  imageUrl?: string | null;
  imagePosition?: 'left' | 'center' | 'right' | string;
  eyebrow?: string | null;
  title?: string | null;
  description?: string | null;
}

export interface HomeOverviewResponse {
  generatedAt: string;
  stats: { activeCards: number; activePacks: number };
  sectionHeroes?: SectionHeroItem[];
  homeBanners?: Array<{
    id: number;
    title: string;
    subtitle?: string;
    imageUrl?: string | null;
  }>;
  news?: Array<{
    id: number;
    title: string;
    description: string;
    category: string;
    imageUrl?: string | null;
    publishedAt?: string;
    actionLabel?: string;
    actionView?: string;
  }>;
  banlist?: {
    format?: string;
    effectiveDate?: string;
    sourceUrl?: string;
    entries?: HomeBanlistEntry[];
  };
  roadmap?: Array<{
    id?: number;
    icon?: string;
    category?: string;
    title?: string;
    description?: string;
    status?: string;
  }>;
  decks?: Array<{
    id: number;
    name: string;
    isActive: boolean;
    mainCount: number;
    extraCount: number;
  }>;
  tournaments?: Array<{
    id: number;
    title: string;
    status: string;
    participants: number;
    maxPlayers: number;
    startsAt?: string | null;
  }>;
  packs?: Array<{
    id: number;
    name: string;
    coverImage?: string | null;
    cardsPerPack?: number;
    priceCoins?: number;
    priceCurrency?: string;
    priceTournamentChips?: number;
  }>;
  clans?: {
    mineId: number | null;
    top: Array<{
      rank: number;
      id: number;
      name: string;
      tag: string;
      ratingPoints: number;
      memberCount: number;
    }>;
  };
}

export function fetchHomeOverview() {
  return apiClient.get<HomeOverviewResponse>('/api/home/overview', { cache: 'no-store' });
}
