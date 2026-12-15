import { apiClient } from '@/lib/api';

// --- Cosmetics & Nickname Price ---
export type CosmeticType = 'deckbox' | 'sleeve' | 'playmat' | 'frame' | 'color';

export interface AdminCosmeticItem {
  itemKey?: string;
  key?: string;
  name: string;
  type: CosmeticType | string;
  price?: number;
  priceCoins?: number;
  priceDiamonds?: number;
  imageUrl?: string | null;
  colorHex?: string | null;
  sortOrder?: number;
  active?: boolean;
  isActive?: boolean;
  exclusive?: boolean;
  isExclusive?: boolean;
  description?: string;
}

export function fetchAdminCosmetics() {
  return apiClient.get<{ items: AdminCosmeticItem[] }>('/api/admin/cosmetics', {
    cache: 'no-store',
  });
}

export function saveAdminCosmetic(payload: Record<string, unknown>, key?: string) {
  return key
    ? apiClient.put(`/api/admin/cosmetics/${encodeURIComponent(key)}`, payload)
    : apiClient.post('/api/admin/cosmetics', payload);
}

export function disableAdminCosmetic(key: string) {
  return apiClient.delete(`/api/admin/cosmetics/${encodeURIComponent(key)}`);
}

export function fetchNicknamePrice() {
  return apiClient.get<{ diamonds: number }>('/api/admin/nickname-price', { cache: 'no-store' });
}

export function saveNicknamePrice(diamonds: number) {
  return apiClient.put<{ ok: boolean; diamonds: number }>('/api/admin/nickname-price', {
    diamonds,
  });
}

// --- Starter Decks ---
export interface AdminStarterDeck {
  slot: number;
  name: string;
  description?: string;
  coverCardId?: number | null;
  cards?: Array<{ cardId: number; quantity: number; section?: string }>;
}

export function fetchAdminStarterDecks() {
  return apiClient.get<{
    options: AdminStarterDeck[];
    cards: Array<{ id: number; name: string; type?: string; imageUrl?: string | null }>;
  }>('/api/admin/starter-decks', { cache: 'no-store' });
}

export function saveAdminStarterDeck(slot: number, payload: Record<string, unknown>) {
  return apiClient.put(`/api/admin/starter-decks/${slot}`, payload);
}

// --- Missions & Login Calendar ---
export interface AdminRewardPayload {
  coins?: number;
  diamonds?: number;
  chips?: number;
  packSlug?: string | null;
  packQuantity?: number;
  cosmetics?: string[];
  cards?: Array<{ cardId: number; quantity: number; rarity?: string }>;
  randomCards?: Array<{ rarity: string; quantity: number }>;
}

export interface AdminMissionItem {
  id: number;
  title: string;
  description?: string;
  cadence: 'daily' | 'weekly' | 'monthly';
  metric: string;
  target: number;
  sortOrder?: number;
  active?: boolean;
  isActive?: boolean;
  rewardCoins?: number;
  rewardDiamonds?: number;
  rewardChips?: number;
  reward?: AdminRewardPayload;
}

export interface AdminLoginDayItem {
  day: number;
  coins?: number;
  diamonds?: number;
  chips?: number;
  packSlug?: string | null;
  packQuantity?: number;
  cosmetics?: string[];
  cards?: Array<{ cardId: number; quantity: number; rarity?: string }>;
  randomCards?: Array<{ rarity: string; quantity: number }>;
  customized?: boolean;
}

export interface AdminRewardsConfigResponse {
  ok: boolean;
  missions: AdminMissionItem[];
  calendar: AdminLoginDayItem[];
  options: {
    cosmetics: Array<{ key: string; name: string; type: string }>;
    cards: Array<{ id: number; name: string }>;
    packs: Array<{ slug: string; name: string }>;
  };
}

export function fetchAdminRewardsConfig() {
  return apiClient.get<AdminRewardsConfigResponse>('/api/admin/rewards/config', {
    cache: 'no-store',
  });
}

export function saveAdminMission(payload: Record<string, unknown>, id?: number) {
  return id
    ? apiClient.put(`/api/admin/rewards/missions/${id}`, payload)
    : apiClient.post('/api/admin/rewards/missions', payload);
}

export function saveLoginCalendarDay(day: number, payload: Record<string, unknown>) {
  return apiClient.put(`/api/admin/rewards/login/${day}`, payload);
}

export function resetLoginCalendarDay(day: number) {
  return apiClient.delete(`/api/admin/rewards/login/${day}`);
}

// --- Clan Missions ---
export interface AdminClanMission {
  missionKey?: string;
  key?: string;
  title?: string;
  name?: string;
  description: string;
  metric: 'ranked_duels' | 'ranked_wins';
  target: number;
  rewardCoins: number;
  sortOrder?: number;
  active?: boolean;
  isActive?: boolean;
}

export function fetchAdminClanMissions() {
  return apiClient.get<{ ok: boolean; missions: AdminClanMission[] }>('/api/admin/clan-missions', {
    cache: 'no-store',
  });
}

export function createAdminClanMission(payload: Record<string, unknown>) {
  return apiClient.post('/api/admin/clan-missions', payload);
}

export function updateAdminClanMission(key: string, payload: Record<string, unknown>) {
  return apiClient.put(`/api/admin/clan-missions/${encodeURIComponent(key)}`, payload);
}

// --- Site Manager (Home Banners, Section Heroes, Site Content) ---
export interface AdminHomeBanner {
  id: number;
  title: string;
  subtitle?: string;
  label?: string;
  imageUrl?: string;
  primaryLabel?: string;
  primaryTarget?: string;
  secondaryLabel?: string;
  secondaryTarget?: string;
  published?: boolean;
  sortOrder?: number;
}

export interface AdminSectionHero {
  page?: string;
  pageKey?: string;
  eyebrow?: string;
  title?: string;
  description?: string;
  imageUrl?: string | null;
  imagePosition?: 'center' | 'left' | 'right' | string;
  published?: boolean;
}

export interface AdminSiteContentItem {
  id: number;
  page?: string;
  pageKey?: string;
  kind?: string;
  type?: string;
  title: string;
  body?: string;
  label?: string;
  imageUrl?: string | null;
  actionLabel?: string;
  actionView?: string;
  sortOrder?: number;
  published?: boolean;
  isPublished?: boolean;
}

export function fetchHomeBanners() {
  return apiClient.get<{ items: AdminHomeBanner[] }>('/api/admin/home-banners', {
    cache: 'no-store',
  });
}

export function saveHomeBanner(payload: Record<string, unknown>, id?: number) {
  return id
    ? apiClient.put(`/api/admin/home-banners/${id}`, payload)
    : apiClient.post('/api/admin/home-banners', payload);
}

export function deleteHomeBanner(id: number) {
  return apiClient.delete(`/api/admin/home-banners/${id}`);
}

export function fetchSectionHeroes() {
  return apiClient.get<{
    pages: string[];
    defaults: Record<string, AdminSectionHero>;
    items: AdminSectionHero[];
  }>('/api/admin/section-heroes', { cache: 'no-store' });
}

export function saveSectionHero(page: string, payload: Record<string, unknown>) {
  return apiClient.put(`/api/admin/section-heroes/${encodeURIComponent(page)}`, payload);
}

export function resetSectionHero(page: string) {
  return apiClient.delete(`/api/admin/section-heroes/${encodeURIComponent(page)}`);
}

export function fetchSiteContent() {
  return apiClient.get<{
    pages: string[];
    types: string[];
    items: AdminSiteContentItem[];
  }>('/api/admin/site-content', { cache: 'no-store' });
}

export function saveSiteContent(payload: Record<string, unknown>, id?: number) {
  return id
    ? apiClient.put(`/api/admin/site-content/${id}`, payload)
    : apiClient.post('/api/admin/site-content', payload);
}

export function deleteSiteContent(id: number) {
  return apiClient.delete(`/api/admin/site-content/${id}`);
}
