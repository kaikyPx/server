import { apiClient } from '@/lib/api';

export interface SeasonSummary {
  id: number;
  name?: string;
  title: string;
  description?: string;
  theme?: string;
  themeColor?: string;
  days?: number;
  initialPoints?: number;
  status: 'active' | 'finished';
  startAt: string;
  endAt: string;
  finishedAt?: string | null;
}

export interface SeasonPrize {
  code: string;
  from: number;
  to: number;
  gold: number;
  diamonds: number;
  trophyTitle: string;
  trophyImageUrl: string | null;
}

export function fetchSeasonPrizes(seasonId: number) {
  return apiClient.get<{ prizes: SeasonPrize[] }>(`/api/competitive/seasons/${seasonId}/prizes`, {
    cache: 'no-store',
  });
}

export interface RankingPlayerRow {
  rank?: number;
  position?: number;
  id?: number;
  userId?: number;
  username: string;
  avatarUrl?: string | null;
  rating: number;
  seasonPoints?: number;
  generalPoints?: number;
  division?: string;
  games?: number;
  wins?: number;
  losses?: number;
  winRate?: number;
}

export interface RankingResponse {
  season: SeasonSummary | null;
  ranking?: 'temporada' | 'geral';
  standing?: RankingPlayerRow | null;
  players: RankingPlayerRow[];
  totalPlayers: number;
  pointsPerWin: number;
  pointsPerLoss: number;
}

export function fetchCompetitiveSeasons() {
  return apiClient.get<{ current: SeasonSummary | null; seasons: SeasonSummary[] }>(
    '/api/competitive/seasons',
    { cache: 'no-store' },
  );
}

export function fetchSeasonRanking(seasonId?: number | 'general', playerId?: number) {
  const qs = seasonId === 'general' ? `?seasonId=general&limit=100${playerId ? `&playerId=${playerId}` : ''}` : seasonId ? `?seasonId=${seasonId}&limit=100` : '?limit=100';
  return apiClient.get<RankingResponse>(`/api/ranking${qs}`, { cache: 'no-store' });
}
