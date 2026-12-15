import { apiClient } from '@/lib/api';
import { uploadAdminRawImage } from '@/features/admin/services/admin.service';

// --- Shop Featured ---
export interface FeaturedCardItem {
  id: number;
  cardId?: number;
  name: string;
  imageUrl?: string | null;
}

export function fetchShopFeatured() {
  return apiClient.get<{ items: FeaturedCardItem[]; maxItems: number }>('/api/admin/shop-featured', {
    cache: 'no-store',
  });
}

export function saveShopFeatured(cardIds: number[]) {
  return apiClient.put<{ ok: boolean; items: FeaturedCardItem[] }>('/api/admin/shop-featured', {
    cardIds,
  });
}

// --- Shop Single Sales ---
export interface AdminSingleSaleCard {
  id: number;
  name: string;
  imageUrl?: string | null;
  rarity?: string;
  enabled?: boolean;
  saleEnabled?: boolean;
  releaseDate?: string | null;
  customized?: boolean;
  priceGold?: number | null;
  priceDiamonds?: number | null;
  defaultPriceGold?: number;
  defaultPriceDiamonds?: number;
}

export function fetchShopSingleSales(params: { q: string; status: string; year?: string; page: number }) {
  const qs = new URLSearchParams({
    q: params.q.trim(),
    status: params.status,
    year: params.year ?? 'all',
    page: String(params.page),
  });
  return apiClient.get<{
    cards: AdminSingleSaleCard[];
    total: number;
    page: number;
    limit?: number;
    pageSize?: number;
  }>(`/api/admin/shop-single-sales?${qs.toString()}`, { cache: 'no-store' });
}

export function toggleSingleCardSale(id: number, enabled: boolean) {
  return apiClient.put(`/api/admin/shop-single-sales/${id}`, { enabled });
}

export function updateSingleCardPrices(
  id: number,
  priceGold: number | null,
  priceDiamonds: number | null,
) {
  return apiClient.put(`/api/admin/shop-single-sales/${id}/prices`, {
    priceGold,
    priceDiamonds,
  });
}

// --- Diamond Shop ---
export interface DiamondPackage {
  code?: string;
  id?: string;
  name?: string;
  diamonds: number;
  bonusDiamonds?: number;
  priceCents?: number;
  priceBrl?: number;
}

export function fetchDiamondShop() {
  return apiClient.get<{
    enabled: boolean;
    packages: DiamondPackage[];
    checkoutConfigured: boolean;
  }>('/api/admin/diamond-shop', { cache: 'no-store' });
}

export function setDiamondShopEnabled(enabled: boolean) {
  return apiClient.put<{ ok: boolean; enabled: boolean }>('/api/admin/diamond-shop', { enabled });
}

// --- Finance Audit ---
export interface AdminFinanceSummary {
  orders: number;
  credited: number;
  approvedCents: number;
  review: number;
  pending: number;
  providerNotFound: number;
}

export interface AdminFinanceOrder {
  id: number;
  userId: number;
  username?: string;
  status: string;
  diamonds: number;
  amountCents: number;
  credited: boolean;
  review: boolean;
  providerCheck: string | null;
  providerCheckedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminFinanceAuditEntry {
  id: number;
  userId: number;
  type: string;
  coins: number;
  diamonds: number;
  chips: number;
  coinsBefore?: number | null;
  coinsAfter?: number | null;
  diamondsBefore?: number | null;
  diamondsAfter?: number | null;
  chipsBefore?: number | null;
  chipsAfter?: number | null;
  amountCents?: number | null;
  createdAt: string;
}

export interface AdminFinanceResponse {
  summary: AdminFinanceSummary;
  orders: AdminFinanceOrder[];
  audits: AdminFinanceAuditEntry[];
  nextCursor: number | null;
}

export function fetchAdminFinance(params: {
  userId?: string;
  status?: string;
  before?: number | null;
}) {
  const qs = new URLSearchParams();
  if (params.userId?.trim()) qs.set('userId', params.userId.trim());
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.before != null && params.before > 0) qs.set('before', String(params.before));
  return apiClient.get<AdminFinanceResponse>(`/api/admin/finance?${qs.toString()}`, {
    cache: 'no-store',
  });
}

export function triggerFinanceReconcile() {
  return apiClient.post<{ ok: boolean; checked?: number; credited?: number }>(
    '/api/admin/finance/reconcile',
  );
}

// --- Structure Decks ---
export interface AdminStructureCardItem {
  id?: number;
  cardId?: number;
  name?: string;
  type?: string;
  frameType?: string;
  imageUrl?: string | null;
  quantity: number;
  section: 'main' | 'extra';
  rarity?: string;
}

export interface AdminStructureDeck {
  id: number;
  slug?: string;
  name: string;
  subtitle?: string;
  description?: string;
  priceCoins: number;
  accent?: 'gold' | 'blue' | 'violet' | 'red' | 'green' | string;
  sortOrder?: number;
  isActive: boolean;
  cardCount?: number;
  mainCount?: number;
  extraCount?: number;
  available?: boolean;
  coverCardId?: number | null;
  coverImage?: string | null;
  coverImageUrl?: string | null;
  deckboxImage?: string | null;
  sleeveImage?: string | null;
  cards?: AdminStructureCardItem[];
}

export interface StructureCardSearchHit {
  id: number;
  name: string;
  type: string | null;
  frameType: string | null;
  imageUrl: string | null;
}

export function fetchAdminStructures() {
  return apiClient.get<{ decks: AdminStructureDeck[] }>('/api/admin/shop-structures', {
    cache: 'no-store',
  });
}

export function searchStructureCards(q: string) {
  return apiClient.get<{ cards: StructureCardSearchHit[] }>(
    `/api/admin/shop-structures/cards?q=${encodeURIComponent(q.trim())}`,
    { cache: 'no-store' },
  );
}

export function uploadStructureMedia(kind: 'cover' | 'deckbox' | 'sleeve', file: File) {
  return uploadAdminRawImage<{ imageUrl: string }>(
    `/api/admin/shop-structures/media-upload/${kind}`,
    file,
  );
}

export function saveAdminStructure(payload: Record<string, unknown>, id?: number) {
  return id
    ? apiClient.put<{ ok: boolean; id: number }>(`/api/admin/shop-structures/${id}`, payload)
    : apiClient.post<{ ok: boolean; id: number }>('/api/admin/shop-structures', payload);
}

export function deleteAdminStructure(id: number) {
  return apiClient.delete<{ ok: boolean; id: number }>(`/api/admin/shop-structures/${id}`);
}

// --- Booster Packs ---
export type PackCardRarity = 'common' | 'rare' | 'super_rare' | 'ultra_rare' | 'secret_rare';

export interface AdminBoosterPackCard {
  id: number;
  name: string;
  imageUrl?: string;
  type?: string;
  approved?: boolean;
  eligible?: boolean;
  rarity: PackCardRarity;
  weight: number;
  globalRarity?: string | null;
}

export interface AdminBoosterPack {
  id: number;
  slug: string;
  name: string;
  description?: string;
  priceCurrency: 'coins' | 'tournament_chips';
  priceCoins: number;
  priceTournamentChips: number;
  cardsPerPack: number;
  sortOrder: number;
  isActive: boolean;
  isManaged?: boolean;
  isOriginal?: boolean;
  coverImage?: string | null;
  coverImageUrl?: string | null;
  eligibleCount?: number;
  cards: AdminBoosterPackCard[];
  odds?: Record<string, number>;
}

export interface PackCardSearchHit {
  id: number;
  name: string;
  imageUrl: string;
  type: string;
  eligible: boolean;
}

export function fetchAdminPacks() {
  return apiClient.get<{ packs: AdminBoosterPack[] }>('/api/admin/shop-packs', {
    cache: 'no-store',
  });
}

export function searchPackCards(q: string) {
  return apiClient.get<{ cards: PackCardSearchHit[] }>(
    `/api/admin/shop-packs/cards?q=${encodeURIComponent(q.trim())}`,
    { cache: 'no-store' },
  );
}

export function saveAdminPack(payload: Record<string, unknown>, id?: number) {
  return id
    ? apiClient.put<{ ok: boolean; id: number }>(`/api/admin/shop-packs/${id}`, payload)
    : apiClient.post<{ ok: boolean; id: number }>('/api/admin/shop-packs', payload);
}

export function deleteAdminPack(id: number) {
  return apiClient.delete<{ ok: boolean }>(`/api/admin/shop-packs/${id}`);
}
