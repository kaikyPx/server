import { apiClient } from '@/lib/api';

export interface ClanSummaryItem {
  rank?: number;
  id: number;
  name: string;
  tag: string;
  description?: string;
  logoUrl?: string | null;
  ratingPoints: number;
  memberCount: number;
  capacity: number;
  leaderName?: string;
}

export interface ClanJoinRequest {
  id: number;
  userId: number;
  username: string;
  rating?: number;
  message?: string;
  createdAt?: string;
}

export interface ClanDetail {
  id: number;
  name: string;
  tag: string;
  description?: string;
  emblem?: string;
  logoUrl?: string | null;
  ratingPoints: number;
  memberCount: number;
  capacity: number;
  viewerRole: string | null;
  vault: { coins: number; diamonds: number; tournamentChips: number } | null;
  leaderId?: number;
  members: Array<{
    id: number;
    username: string;
    avatarUrl?: string | null;
    rating: number;
    earnedPoints: number;
    role: string;
  }>;
  trophies: Array<{
    id: number | string;
    kind?: 'tournament' | 'season';
    source?: 'clan' | 'member';
    winnerUserId?: number;
    winnerUsername?: string;
    placement?: number;
    trophyTitle?: string;
    createdAt?: string | null;
    tournamentTitle: string;
    type: string;
    trophyImage?: string | null;
  }>;
  /** Solicitações pendentes; o back só envia para quem pode revisá-las. */
  requests?: ClanJoinRequest[];
  /** Histórico do cofre; o back só envia para quem tem `view_vault`. */
  vaultHistory?: ClanVaultHistoryItem[];
}

export type ClanCurrency = 'coins' | 'diamonds' | 'tournament_chips';

export interface ClanVaultHistoryItem {
  id: number;
  currency: ClanCurrency;
  amount: number;
  type: string;
  note?: string | null;
  targetUserId: number | null;
  targetUsername: string | null;
  createdAt?: string;
}

export type ClanWarStatus = 'pending' | 'active' | 'completed' | 'declined' | 'cancelled';

export interface ClanWar {
  id: number;
  challengerId: number;
  defenderId: number;
  challengerName: string;
  defenderName: string;
  challengerTag: string;
  defenderTag: string;
  challengerScore: number;
  defenderScore: number;
  winnerId: number | null;
  status: ClanWarStatus;
  createdAt?: string;
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface ClanCenterResponse {
  center: {
    missions?: Array<{
      key: string;
      title: string;
      description?: string;
      progress: number;
      target: number;
      rewardCoins: number;
      claimed: boolean;
      claimable: boolean;
    }>;
    clanId?: number;
    experience?: { level: number; totalXP: number; levelStart: number; nextLevelXP: number; progressXP: number; requiredXP: number; percentage: number };
    onlineMemberIds?: number[];
    activities?: Array<{ id: string; type: string; description: string; createdAt?: string; username?: string | null; userId?: number | null; targetUsername?: string | null; targetUserId?: number | null }>;
    bannerUrl?: string | null;
    canAnnounce?: boolean;
    canManage?: boolean;
    canWar?: boolean;
    wars?: ClanWar[];
    announcements?: Array<{
      id: number;
      authorId?: number;
      username?: string;
      avatarUrl?: string | null;
      message: string;
      pinned?: boolean;
      createdAt?: string;
    }>;
    weekly?: {
      rankedMatches: number;
      rankedWins: number;
      periodStart: string;
    };
  } | null;
}

export interface ClanCostResponse {
  fees?: { coins: number; diamonds: number };
  coins?: number;
  diamonds?: number;
}

export function fetchMyClan() {
  return apiClient.get<{ clan: ClanDetail | null }>('/api/clans/mine', { cache: 'no-store' });
}

export function fetchClanCenter() {
  return apiClient.get<ClanCenterResponse>('/api/clan-center/mine', { cache: 'no-store' });
}

export function fetchClanCost() {
  return apiClient.get<ClanCostResponse>('/api/clans/costs', { cache: 'no-store' });
}

export function fetchClansRanking() {
  return apiClient.get<{ clans: ClanSummaryItem[] }>('/api/clans/ranking', { cache: 'no-store' });
}

export function searchClans(q: string) {
  return apiClient.get<{ clans: ClanSummaryItem[] }>(
    `/api/clans/search?q=${encodeURIComponent(q.trim())}`,
    { cache: 'no-store' },
  );
}

export function createClan(payload: {
  name: string;
  tag: string;
  description: string;
  emblem: string;
  currency: 'coins' | 'diamonds';
}) {
  return apiClient.post<{ ok: boolean; clanId: number }>('/api/clans', payload);
}

export function updateClanSettings(
  clanId: number,
  payload: { name: string; tag: string; description: string; emblem: string },
) {
  return apiClient.patch<{ ok: boolean }>(`/api/clans/${clanId}`, payload);
}

export function applyToClan(clanId: number, message = '') {
  return apiClient.post(`/api/clans/${clanId}/apply`, { message });
}

export function respondClanRequest(
  clanId: number,
  requestId: number,
  decision: 'accept' | 'reject',
) {
  return apiClient.post<{ ok: boolean }>(`/api/clans/${clanId}/requests/${requestId}`, {
    decision,
  });
}

export function updateMemberRole(clanId: number, userId: number, role: string) {
  return apiClient.post<{ ok: boolean }>(`/api/clans/${clanId}/members/${userId}/role`, { role });
}

export function kickClanMember(clanId: number, userId: number) {
  return apiClient.delete<{ ok: boolean }>(`/api/clans/${clanId}/members/${userId}`);
}

export function leaveClan(clanId: number) {
  return apiClient.post<{ ok: boolean }>(`/api/clans/${clanId}/leave`);
}

export function prepareDisbandClan(clanId: number, reason: string) {
  return apiClient.post<{
    ok: boolean;
    clanName: string;
    confirmation: string;
    token: string;
  }>(`/api/clans/${clanId}/disband/prepare`, { reason });
}

export function confirmDisbandClan(clanId: number, token: string, confirmation: string, reason: string) {
  return apiClient.delete<{ ok: boolean }>(`/api/clans/${clanId}/disband`, {
    body: { token, confirmation, reason },
  });
}

export function claimClanMission(clanId: number, missionKey: string) {
  return apiClient.post<{ ok: boolean; coinsAwarded?: number }>(
    `/api/clan-center/${clanId}/missions/${encodeURIComponent(missionKey)}/claim`,
  );
}

export function postClanAnnouncement(clanId: number, message: string, pinned = false) {
  return apiClient.post<{ ok: boolean }>(`/api/clan-center/${clanId}/announcements`, {
    message,
    pinned,
  });
}

export function deleteClanAnnouncement(clanId: number, announcementId: number) {
  return apiClient.delete<{ ok: boolean }>(
    `/api/clan-center/${clanId}/announcements/${announcementId}`,
  );
}

export function fetchClanDetail(clanId: number) {
  return apiClient.get<{ clan: ClanDetail }>(`/api/clans/${clanId}`, { cache: 'no-store' });
}

export function challengeClanWar(clanId: number, rivalClanId: number) {
  return apiClient.post<{ ok: boolean; id: number; message?: string }>(
    `/api/clan-center/${clanId}/wars`,
    { rivalClanId },
  );
}

export type ClanWarDecision = 'accept' | 'decline' | 'cancel';

export function respondClanWar(clanId: number, warId: number, decision: ClanWarDecision) {
  return apiClient.post<{ ok: boolean; status: ClanWarStatus }>(
    `/api/clan-center/${clanId}/wars/${warId}/respond`,
    { decision },
  );
}

export function donateToClanVault(clanId: number, amount: number) {
  // O back só aceita doação voluntária de Diamantes.
  return apiClient.post<{ ok: boolean; message?: string }>(`/api/clans/${clanId}/vault/donate`, {
    currency: 'diamonds',
    amount,
  });
}

export function distributeClanVault(
  clanId: number,
  payload: { userId: number; currency: ClanCurrency; amount: number },
) {
  return apiClient.post<{ ok: boolean; message?: string }>(
    `/api/clans/${clanId}/vault/distribute`,
    payload,
  );
}

export const CLAN_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const CLAN_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Mesma checagem do back (tipo e 2 MB); o servidor ainda confere a assinatura do arquivo. */
export function clanImageProblem(file: File | null | undefined): string | null {
  if (!file) return 'Selecione uma imagem.';
  if (!(CLAN_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return 'A imagem deve ser PNG, JPG ou WebP.';
  }
  if (file.size > CLAN_IMAGE_MAX_BYTES) return 'A imagem deve ter até 2 MB.';
  return null;
}

// O back lê o arquivo cru (express.raw) com o Content-Type da própria imagem.
function uploadClanImage<T>(url: string, file: File) {
  return apiClient.post<T>(url, file, { headers: { 'Content-Type': file.type } });
}

export function uploadClanBanner(clanId: number, file: File) {
  return uploadClanImage<{ ok: boolean; bannerUrl: string }>(
    `/api/clan-center/${clanId}/banner`,
    file,
  );
}

export function uploadClanLogo(clanId: number, file: File) {
  return uploadClanImage<{ ok: boolean; logoUrl: string }>(`/api/clans/${clanId}/logo`, file);
}
