import { apiClient } from '@/lib/api';

export interface PublicProfileResponse {
  profile?: {
    id: number;
    username: string;
    avatarUrl?: string | null;
    rating: number;
    createdAt?: string | null;
    rankedStats?: { games: number; wins: number; losses: number; winRate?: number };
    overallStats?: { games: number; wins: number; losses: number };
    trophyCounts?: { gold: number; silver: number; bronze: number };
    totalTrophies?: number;
    trophies?: Array<{
      id: string;
      trophy?: string;
      tournamentTitle: string;
      placementLabel: string;
      trophyImage?: string | null;
      finishedAt?: string;
      coins?: number;
      chips?: number;
      prizeCardName?: string;
    }>;
    collection?: {
      uniqueCards: number;
      totalCopies: number;
      catalogTotal: number;
      decksCount: number;
      featuredCards: Array<{
        id: number;
        name: string;
        imageUrl: string | null;
        quantity: number;
      }>;
    };
    duelHistory?: Array<{
      id: number;
      opponentId?: number | null;
      opponentName: string;
      isBot?: boolean;
      result: string;
      ranked: boolean;
      ratingChange?: number | null;
      pointsChange?: number | null;
      finishedAt?: string;
    }>;
  };
  player?: {
    id: number;
    username: string;
    avatarUrl?: string | null;
    rating: number;
    createdAt?: string | null;
  };
  user?: {
    id: number;
    username: string;
    avatarUrl?: string | null;
    rating: number;
    createdAt?: string | null;
  };
  stats?: { games: number; wins: number; losses: number; winRate?: number };
  overallStats?: { games: number; wins: number; losses: number };
  collection?: {
    uniqueCards: number;
    totalCopies: number;
    catalogTotal: number;
    decksCount: number;
    featuredCards: Array<{
      id: number;
      name: string;
      imageUrl: string | null;
      quantity: number;
    }>;
  };
  trophies?: Array<{
    id: string;
    trophy?: string;
    tournamentTitle: string;
    placementLabel: string;
    trophyImage?: string | null;
    finishedAt?: string;
    coins?: number;
    chips?: number;
    prizeCardName?: string;
  }>;
  duelHistory?: Array<{
    id: number;
    opponentId?: number | null;
    opponentName: string;
    isBot?: boolean;
    result: string;
    ranked: boolean;
    ratingChange?: number | null;
    pointsChange?: number | null;
    finishedAt?: string;
  }>;
}

export interface SeasonAwardItem {
  seasonId: number;
  seasonTitle: string;
  theme?: string;
  placement: number;
  bracket?: string;
  gold: number;
  diamonds: number;
  trophyTitle: string;
  trophyImageUrl?: string | null;
  awardedAt?: string;
}

export interface CompetitiveMatchItem {
  id: number;
  opponentId?: number | null;
  opponentName: string;
  isBot?: boolean;
  result: 'win' | 'loss' | 'draw' | string;
  ranked: boolean;
  pointsChange?: number | null;
  ratingBefore?: number | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  durationMinutes?: number | null;
}

export function fetchPublicProfile(userId: number) {
  return apiClient.get<PublicProfileResponse>(`/api/profiles/${userId}`, { cache: 'no-store' });
}

export function fetchMyShowcase() {
  return apiClient.get<{ cardIds: number[] }>('/api/profile-showcase', { cache: 'no-store' });
}

export interface CompetitiveModeStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  avgMinutes?: number | null;
}

export interface CompetitiveStatsResponse {
  userId: number;
  username: string;
  rating: number;
  stats: {
    ranked: CompetitiveModeStats;
    casual: CompetitiveModeStats;
    streak: { current: number; bestRecent: number; sampleLimit: number };
  };
}

export function fetchPlayerCompetitiveStats(userId: number) {
  return apiClient.get<CompetitiveStatsResponse>(`/api/competitive/players/${userId}/stats`, {
    cache: 'no-store',
  });
}

export function saveMyShowcase(cardIds: number[]) {
  return apiClient.put<{ ok: boolean; cardIds: number[] }>('/api/profile-showcase', { cardIds });
}

export function fetchPlayerSeasonAwards(userId: number) {
  return apiClient.get<{ awards: SeasonAwardItem[] }>(
    `/api/competitive/players/${userId}/season-awards`,
    { cache: 'no-store' },
  );
}

export function fetchMyCompetitiveMatches(params: {
  mode: 'all' | 'ranked' | 'casual' | 'bot';
  result: 'all' | 'win' | 'loss' | 'draw';
  before?: number | null;
}) {
  const qs = new URLSearchParams({
    mode: params.mode,
    result: params.result,
    limit: '20',
  });
  if (params.before != null) qs.set('before', String(params.before));
  return apiClient.get<{ matches: CompetitiveMatchItem[]; nextCursor?: number | null }>(
    `/api/competitive/me/matches?${qs.toString()}`,
    { cache: 'no-store' },
  );
}

export function updateMyAvatar(username: string, avatarData: string | null) {
  return apiClient.patch<{ ok: boolean; message?: string }>('/api/auth/profile', {
    username,
    avatarData,
  });
}

export function updateMyEmail(email: string, currentPassword: string) {
  return apiClient.patch<{ ok: boolean; email: string; message?: string }>(
    '/api/auth/profile/email',
    { email, currentPassword },
  );
}

export interface ProfileSeasonStanding {
  rank: number;
  seasonPoints: number;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
}

export function fetchProfileSeasonStanding(userId: number, seasonId: number) {
  return apiClient.get<{ seasonId: number; standing: ProfileSeasonStanding | null }>(
    `/api/competitive/players/${userId}/seasons/${seasonId}`, { cache: 'no-store' },
  );
}
