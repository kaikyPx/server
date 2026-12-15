import { apiClient } from '@/lib/api';
import type {
  TournamentEntryFee,
  TournamentCardOption,
  TournamentCategoryBannersPayload,
  TournamentDetailResponse,
  TournamentHubSummaryResponse,
  TournamentListItem,
} from '@/features/tournaments/types/tournaments.types';

export type {
  BanlistStatus,
  DeckTournamentValidationResult,
  DeckValidationIssue,
  TournamentBanlist,
  TournamentBanlistEntry,
  TournamentCalendarItem,
  TournamentEntryFee,
  TournamentCardOption,
  TournamentCategory,
  TournamentCategoryBannerItem,
  TournamentCategoryBannersPayload,
  TournamentDetailResponse,
  TournamentDuelProgressPayload,
  TournamentHubSummaryResponse,
  TournamentListItem,
  TournamentMatch,
  TournamentMyMatch,
  TournamentParticipant,
  TournamentPrize,
  TournamentSeason,
  TournamentTab,
} from '@/features/tournaments/types/tournaments.types';

export function fetchTournaments() {
  return apiClient.get<{ tournaments: TournamentListItem[] }>('/api/tournaments?complete=1', {
    cache: 'no-store',
  });
}

export function fetchTournamentHubSummary() {
  return apiClient.get<TournamentHubSummaryResponse>('/api/tournaments/central/summary', {
    cache: 'no-store',
  });
}

export function fetchTournamentCategoryBanners() {
  return apiClient.get<{ banners: TournamentCategoryBannersPayload }>(
    '/api/tournaments/category-banners',
    { cache: 'no-store' },
  );
}

export function fetchTournamentCards() {
  return apiClient.get<{ cards: TournamentCardOption[] }>('/api/tournaments/cards');
}

export function fetchTournamentDetail(id: number) {
  return apiClient.get<TournamentDetailResponse>(`/api/tournaments/${id}`, { cache: 'no-store' });
}

export function registerForTournament(id: number, deckId: number, expectedEntryFee?: TournamentEntryFee) {
  return apiClient.post<{ ok: boolean; deckName?: string; message?: string }>(
    `/api/tournaments/${id}/register`,
    { deckId, expectedEntryFee },
  );
}

export function updateTournamentDeck(id: number, deckId: number) {
  return apiClient.patch<{ ok: boolean; message?: string }>(`/api/tournaments/${id}/deck`, {
    deckId,
  });
}

export function unregisterFromTournament(id: number) {
  return apiClient.delete<{ ok: boolean }>(`/api/tournaments/${id}/register`);
}

export function checkInTournament(id: number) {
  return apiClient.post<{ ok: boolean; checkedIn?: boolean; message?: string }>(
    `/api/tournaments/${id}/check-in`,
  );
}
