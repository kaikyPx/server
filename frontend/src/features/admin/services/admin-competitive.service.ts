import type { TournamentEntryFee } from '@/features/tournaments/types/tournaments.types';
import { apiClient } from '@/lib/api';
import { uploadAdminRawImage } from '@/features/admin/services/admin.service';

// --- Players ---
export interface AdminPlayerListItem {
  id: number;
  name: string;
  email: string;
  rating: number;
  coins: number;
  diamonds: number;
}

export interface AdminPlayersResponse {
  players: AdminPlayerListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminPlayerDetailResponse {
  player: {
    id: number;
    name: string;
    email: string;
    avatarUrl: string | null;
    rating: number;
    coins: number;
    diamonds: number;
    tournamentChips: number;
    createdAt: string | null;
  };
  stats: {
    decks: number;
    uniqueCards: number;
    totalCards: number;
    finished: number;
    wins: number;
  };
  adjustments: Array<{
    id: number;
    resource: string;
    delta: number;
    before: number;
    after: number;
    reason: string;
    adminName: string;
    createdAt: string;
  }>;
  economy: Array<{
    id: number;
    actionType: string;
    coins: number;
    diamonds: number;
    tournamentChips: number;
    cardId: number | null;
    createdAt: string;
  }>;
}

export function fetchAdminPlayers(q: string, page: number) {
  const qs = new URLSearchParams({ q: q.trim(), page: String(page) });
  return apiClient.get<AdminPlayersResponse>(`/api/admin/players?${qs.toString()}`, {
    cache: 'no-store',
  });
}

export function fetchAdminPlayerDetail(id: number) {
  return apiClient.get<AdminPlayerDetailResponse>(`/api/admin/players/${id}`, {
    cache: 'no-store',
  });
}

export function adjustPlayerResources(
  id: number,
  payload: {
    currency: 'coins' | 'diamonds' | 'tournament_chips';
    operation: 'add' | 'remove';
    amount: number;
    reason: string;
    requestKey: string;
  },
) {
  return apiClient.post<{
    ok: boolean;
    actionId: number;
    before: number;
    after: number;
    currency: string;
  }>(`/api/admin/players/${id}/resources`, payload);
}

export function resetPlayerPassword(
  id: number,
  payload: { newPassword: string; adminPassword: string; reason: string },
) {
  return apiClient.post<{ ok: boolean; message?: string }>(
    `/api/admin/players/${id}/password`,
    payload,
  );
}

// --- Banlist ---
export type BanlistStatus = 'forbidden' | 'limited' | 'semi-limited' | 'unlimited';

export interface BanlistCardItem {
  id: number;
  name: string;
  type: string | null;
  imageUrl: string | null;
  status: BanlistStatus;
  originalStatus: BanlistStatus;
  customized: boolean;
  locked: boolean;
}

export interface BanlistCardsResponse {
  total: number;
  page: number;
  limit: number;
  statuses: BanlistStatus[];
  cards: BanlistCardItem[];
}

export function fetchAdminBanlist(q: string, page: number) {
  const qs = new URLSearchParams({ q: q.trim(), page: String(page) });
  return apiClient.get<BanlistCardsResponse>(`/api/admin/banlist/cards?${qs.toString()}`, {
    cache: 'no-store',
  });
}

export function updateBanlistCard(id: number, status: BanlistStatus) {
  return apiClient.put<{ ok: boolean; id: number; status: BanlistStatus }>(
    `/api/admin/banlist/cards/${id}`,
    { status },
  );
}

export function restoreBanlistCard(id: number) {
  return apiClient.delete<{ ok: boolean; id: number; restored: boolean }>(
    `/api/admin/banlist/cards/${id}`,
  );
}

// --- Tournaments ---
export type TournamentCategory = 'weekly' | 'monthly' | 'flash' | 'special';

export interface AdminTournamentSummary {
  id: number;
  title: string;
  status: string;
  startsAt?: string;
  maxPlayers?: number;
  category?: string;
  bannerUrl?: string | null;
}

export interface AdminTournamentDetail {
  tournament: {
    id: number;
    title: string;
    description?: string;
    rulesText?: string;
    startsAt?: string;
    category?: string;
    requiredAttribute?: string | null;
    requiredPatent?: string | null;
    entryFee?: TournamentEntryFee;
    viewerPatent?: string | null;
    patentEligible?: boolean;
    maxPlayers: number;
    checkinRequired?: boolean;
    status: string;
    bannerUrl?: string | null;
    banlistMode?: string;
  };
  prizes: Array<{
    placement: number;
    coins: number;
    chips: number;
    diamonds?: number;
    cardId?: number | null;
    cosmeticKey?: string | null;
    trophyImage?: string | null;
    trophyImageCustom?: boolean;
  }>;
  participants: Array<{
    id: number;
    userId?: number;
    username: string;
    status: string;
    checkedIn?: boolean;
  }>;
  matches: Array<{
    id: number;
    round: number;
    player1?: string | null;
    player2?: string | null;
    player1Id?: number | null;
    player2Id?: number | null;
    status: string;
  }>;
}

export interface TournamentPrizeCardOption {
  id: number;
  name: string;
  type?: string;
  imageUrl?: string | null;
}

export function fetchTournamentsList() {
  return apiClient.get<{ tournaments: AdminTournamentSummary[] }>('/api/tournaments', {
    cache: 'no-store',
  });
}

export function fetchTournamentDetail(id: number) {
  return apiClient.get<AdminTournamentDetail>(`/api/tournaments/${id}`, { cache: 'no-store' });
}

export function fetchTournamentPrizeCards() {
  return apiClient.get<{ cards: TournamentPrizeCardOption[] }>('/api/admin/tournaments/cards', {
    cache: 'no-store',
  });
}

export function fetchTournamentAudit(id: number) {
  return apiClient.get<{
    actions: Array<{
      id: number;
      actionType: string;
      reason?: string;
      createdAt: string;
      actor: string;
    }>;
  }>(`/api/admin/tournaments/${id}/audit`, { cache: 'no-store' });
}

export function fetchTournamentCategoryBanners() {
  return apiClient.get<{
    banners: Record<string, string | null>;
  }>('/api/admin/tournaments/category-banners', { cache: 'no-store' });
}

export function saveTournamentCategoryBanner(category: string, bannerUrl: string | null) {
  return apiClient.put(`/api/admin/tournaments/category-banners/${encodeURIComponent(category)}`, {
    bannerUrl,
  });
}

export function createAdminTournament(payload: Record<string, unknown>) {
  return apiClient.post<{ ok: boolean; tournamentId: number; message?: string }>(
    '/api/admin/tournaments',
    payload,
  );
}

export function updateAdminTournament(id: number, payload: Record<string, unknown>) {
  return apiClient.put<{ ok: boolean }>(`/api/admin/tournaments/${id}`, payload);
}

export function updateTournamentBanner(id: number, bannerUrl: string) {
  return apiClient.put<{ ok: boolean; id: number; bannerUrl: string }>(
    `/api/admin/tournaments/${id}/banner`,
    { bannerUrl },
  );
}

export function uploadTournamentTrophy(file: File) {
  return uploadAdminRawImage<{ imageUrl: string }>('/api/admin/tournaments/trophy-upload', file);
}

export function updateTournamentTrophies(
  id: number,
  images: Array<{ placement: number; imageUrl: string | null }>,
) {
  return apiClient.put<{ ok: boolean }>(`/api/admin/tournaments/${id}/trophies`, { images });
}

export function cancelAdminTournament(id: number, reason: string) {
  return apiClient.post(`/api/admin/tournaments/${id}/cancel`, {
    confirmation: 'CANCELAR TORNEIO',
    reason,
  });
}

export function deleteAdminTournament(id: number) {
  return apiClient.delete<{ ok: boolean }>(`/api/admin/tournaments/${id}`, {
    body: { confirmation: 'EXCLUIR TORNEIO' },
  });
}

export function removeTournamentParticipant(tournamentId: number, userId: number, reason = '') {
  return apiClient.delete<{ ok: boolean }>(
    `/api/admin/tournaments/${tournamentId}/participants/${userId}`,
    reason ? { body: { reason } } : undefined,
  );
}

export function setTournamentMatchResult(
  tournamentId: number,
  matchId: number,
  payload: { winnerId: number; forfeit: boolean; reason: string },
) {
  return apiClient.post(`/api/admin/tournaments/${tournamentId}/matches/${matchId}/result`, {
    confirmation: 'CONFIRMAR RESULTADO',
    ...payload,
  });
}

// --- Seasons ---
export interface SeasonPrizeRow {
  code: string;
  gold: number;
  diamonds: number;
  trophyTitle: string;
  trophyImageUrl: string;
}

export interface AdminSeason {
  id: number;
  title: string;
  description: string;
  theme: string;
  status: 'active' | 'finished';
  startAt: string;
  endAt: string;
}

export interface AdminSeasonsResponse {
  seasons: AdminSeason[];
  current: AdminSeason | null;
  prizes: SeasonPrizeRow[];
}

export function fetchAdminSeasons() {
  return apiClient.get<AdminSeasonsResponse>('/api/admin/seasons', { cache: 'no-store' });
}

export function startAdminSeason(payload: {
  title: string;
  description: string;
  theme: string;
  prizes: SeasonPrizeRow[];
}) {
  return apiClient.post('/api/admin/seasons', payload);
}

export function updateSeasonPrizes(
  id: number,
  payload: { theme: string; prizes: SeasonPrizeRow[] },
) {
  return apiClient.put(`/api/admin/seasons/${id}/prizes`, payload);
}

export function uploadSeasonTrophy(file: File) {
  return uploadAdminRawImage<{ imageUrl: string }>('/api/admin/seasons/trophy-upload', file);
}

export function finishAdminSeason(id: number) {
  return apiClient.post<{ classified?: number; awarded?: number }>(
    `/api/admin/seasons/${id}/finish`,
    { confirmation: 'ENCERRAR TEMPORADA' },
  );
}
