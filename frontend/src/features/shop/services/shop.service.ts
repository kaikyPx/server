import { apiClient } from '@/lib/api';

export interface ShopPackRarityGroup {
  rarity: string;
  count: number;
  cards: Array<{
    id: number;
    name: string;
    type?: string;
    frameType?: string | null;
    description?: string;
    imageUrl?: string | null;
    atk?: number | null;
    def?: number | null;
    level?: number | null;
    race?: string | null;
    attribute?: string | null;
    rarity: string;
  }>;
}

export interface ShopPack {
  id: number;
  slug: string;
  name: string;
  description?: string;
  coverImage?: string | null;
  priceCurrency?: 'coins' | 'tournament_chips';
  priceCoins: number;
  priceTournamentChips?: number;
  cardsPerPack: number;
  uniqueCards?: number;
  possibleCardCount?: number;
  rarityGroups?: ShopPackRarityGroup[];
}

export interface OpenedPackCard {
  id: number;
  name: string;
  rarity: string;
  imageUrl?: string | null;
  type?: string;
  frameType?: string | null;
  description?: string;
  atk?: number | null;
  def?: number | null;
  level?: number | null;
  race?: string | null;
  attribute?: string | null;
  archetype?: string | null;
}

export interface OpenPackResponse {
  ok?: boolean;
  pack?: {
    id: number;
    name: string;
    priceCoins?: number;
    priceCurrency?: 'coins' | 'tournament_chips';
    priceTournamentChips?: number;
    cardsPerPack?: number;
    quantity: number;
  };
  rewards: OpenedPackCard[];
  wallet?: { coins: number; diamonds: number; chips?: number; tournamentChips?: number };
  message?: string;
}

export interface ShopStructureCard {
  id?: number;
  cardId?: number;
  name: string;
  quantity?: number;
  rarity?: string;
  deckSection?: string;
  imageUrl?: string | null;
}

export interface ShopStructure {
  id: number;
  slug: string;
  name: string;
  subtitle?: string | null;
  description?: string;
  accent?: string | null;
  emblem?: string | null;
  priceCoins: number;
  cardCount?: number;
  available?: boolean;
  coverImage?: string | null;
  coverImageUrl?: string | null;
  availableCards?: number;
  previewCards?: Array<{ id?: number; name: string; imageUrl?: string | null }>;
  cosmetics?: Array<{ key?: string; type: string; name?: string; imageUrl?: string | null }>;
  cards?: ShopStructureCard[];
}

export interface ShopSingleCard {
  id: number;
  name: string;
  type?: string;
  frameType?: string | null;
  description?: string;
  atk?: number | null;
  def?: number | null;
  level?: number | null;
  race?: string | null;
  attribute?: string | null;
  archetype?: string | null;
  rarity: string;
  imageUrl?: string | null;
  imageLarge?: string | null;
  priceGold: number;
  priceDiamonds: number;
}

export interface CosmeticItem {
  key: string;
  name: string;
  type: string;
  price?: number;
  priceCoins?: number;
  priceDiamonds?: number;
  imageUrl?: string | null;
  colorHex?: string | null;
  active?: boolean;
  exclusive?: boolean;
  sortOrder?: number;
  createdAt?: string | null;
}

export interface CosmeticsStateResponse {
  items: CosmeticItem[];
  owned?: string[];
  equipped?: Record<string, string | null>;
  renamePrice?: number;
  renameCurrency?: string;
  username?: string;
  coins?: number;
  diamonds?: number;
}

export interface DiamondPackagesResponse {
  packages: Array<{
    code?: string;
    name?: string;
    diamonds: number;
    priceCents?: number;
    priceBrl?: number;
  }>;
  shopEnabled: boolean;
  checkoutAvailable: boolean;
}

export interface DiamondOrder {
  id: number;
  diamonds: number;
  priceBrl: number;
  status: string;
  method?: string;
  createdAt?: string;
}

export interface DiamondCheckoutResponse {
  orderId?: number;
  initPoint?: string;
  sandboxInitPoint?: string;
  checkoutUrl?: string;
}

export interface PixTopupResponse {
  orderId: number;
  status: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  expiresAt?: string;
}

export interface EconomyHistoryItem {
  id: number;
  action: string;
  coins?: number;
  diamonds?: number;
  chips?: number;
  cardId?: number | null;
  packId?: number | null;
  quantity?: number;
  itemName?: string | null;
  rarity?: string | null;
  packQuantity?: number | null;
  createdAt: string;
}

export interface EconomyHistoryResponse {
  items: EconomyHistoryItem[];
  nextCursor?: number | null;
}

export function fetchShopPacks() {
  return apiClient.get<{ packs: ShopPack[] }>('/api/shop/packs', { cache: 'no-store' });
}

export function fetchShopFeatured() {
  return apiClient.get<{ data: ShopSingleCard[]; count: number }>('/api/shop/featured', {
    cache: 'no-store',
  });
}

export function openBoosterPack(packId: number, quantity: 1 | 10) {
  return apiClient.post<OpenPackResponse>(`/api/shop/packs/${packId}/open`, { quantity });
}

export function fetchShopStructures() {
  return apiClient.get<{ structures: ShopStructure[] }>('/api/shop/structures', {
    cache: 'no-store',
  });
}

export function buyStructureDeck(slug: string) {
  return apiClient.post<{ ok: boolean; message?: string }>(
    `/api/shop/structures/${encodeURIComponent(slug)}/buy`,
  );
}

export function fetchShopCatalog(params: {
  q: string;
  type: string;
  attribute: string;
  race: string;
  sort: string;
  level: string;
  offset: number;
  limit?: number;
}) {
  const qs = new URLSearchParams({
    q: params.q.trim(),
    type: params.type,
    attribute: params.attribute,
    race: params.race,
    sort: params.sort,
    level: params.level,
    offset: String(params.offset),
    limit: String(params.limit ?? 48),
  });
  return apiClient.get<{ data: ShopSingleCard[]; total: number; totalInGame?: number }>(
    `/api/shop/catalog?${qs.toString()}`,
    { cache: 'no-store' },
  );
}

/** Cotação atual de GET /api/shop/cards/:id/price (o servidor confere de novo na compra). */
export interface SingleCardPriceQuote {
  id: number;
  name: string;
  rarity: string;
  unitPrice: number;
  diamondUnitPrice: number;
  priceGold?: number;
  priceDiamonds?: number;
  wallet?: { coins?: number; diamonds?: number };
}

export function fetchSingleCardPrice(cardId: number) {
  return apiClient.get<SingleCardPriceQuote>(`/api/shop/cards/${cardId}/price`, {
    cache: 'no-store',
    // 404/409 (fora do catálogo ou venda desabilitada) são exibidos no próprio modal.
    silentError: true,
  });
}

export function buySingleCard(cardId: number, quantity: number, currency: 'gold' | 'diamonds') {
  return apiClient.post<{ ok: boolean; message?: string }>(`/api/shop/cards/${cardId}/buy`, {
    quantity,
    currency,
  });
}

export function sellSingleCard(cardId: number, rarity: string, quantity: number, currency: 'gold' | 'diamonds' = 'gold', expectedDiamonds?: number, requestKey?: string) {
  return apiClient.post<{ ok: boolean; message?: string; priceCoins?: number; priceDiamonds?: number }>(
    `/api/shop/cards/${cardId}/sell`,
    { rarity, quantity, currency, expectedDiamonds },
    requestKey ? {headers:{'X-Idempotency-Key':requestKey}} : undefined,
  );
}

export function fetchEconomyHistory(before?: number | null) {
  const qs = new URLSearchParams({ limit: '25' });
  if (before != null) qs.set('before', String(before));
  return apiClient.get<EconomyHistoryResponse>(`/api/shop/economy/history?${qs.toString()}`, {
    cache: 'no-store',
  });
}

export function fetchCosmeticsState() {
  return apiClient.get<CosmeticsStateResponse>('/api/cosmetics', { cache: 'no-store' });
}

export function buyCosmetic(key: string, currency: 'coins' | 'diamonds') {
  return apiClient.post<{ ok: boolean; message?: string }>('/api/cosmetics/buy', { key, currency });
}

export function equipCosmetic(key: string) {
  return apiClient.post<{ ok: boolean }>('/api/cosmetics/equip', { key });
}

export function unequipCosmetic(type: string) {
  return apiClient.post<{ ok: boolean }>('/api/cosmetics/unequip', { type });
}

export function renameNickname(username: string) {
  return apiClient.post<{ ok: boolean; username: string; message?: string }>('/api/cosmetics/rename', {
    username,
  });
}

export function fetchDiamondPackages() {
  return apiClient.get<DiamondPackagesResponse>('/api/diamond-topups/packages', {
    cache: 'no-store',
  });
}

export function fetchDiamondOrders() {
  return apiClient.get<{ orders: DiamondOrder[] }>('/api/diamond-topups/orders', {
    cache: 'no-store',
  });
}

export function createDiamondCheckout(diamonds: number) {
  return apiClient.post<DiamondCheckoutResponse>('/api/diamond-topups/checkout', { diamonds });
}

export function createPixTopup(diamonds: number, cpf?: string) {
  return apiClient.post<PixTopupResponse>('/api/diamond-topups/pix', {
    diamonds,
    cpf: cpf?.trim() || undefined,
  });
}

export function fetchDiamondPixDetails(orderId: number) {
  return apiClient.post<PixTopupResponse>(`/api/diamond-topups/pix/${orderId}/details`);
}

export function syncDiamondOrders() {
  return apiClient.post<{ ok: boolean; credited?: number }>('/api/diamond-topups/sync');
}
