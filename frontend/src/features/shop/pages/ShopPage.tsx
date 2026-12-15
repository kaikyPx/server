import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules } from '@/components/shared/banlist/useBanlistRules';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  RotateCcw,
  Search,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { GAME_ICONS } from '@/lib/gameIcons';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useSession } from '@/features/auth/hooks/useSession';
import { fetchHomeOverview } from '@/features/home/services/home.service';
import { fetchMyCollection, type GameCardItem } from '@/features/collection/services/collection.service';
import {
  buyCosmetic,
  buySingleCard,
  buyStructureDeck,
  equipCosmetic,
  fetchCosmeticsState,
  fetchEconomyHistory,
  fetchShopCatalog,
  fetchShopFeatured,
  fetchShopPacks,
  fetchShopStructures,
  openBoosterPack,
  renameNickname,
  sellSingleCard,
  unequipCosmetic,
  type CosmeticItem,
  type EconomyHistoryItem,
  type OpenedPackCard,
  type ShopPack,
  type ShopSingleCard,
  type ShopStructure,
} from '@/features/shop/services/shop.service';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { resolveCosmeticArt } from '@/components/shared/cosmetics/cosmeticArt';
import { PackOpeningModal } from '@/features/shop/components/PackOpeningModal';
import {
  BuyCosmeticModal,
  BuySingleCardModal,
  ConfirmPackBuyModal,
  ConfirmRenameModal,
  ConfirmStructureBuyModal,
  PackDetailsModal,
  SellSingleCardModal,
  StructureCardsModal,
} from '@/features/shop/components/ShopModals';
import { ShopCardFilters } from '@/features/shop/components/ShopCardFilters';
import { useSellableCards } from '@/features/shop/hooks/useSellableCards';
import {
  SHOP_CARD_ICONS,
  SHOP_SECTION_ICONS,
  ShopActionButton,
  ShopInlineIcon,
  getSpellTrapSubtypeIcon,
} from '@/features/shop/components/shopIcons';
import './ShopPage.css';

type ShopTab =
  | 'featured'
  | 'packs'
  | 'structures'
  | 'singles'
  | 'cosmetics'
  | 'sell'
  | 'history';

type CosmeticCategory = 'deckbox' | 'sleeve' | 'playmat' | 'color' | 'frame' | 'rename';

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
};

const RARITY_GOLD_PRICES: Record<string, number> = {
  common: 3000,
  rare: 8000,
  'super rare': 15000,
  'ultra rare': 25000,
  'secret rare': 35000,
};

const RARITY_DIAMOND_PRICES: Record<string, number> = { common: 30, rare: 80, 'super rare': 120, 'ultra rare': 180, 'secret rare': 250 };

const ECONOMY_ACTION_META: Record<
  string,
  { badge: string; fallbackTitle: string; tone: 'sale' | 'buy' | 'reward' | 'topup' | 'neutral' }
> = {
  single_card_sale: { badge: 'Venda', fallbackTitle: 'Carta vendida', tone: 'sale' },
  single_card_purchase: { badge: 'Compra', fallbackTitle: 'Carta avulsa', tone: 'buy' },
  pack_opening: { badge: 'Booster', fallbackTitle: 'Abertura de booster', tone: 'buy' },
  structure_deck_purchase: { badge: 'Deck Estrutural', fallbackTitle: 'Deck estrutural', tone: 'buy' },
  cosmetic_purchase: { badge: 'Cosmético', fallbackTitle: 'Item cosmético', tone: 'buy' },
  nickname_rename: { badge: 'Troca de Nome', fallbackTitle: 'Alteração de nickname', tone: 'buy' },
  mercadopago_diamond_topup: { badge: 'Recarga', fallbackTitle: 'Recarga de Diamantes', tone: 'topup' },
  daily_login_reward: { badge: 'Recompensa', fallbackTitle: 'Login diário', tone: 'reward' },
  mission_reward: { badge: 'Missão', fallbackTitle: 'Recompensa de missão', tone: 'reward' },
  duel_reward: { badge: 'Duelo', fallbackTitle: 'Recompensa de duelo', tone: 'reward' },
  tournament_entry_fee: { badge: 'Torneio', fallbackTitle: 'Taxa de inscrição', tone: 'buy' },
  tournament_entry_refund: { badge: 'Torneio', fallbackTitle: 'Reembolso de inscrição', tone: 'reward' },
  tournament_reward: { badge: 'Torneio', fallbackTitle: 'Premiação de torneio', tone: 'reward' },
  admin_resource_adjustment: { badge: 'Ajuste', fallbackTitle: 'Ajuste administrativo', tone: 'neutral' },
};

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHistoryDayLabel(dateKey: string, todayKey: string, yesterdayKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const formatted = dt.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (dateKey === todayKey) return `Hoje · ${formatted}`;
  if (dateKey === yesterdayKey) return `Ontem · ${formatted}`;
  return formatted;
}

const COSMETIC_CATEGORY_META: Record<CosmeticCategory, { name: string; description: string }> = {
  deckbox: { name: 'Deckbox', description: 'Caixas e identidades para seus decks.' },
  sleeve: { name: 'Sleeves', description: 'Versos personalizados para suas cartas.' },
  playmat: { name: 'Playmats', description: 'Cenários exclusivos para a arena.' },
  color: { name: 'Cores de Nicknames', description: 'Deixe seu nome com uma identidade única.' },
  frame: { name: 'Molduras', description: 'Molduras para o perfil e o avatar do duelista.' },
  rename: { name: 'Troca de Nome', description: 'Altere o nickname da sua conta com Diamantes.' },
};

const STRUCTURE_HERO_FALLBACKS: Record<string, string> = {
  'starter-deck-yugi': '/assets/structures/yugi.svg',
  'starter-deck-kaiba': '/assets/structures/kaiba.svg',
  'starter-deck-joey': '/assets/structures/joey.svg',
  'starter-deck-pegasus': '/assets/structures/pegasus.svg',
};

const PACK_THEMES = new Set([
  'legend-of-blue-eyes',
  'metal-raiders',
  'spell-ruler',
  'tournament-pack-1st-season',
  'tournament-pack-2nd-season',
  'tournament-pack-3rd-season',
]);

const SECTION_HERO_IMAGE_RE = /^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/;

function getCardThemeKey(card: { type?: string | null; attribute?: string | null }): string {
  const lowerType = String(card.type || '').toLowerCase();
  if (lowerType.includes('spell') || lowerType.includes('magia')) return 'spell';
  if (lowerType.includes('trap') || lowerType.includes('armadilha')) return 'trap';
  const attr = String(card.attribute || '').trim().toUpperCase();
  if (
    attr === 'EARTH' ||
    attr === 'WATER' ||
    attr === 'FIRE' ||
    attr === 'WIND' ||
    attr === 'LIGHT' ||
    attr === 'DARK' ||
    attr === 'DIVINE'
  ) {
    return attr.toLowerCase();
  }
  return 'default';
}

function getCardBadge(card: { rarity?: string | null; type?: string | null }) {
  const rarityKey = String(card.rarity || '').toLowerCase();
  if (rarityKey && RARITY_LABELS[rarityKey]) return RARITY_LABELS[rarityKey];
  if (card.rarity) return card.rarity;
  const lower = String(card.type || '').toLowerCase();
  if (lower.includes('spell') || lower.includes('magia')) return 'MAGIA';
  if (lower.includes('trap') || lower.includes('armadilha')) return 'ARMADILHA';
  if (lower.includes('fusion') || lower.includes('synchro') || lower.includes('xyz')) {
    return 'EXTRA DECK';
  }
  if (lower.includes('monster') || lower.includes('monstro')) return 'MONSTRO';
  return 'CARTA';
}

function splitHeadingAccent(title: string): [string, string] {
  const words = title.trim().split(/\s+/);
  const high = words.pop() || '';
  return [words.join(' '), high];
}

export default function ShopPage() {
  const banlistMap = useBanlistRules();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const cardNames = useCardNames();
  const { data: user } = useSession();
  const [tab, setTab] = useState<ShopTab>('featured');
  const packSessionCounterRef = useRef(0);

  // Modais
  const [openedPack, setOpenedPack] = useState<{
    sessionKey: number;
    pack: ShopPack;
    name: string;
    quantity: 1 | 10;
    cardsPerPack?: number;
    cards: OpenedPackCard[];
  } | null>(null);
  const [buyingCard, setBuyingCard] = useState<ShopSingleCard | null>(null);
  const [sellingEntry, setSellingEntry] = useState<{
    card: GameCardItem;
    rarity: string;
    ownedQty: number;
    variantMax: number;
    requiredCopies: number;
    unitSellPrice: number;
  } | null>(null);
  const [viewingPack, setViewingPack] = useState<ShopPack | null>(null);
  const [confirmingPack, setConfirmingPack] = useState<ShopPack | null>(null);
  const [viewingStructure, setViewingStructure] = useState<ShopStructure | null>(null);
  const [confirmingStructure, setConfirmingStructure] = useState<ShopStructure | null>(null);
  const [previewCosmetic, setPreviewCosmetic] = useState<CosmeticItem | null>(null);
  const [confirmingRename, setConfirmingRename] = useState<string | null>(null);

  // Cartas avulsas (todos os 5 filtros do legado)
  const [singleSearchInput, setSingleSearchInput] = useState('');
  const [singleQ, setSingleQ] = useState('');
  const [singleType, setSingleType] = useState('all');
  const [singleAttribute, setSingleAttribute] = useState('all');
  const [singleRace, setSingleRace] = useState('all');
  const [singleSort, setSingleSort] = useState('name');
  const [singleLevel, setSingleLevel] = useState('all');
  const [singlePage, setSinglePage] = useState(1);

  // Cosméticos (todos os filtros + paginação + troca de nome)
  const [cosmeticCategory, setCosmeticCategory] = useState<CosmeticCategory>('deckbox');
  const [cosmeticSearch, setCosmeticSearch] = useState('');
  const [cosmeticSort, setCosmeticSort] = useState<'recent' | 'price-asc' | 'price-desc' | 'name'>(
    'recent',
  );
  const [cosmeticStatus, setCosmeticStatus] = useState<
    'all' | 'available' | 'exclusive' | 'owned' | 'equipped'
  >('all');
  const [cosmeticMaxPrice, setCosmeticMaxPrice] = useState('');
  const [cosmeticPage, setCosmeticPage] = useState(1);
  const [renameInput, setRenameInput] = useState('');


  // Histórico financeiro (paginação incremental por cursor + agrupamento por data)
  const [historyItems, setHistoryItems] = useState<EconomyHistoryItem[]>([]);
  const [historyNextCursor, setHistoryNextCursor] = useState<number | null>(null);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const todayDateKey = useMemo(() => toLocalDateKey(new Date()), []);
  const yesterdayDateKey = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toLocalDateKey(d);
  }, []);
  const [openHistoryDays, setOpenHistoryDays] = useState<Record<string, boolean>>(() => ({
    [toLocalDateKey(new Date())]: true,
  }));

  // Section hero dinâmico (reaproveita cache do home overview)
  const overviewQuery = useQuery({
    queryKey: ['home', 'overview'],
    queryFn: fetchHomeOverview,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const lojaHero = useMemo(() => {
    const heroes = overviewQuery.data?.sectionHeroes ?? [];
    const custom = heroes.find(
      (item) =>
        item?.pageKey === 'loja' &&
        item.published === true &&
        typeof item.imageUrl === 'string' &&
        SECTION_HERO_IMAGE_RE.test(item.imageUrl),
    );
    return custom ?? null;
  }, [overviewQuery.data?.sectionHeroes]);

  // Queries da loja (disparadas sob demanda por aba)
  const featuredQuery = useQuery({
    queryKey: ['shop', 'featured'],
    queryFn: fetchShopFeatured,
    enabled: tab === 'featured',
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const packsQuery = useQuery({
    queryKey: ['shop', 'packs'],
    queryFn: fetchShopPacks,
    enabled: tab === 'packs',
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const structuresQuery = useQuery({
    queryKey: ['shop', 'structures'],
    queryFn: fetchShopStructures,
    enabled: tab === 'structures',
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const singlesQuery = useQuery({
    queryKey: [
      'shop',
      'singles',
      singleQ,
      singleType,
      singleAttribute,
      singleRace,
      singleSort,
      singleLevel,
      singlePage,
    ],
    queryFn: () =>
      fetchShopCatalog({
        q: singleQ,
        type: singleType,
        attribute: singleAttribute,
        race: singleRace,
        sort: singleSort,
        level: singleLevel,
        offset: (singlePage - 1) * 48,
        limit: 48,
      }),
    enabled: tab === 'singles',
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const cosmeticsQuery = useQuery({
    queryKey: queryKeys.shop.cosmetics,
    queryFn: fetchCosmeticsState,
    enabled: tab === 'cosmetics',
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const collectionQuery = useQuery({
    queryKey: queryKeys.collection.mine,
    queryFn: fetchMyCollection,
    enabled: tab === 'featured' || tab === 'singles' || tab === 'sell',
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const historyQuery = useQuery({
    queryKey: ['shop', 'economy-history'],
    queryFn: () => fetchEconomyHistory(null),
    enabled: tab === 'history',
    staleTime: CACHE_TIMES.REALTIME.staleTime,
  });

  useEffect(() => {
    if (historyQuery.data) {
      setHistoryItems(historyQuery.data.items ?? []);
      setHistoryNextCursor(historyQuery.data.nextCursor ?? null);
    }
  }, [historyQuery.data]);

  const featuredCards = featuredQuery.data?.data ?? [];

  const ownedByCardId = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of collectionQuery.data?.cards ?? []) {
      map.set(c.id, (map.get(c.id) ?? 0) + Number(c.quantity || 0));
    }
    return map;
  }, [collectionQuery.data?.cards]);

  const refreshWalletAndCollection = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
      qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
      qc.invalidateQueries({ queryKey: ['shop', 'economy-history'] }),
    ]);
  };

  // Mutations
  const openPackMutation = useMutation({
    mutationFn: ({ pack, quantity }: { pack: ShopPack; quantity: 1 | 10 }) =>
      openBoosterPack(pack.id, quantity),
    onSuccess: async (res, vars) => {
      setConfirmingPack(null);
      packSessionCounterRef.current += 1;
      setOpenedPack({
        sessionKey: packSessionCounterRef.current,
        pack: vars.pack,
        name: res.pack?.name || vars.pack.name,
        quantity: (res.pack?.quantity === 10 ? 10 : vars.quantity) as 1 | 10,
        cardsPerPack: res.pack?.cardsPerPack ?? vars.pack.cardsPerPack,
        cards: Array.isArray(res.rewards) ? res.rewards : [],
      });
      await refreshWalletAndCollection();
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível abrir o booster',
        description: err instanceof ApiError ? err.message : 'Verifique seu saldo.',
        variant: 'destructive',
      });
    },
  });

  const buyStructureMutation = useMutation({
    mutationFn: (slug: string) => buyStructureDeck(slug),
    onSuccess: async (res) => {
      setConfirmingStructure(null);
      await Promise.all([
        refreshWalletAndCollection(),
        qc.invalidateQueries({ queryKey: queryKeys.decks.mine }),
        qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics }),
      ]);
      toast({
        title: 'Deck estrutural adquirido!',
        description: res.message || 'Cartas e deck adicionados à sua conta.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Erro na compra',
        description: err instanceof ApiError ? err.message : 'Saldo insuficiente.',
        variant: 'destructive',
      });
    },
  });

  const buySingleMutation = useMutation({
    mutationFn: ({
      cardId,
      currency,
      quantity,
    }: {
      cardId: number;
      currency: 'gold' | 'diamonds';
      quantity: number;
    }) => buySingleCard(cardId, quantity, currency),
    onSuccess: async (res) => {
      setBuyingCard(null);
      await refreshWalletAndCollection();
      toast({
        title: 'Carta adquirida!',
        description: res.message || 'Adicionada à sua coleção.',
        variant: 'success',
      });
    },
    onError: (err, vars) => {
      // O preço pode ter mudado no servidor: refaz a cotação exibida no modal.
      void qc.invalidateQueries({ queryKey: queryKeys.shop.singlePrice(vars.cardId) });
      toast({
        title: 'Erro ao comprar carta',
        description: err instanceof ApiError ? err.message : 'Saldo insuficiente.',
        variant: 'destructive',
      });
    },
  });

  const sellCardMutation = useMutation({
    mutationFn: ({
      cardId,
      rarity,
      quantity, currency, expectedDiamonds, requestKey,
    }: {
      cardId: number;
      rarity: string;
      quantity: number;
      currency: 'gold' | 'diamonds';
      expectedDiamonds?: number;
      requestKey: string;
    }) => sellSingleCard(cardId, rarity, quantity, currency, expectedDiamonds, requestKey),
    onSuccess: async (res) => {
      setSellingEntry(null);
      await refreshWalletAndCollection();
      toast({
        title: 'Venda concluída!',
        description:
          res.message || `Venda concluída: +${Number(res.priceCoins || 0).toLocaleString('pt-BR')} Ouro.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      setSellingEntry(null);
      void qc.invalidateQueries({ queryKey: queryKeys.collection.mine });
      toast({
        title: 'Não foi possível vender',
        description: err instanceof ApiError ? err.message : 'Falha na venda.',
        variant: 'destructive',
      });
    },
  });

  const buyCosmeticMutation = useMutation({
    mutationFn: ({ key, currency }: { key: string; currency: 'coins' | 'diamonds' }) =>
      buyCosmetic(key, currency),
    onSuccess: async () => {
      setPreviewCosmetic(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics }),
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
      ]);
      toast({ title: 'Cosmético adquirido!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao comprar cosmético',
        description: err instanceof ApiError ? err.message : 'Falha na operação.',
        variant: 'destructive',
      });
    },
  });

  const equipCosmeticMutation = useMutation({
    mutationFn: (key: string) => equipCosmetic(key),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics });
      toast({ title: 'Cosmético equipado!', variant: 'success' });
    },
  });

  const unequipCosmeticMutation = useMutation({
    mutationFn: (type: string) => unequipCosmetic(type),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics });
      toast({ title: 'Visual padrão restaurado' });
    },
  });

  const renameMutation = useMutation({
    mutationFn: (username: string) => renameNickname(username),
    onSuccess: async (res) => {
      setRenameInput('');
      setConfirmingRename(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics }),
      ]);
      toast({
        title: 'Nickname atualizado!',
        description: `Seu novo nome de duelista é ${res.username}.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível alterar o nome',
        description: err instanceof ApiError ? err.message : 'Verifique os dados e seu saldo.',
        variant: 'destructive',
      });
    },
  });

  // Cosméticos filtrados + ordenados + paginados (igual ao legado)
  const ownedCosmeticsSet = useMemo(
    () => new Set(cosmeticsQuery.data?.owned ?? []),
    [cosmeticsQuery.data?.owned],
  );
  const equippedCosmeticsSet = useMemo(
    () => new Set(Object.values(cosmeticsQuery.data?.equipped ?? {}).filter(Boolean) as string[]),
    [cosmeticsQuery.data?.equipped],
  );

  const filteredCosmetics = useMemo(() => {
    if (cosmeticCategory === 'rename') return [];
    let items = (cosmeticsQuery.data?.items ?? []).filter(
      (i) => i && i.type === cosmeticCategory,
    );
    const q = cosmeticSearch.trim().toLowerCase();
    if (q) {
      items = items.filter((i) => String(i.name || '').toLowerCase().includes(q));
    }
    if (cosmeticStatus === 'available') {
      items = items.filter((i) => i.active !== false);
    } else if (cosmeticStatus === 'exclusive') {
      items = items.filter((i) => Boolean(i.exclusive));
    } else if (cosmeticStatus === 'owned') {
      items = items.filter((i) => ownedCosmeticsSet.has(i.key));
    } else if (cosmeticStatus === 'equipped') {
      items = items.filter((i) => equippedCosmeticsSet.has(i.key));
    }
    const maxP = cosmeticMaxPrice.trim() ? Number(cosmeticMaxPrice) : null;
    if (maxP != null && Number.isFinite(maxP) && maxP >= 0) {
      items = items.filter((i) => {
        const p = Number(i.priceCoins ?? i.price ?? 0);
        return !p || p <= maxP;
      });
    }
    const sorted = [...items];
    if (cosmeticSort === 'price-asc') {
      sorted.sort(
        (a, b) =>
          (Number(a.priceCoins ?? a.price ?? 0) || Number(a.priceDiamonds ?? 0)) -
            (Number(b.priceCoins ?? b.price ?? 0) || Number(b.priceDiamonds ?? 0)) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'),
      );
    } else if (cosmeticSort === 'price-desc') {
      sorted.sort(
        (a, b) =>
          (Number(b.priceCoins ?? b.price ?? 0) || Number(b.priceDiamonds ?? 0)) -
            (Number(a.priceCoins ?? a.price ?? 0) || Number(a.priceDiamonds ?? 0)) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'),
      );
    } else if (cosmeticSort === 'name') {
      sorted.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
    } else {
      sorted.sort(
        (a, b) =>
          (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0) ||
          Number(b.sortOrder || 0) - Number(a.sortOrder || 0) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'),
      );
    }
    return sorted;
  }, [
    cosmeticsQuery.data?.items,
    cosmeticCategory,
    cosmeticSearch,
    cosmeticStatus,
    cosmeticMaxPrice,
    cosmeticSort,
    ownedCosmeticsSet,
    equippedCosmeticsSet,
  ]);

  const cosmeticTotalPages = Math.max(1, Math.ceil(filteredCosmetics.length / 12));
  const safeCosmeticPage = Math.min(cosmeticPage, cosmeticTotalPages);
  const pagedCosmetics = filteredCosmetics.slice(
    (safeCosmeticPage - 1) * 12,
    safeCosmeticPage * 12,
  );

  // Cartas avulsas paginação
  const singlesTotal = singlesQuery.data?.total ?? 0;
  const singlesTotalPages = Math.max(1, Math.ceil(singlesTotal / 48));

  // Vender cartas
  // Só cartas com cópias livres (fora dos decks), com busca e os filtros de Cartas Avulsas.
  const sell = useSellableCards(collectionQuery.data?.cards);
  const sellableEntries = sell.entries;

  // Histórico agrupado por dia (data local)
  const historyDayGroups = useMemo(() => {
    const groups = new Map<string, EconomyHistoryItem[]>();
    for (const entry of historyItems) {
      const dt = new Date(entry.createdAt);
      const key = Number.isNaN(dt.getTime()) ? 'unknown' : toLocalDateKey(dt);
      const bucket = groups.get(key);
      if (bucket) bucket.push(entry);
      else groups.set(key, [entry]);
    }
    return Array.from(groups.entries()).map(([dateKey, items]) => ({
      dateKey,
      label:
        dateKey === 'unknown'
          ? 'Sem data'
          : formatHistoryDayLabel(dateKey, todayDateKey, yesterdayDateKey),
      items,
    }));
  }, [historyItems, todayDateKey, yesterdayDateKey]);

  const handleLoadMoreHistory = async () => {
    if (!historyNextCursor || historyLoadingMore) return;
    setHistoryLoadingMore(true);
    try {
      const res = await fetchEconomyHistory(historyNextCursor);
      setHistoryItems((prev) => [...prev, ...(res.items ?? [])]);
      setHistoryNextCursor(res.nextCursor ?? null);
    } catch (err) {
      toast({
        title: 'Falha ao carregar histórico',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setHistoryLoadingMore(false);
    }
  };

  const renderMarketCard = (card: ShopSingleCard) => {
    const rarityKey = String(card.rarity || 'common').toLowerCase();
    const lowerType = String(card.type || '').toLowerCase();
    const isMonster = lowerType.includes('monster') || lowerType.includes('monstro');
    const isSpell = lowerType.includes('spell') || lowerType.includes('magia');
    const isTrap = lowerType.includes('trap') || lowerType.includes('armadilha');
    const monsterKindLabel = isMonster
      ? lowerType.includes('normal')
        ? 'Normal'
        : lowerType.includes('effect') || lowerType.includes('efeito')
          ? 'Efeito'
          : lowerType.includes('fusion')
            ? 'Fusão'
            : lowerType.includes('ritual')
              ? 'Ritual'
              : 'Efeito'
      : null;
    const cardTheme = getCardThemeKey(card);
    const subtypeIcon = isSpell || isTrap ? getSpellTrapSubtypeIcon(card.race) : null;
    const monsterKindIcon =
      monsterKindLabel === 'Normal'
        ? SHOP_CARD_ICONS.normalMonster
        : monsterKindLabel
          ? SHOP_CARD_ICONS.effectMonster
          : null;
    const ownedCount = ownedByCardId.get(card.id) ?? 0;
    const goldPrice = Number(card.priceGold ?? RARITY_GOLD_PRICES[rarityKey] ?? 3000);
    const diamondPrice = Number(card.priceDiamonds ?? RARITY_DIAMOND_PRICES[rarityKey] ?? 30);

    return (
      <article key={card.id} className="market-card" data-card-theme={cardTheme}>
        <div className="market-card-top">
          <div className="market-card-side-tags market-card-side-tags--left">
            {isMonster ? (
              <>
                <span className="market-side-stat">
                  <small>ATK</small>
                  <b>{card.atk ?? '—'}</b>
                </span>
                <span className="market-side-stat">
                  <small>DEF</small>
                  <b>{card.def ?? '—'}</b>
                </span>
              </>
            ) : isSpell ? (
              <>
                <span className="market-card-tag market-card-tag--spell">
                  <ShopInlineIcon src={SHOP_CARD_ICONS.spell} />
                  <span>Spell</span>
                </span>
                {card.race ? (
                  <span className="market-card-type">
                    {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                    <span>{card.race}</span>
                  </span>
                ) : null}
              </>
            ) : isTrap ? (
              <>
                <span className="market-card-tag market-card-tag--trap">
                  <ShopInlineIcon src={SHOP_CARD_ICONS.trap} />
                  <span>Trap</span>
                </span>
                {card.race ? (
                  <span className="market-card-type">
                    {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                    <span>{card.race}</span>
                  </span>
                ) : null}
              </>
            ) : (
              <span className="market-card-type">{card.race || card.type || 'Carta'}</span>
            )}
          </div>

          <button
            type="button"
            className="market-card-art"
            aria-label={`Ver detalhes de ${cardNames.name(card)}`}
            title={`Ver detalhes de ${cardNames.name(card)}`}
            onClick={() => setBuyingCard(card)}
          >
            {card.imageUrl ? (
              <img
                src={card.imageUrl}
                alt={cardNames.name(card)}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="market-card-no-art">✧</span>
            )}
            <BanlistBadge status={banlistMap.get(card.id)?.status} />
            <span className={`market-card-rarity market-card-rarity--overlay rarity-${rarityKey.replace(/\s+/g, '-')}`}>
              {getCardBadge(card)}
            </span>
          </button>

          <div className="market-card-side-tags market-card-side-tags--right">
            <span className={`market-card-rarity rarity-${rarityKey.replace(/\s+/g, '-')}`}>
              {getCardBadge(card)}
            </span>
            {monsterKindLabel ? (
              <span className={`market-card-tag market-card-tag--kind-${monsterKindLabel.toLowerCase()}`}>
                {monsterKindIcon ? <ShopInlineIcon src={monsterKindIcon} /> : null}
                <span>{monsterKindLabel}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="market-card-copy">
          <h3 title={cardNames.name(card)} onClick={() => setBuyingCard(card)}>
            {cardNames.name(card)}
          </h3>
          <div className="market-card-stats">
            {isMonster ? (
              <>
                <span>
                  ATK <b>{card.atk ?? '—'}</b>
                </span>
                <span>
                  DEF <b>{card.def ?? '—'}</b>
                </span>
              </>
            ) : isSpell ? (
              <>
                <span className="market-card-tag market-card-tag--spell">
                  <ShopInlineIcon src={SHOP_CARD_ICONS.spell} />
                  <span>Spell</span>
                </span>
                {card.race ? (
                  <span className="market-card-type">
                    {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                    <span>{card.race}</span>
                  </span>
                ) : null}
              </>
            ) : isTrap ? (
              <>
                <span className="market-card-tag market-card-tag--trap">
                  <ShopInlineIcon src={SHOP_CARD_ICONS.trap} />
                  <span>Trap</span>
                </span>
                {card.race ? (
                  <span className="market-card-type">
                    {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                    <span>{card.race}</span>
                  </span>
                ) : null}
              </>
            ) : (
              <span className="market-card-type">{card.race || card.type || 'Carta'}</span>
            )}
          </div>
          <div className="market-card-stock">
            <span>NA COLEÇÃO</span>
            <strong>×{ownedCount}</strong>
          </div>
          <div className="market-card-buy-row">
            <div
              className="market-card-price market-card-price-dual"
              aria-label={`${goldPrice.toLocaleString('pt-BR')} Ouro ou ${diamondPrice.toLocaleString('pt-BR')} Diamantes`}
            >
              <span className="market-dual-price-gold">
                <img
                  className="md-price-icon"
                  src={GAME_ICONS.ouro}
                  alt=""
                  aria-hidden="true"
                />
                <span>{goldPrice.toLocaleString('pt-BR')}</span>
              </span>
              <span className="market-dual-price-sep" aria-hidden="true">
                /
              </span>
              <span className="market-dual-price-diamond">
                <img
                  className="md-price-icon"
                  src={GAME_ICONS.diamantes}
                  alt=""
                  aria-hidden="true"
                />
                <span>{diamondPrice.toLocaleString('pt-BR')}</span>
              </span>
            </div>
            <ShopActionButton
              variant="comprar"
              ariaLabel={`Comprar ${cardNames.name(card)}`}
              title="Escolher pagamento em Ouro ou Diamantes"
              onClick={() => setBuyingCard(card)}
            />
          </div>
        </div>
      </article>
    );
  };

  const [heroHeadingPrefix, heroHeadingAccent] = lojaHero?.title
    ? splitHeadingAccent(lojaHero.title)
    : ['Mercado de', 'Cartas'];

  return (
    <section
      className={`view active market-view md-shop-v2${tab === 'cosmetics' ? ' md-shop-cosmetics-mode' : ''}`}
      id="view-loja"
    >
      <div className="md-shop-hero-shell">
        <header className={`md-shop-header${lojaHero?.imageUrl ? ' has-cover' : ''}`}>
          {lojaHero?.imageUrl ? (
            <img
              className="md-section-cover-media"
              src={lojaHero.imageUrl}
              data-focus={
                lojaHero.imagePosition === 'left' || lojaHero.imagePosition === 'right'
                  ? lojaHero.imagePosition
                  : 'center'
              }
              alt=""
              aria-hidden="true"
              decoding="async"
            />
          ) : null}
          <div className="md-shop-header-copy">
            <h1>
              {heroHeadingPrefix ? `${heroHeadingPrefix} ` : ''}
              <span>{heroHeadingAccent}</span>
            </h1>
            <p className="md-shop-subtitle">
              {lojaHero?.description ||
                'Monte sua coleção, descubra boosters, decks estruturais e cosméticos exclusivos.'}
            </p>
          </div>
        </header>

        <nav className="md-shop-nav" aria-label="Categorias da loja" role="tablist">
          <div className="md-shop-nav-group">
            <button
              type="button"
              className={`md-shop-tab${tab === 'featured' ? ' active' : ''}`}
              data-shop-tab="featured"
              role="tab"
              aria-selected={tab === 'featured'}
              aria-controls="shop-page-featured"
              onClick={() => setTab('featured')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.featured}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Destaques</span>
            </button>
            <button
              type="button"
              className={`md-shop-tab${tab === 'packs' ? ' active' : ''}`}
              data-shop-tab="packs"
              role="tab"
              aria-selected={tab === 'packs'}
              aria-controls="shop-page-packs"
              onClick={() => setTab('packs')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.packs}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Packs</span>
            </button>
            <button
              type="button"
              className={`md-shop-tab${tab === 'structures' ? ' active' : ''}`}
              data-shop-tab="structures"
              role="tab"
              aria-selected={tab === 'structures'}
              aria-controls="shop-page-structures"
              onClick={() => setTab('structures')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.structures}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Decks Estruturais</span>
            </button>
            <button
              type="button"
              className={`md-shop-tab${tab === 'singles' ? ' active' : ''}`}
              data-shop-tab="singles"
              role="tab"
              aria-selected={tab === 'singles'}
              aria-controls="shop-page-singles"
              onClick={() => setTab('singles')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.singles}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Cartas Avulsas</span>
            </button>
            <button
              type="button"
              className={`md-shop-tab${tab === 'cosmetics' ? ' active' : ''}`}
              data-shop-tab="cosmetics"
              role="tab"
              aria-selected={tab === 'cosmetics'}
              aria-controls="shop-page-cosmetics"
              onClick={() => setTab('cosmetics')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.cosmetics}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Cosméticos</span>
            </button>
          </div>

          <div className="md-shop-nav-group md-shop-nav-group--secondary">
            <button
              type="button"
              className={`md-shop-tab md-shop-tab--secondary${tab === 'sell' ? ' active' : ''}`}
              data-shop-tab="sell"
              role="tab"
              aria-selected={tab === 'sell'}
              aria-controls="shop-page-sell"
              onClick={() => setTab('sell')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.sell}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Vender Cartas</span>
            </button>
            <button
              type="button"
              className={`md-shop-tab md-shop-tab--secondary${tab === 'history' ? ' active' : ''}`}
              data-shop-tab="history"
              role="tab"
              aria-selected={tab === 'history'}
              aria-controls="shop-page-history"
              onClick={() => setTab('history')}
            >
              <img
                className="md-shop-tab-icon"
                src={SHOP_SECTION_ICONS.history}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
              <span>Histórico</span>
            </button>
          </div>
        </nav>
      </div>

      <div className="market-pages">
        {/* 1. DESTAQUES */}
        {tab === 'featured' ? (
          <section className="market-page active" id="shop-page-featured" role="tabpanel">
            <section className="market-products-section">
              <div className="md-featured-hero-bar">
                <div className="md-featured-title-wrap">
                  <img
                    className="md-featured-title-icon"
                    src={SHOP_SECTION_ICONS.featured}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                  />
                  <h2 className="md-featured-title">Cartas em destaque</h2>
                </div>
                <button
                  className="md-featured-catalog-cta"
                  type="button"
                  onClick={() => setTab('singles')}
                >
                  <span>Ver catálogo completo</span>
                  <span className="md-featured-catalog-arrow" aria-hidden="true">
                    ↗
                  </span>
                </button>
              </div>
              <div id="shop-featured-cards" className="market-card-grid">
                {featuredQuery.isPending ? (
                  <div className="empty-state">
                    <div className="empty-glyph">◌</div>
                    <strong>Carregando cartas em destaque...</strong>
                  </div>
                ) : !featuredCards.length ? (
                  <div className="empty-state catalog-validation-empty">
                    <div className="empty-glyph">✦</div>
                    <strong>Nenhuma carta liberada</strong>
                    <p>
                      O catálogo está zerado nesta fase. A loja só exibirá cartas e boosters depois
                      que o lote for aprovado.
                    </p>
                  </div>
                ) : (
                  featuredCards.map((card) => renderMarketCard(card))
                )}
              </div>
            </section>

            <section className="market-promo-row">
              <article className="market-promo-card">
                <span className="market-promo-icon">▧</span>
                <div>
                  <small>ABRA UM PACOTE</small>
                  <strong>Surpresas a cada booster</strong>
                  <p>Receba cartas e veja a raridade de cada recompensa.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => setTab('packs')}
                >
                  Ver boosters →
                </button>
              </article>
              <article className="market-promo-card market-promo-gold">
                <span className="market-promo-icon">♜</span>
                <div>
                  <small>CONSTRUA SUA ESTRATÉGIA</small>
                  <strong>Monte seu próximo deck</strong>
                  <p>As cartas adquiridas entram diretamente na sua coleção.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => navigate('/decks')}
                >
                  Deck Lab →
                </button>
              </article>
            </section>
          </section>
        ) : null}

        {/* 2. PACKS */}
        {tab === 'packs' ? (
          <section className="market-page active" id="shop-page-packs" role="tabpanel">
            <div id="store-packs" className="store-packs-grid">
              {packsQuery.isPending ? (
                <div className="empty-state">
                  <div className="empty-glyph">◌</div>
                  <strong>Carregando packs...</strong>
                </div>
              ) : !(packsQuery.data?.packs?.length) ? (
                <div className="empty-state catalog-validation-empty">
                  <div className="empty-glyph">✦</div>
                  <strong>Boosters temporariamente fechados</strong>
                  <p>Os packs serão reabertos quando houver cartas aprovadas em seus catálogos.</p>
                </div>
              ) : (
                packsQuery.data.packs.map((pack) => {
                  const isChips = pack.priceCurrency === 'tournament_chips';
                  const unitPrice = Math.max(
                    0,
                    Number(isChips ? pack.priceTournamentChips : pack.priceCoins) || 0,
                  );
                  const currencyLabel = isChips ? 'Chips de Torneio' : 'Ouro';
                  const funds = Number(isChips ? user?.tournamentChips : user?.coins) || 0;
                  const canBuy = !openPackMutation.isPending && unitPrice > 0 && funds >= unitPrice;
                  const theme = PACK_THEMES.has(pack.slug) ? pack.slug : 'classic';

                  return (
                    <article
                      key={pack.id}
                      className="pack-vitrine-card"
                      data-pack-theme={theme}
                      aria-label={`Booster ${pack.name}`}
                    >
                      <div className="pack-vitrine-content">
                        <button
                          type="button"
                          className="pack-vitrine-art"
                          disabled={openPackMutation.isPending}
                          aria-label={`Ver detalhes e cartas do booster ${pack.name}`}
                          onClick={() => setViewingPack(pack)}
                        >
                          {pack.coverImage ? (
                            <img
                              className="pack-vitrine-cover"
                              src={pack.coverImage}
                              alt={`Capa do booster ${pack.name}`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span className="pack-vitrine-cover-fallback" aria-hidden="true">
                              𓂀<strong>METADUEL</strong>
                              <small>BOOSTER</small>
                            </span>
                          )}
                        </button>
                        <div className="pack-vitrine-copy">
                          <span className="pack-vitrine-edition">
                            {isChips ? 'EDIÇÃO DE TORNEIO' : 'BOOSTER CLÁSSICO'}
                          </span>
                          <h3 className="pack-vitrine-name">{pack.name}</h3>
                          <span className="pack-vitrine-count">
                            {Number(pack.cardsPerPack || 0).toLocaleString('pt-BR')} cartas por
                            pacote
                          </span>
                          <strong className="pack-vitrine-price">
                            <img
                              className="md-price-icon md-price-icon--lg"
                              src={isChips ? GAME_ICONS.chips : GAME_ICONS.ouro}
                              alt=""
                              aria-hidden="true"
                            />
                            <span>{unitPrice.toLocaleString('pt-BR')}</span>
                          </strong>
                        </div>
                      </div>
                      <div className="pack-vitrine-actions">
                        <button
                          type="button"
                          className="pack-vitrine-view pack-vitrine-info"
                          disabled={openPackMutation.isPending}
                          onClick={() => setViewingPack(pack)}
                        >
                          VER CARTAS <span aria-hidden="true">↗</span>
                        </button>
                        <ShopActionButton
                          variant="comprar"
                          className="pack-vitrine-buy-img"
                          loading={
                            openPackMutation.isPending &&
                            openPackMutation.variables?.pack.id === pack.id
                          }
                          disabled={!canBuy}
                          ariaLabel={
                            openPackMutation.isPending
                              ? 'Abrindo pack'
                              : canBuy
                                ? `Comprar 1 pack de ${pack.name}`
                                : 'Saldo insuficiente'
                          }
                          title={
                            openPackMutation.isPending
                              ? 'Abrindo…'
                              : canBuy
                                ? `Comprar 1 pack (${unitPrice.toLocaleString('pt-BR')} ${currencyLabel})`
                                : 'Saldo insuficiente'
                          }
                          onClick={() => setConfirmingPack(pack)}
                        />
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ) : null}

        {/* 4. DECKS ESTRUTURAIS */}
        {tab === 'structures' ? (
          <section className="market-page active" id="shop-page-structures" role="tabpanel">
            <div id="store-structures" className="structure-deck-grid">
              {structuresQuery.isPending ? (
                <div className="empty-state">
                  <div className="empty-glyph">♜</div>
                  <strong>Preparando os decks estruturais...</strong>
                </div>
              ) : !(structuresQuery.data?.structures?.length) ? (
                <div className="empty-state">
                  <div className="empty-glyph">♜</div>
                  <strong>Nenhum deck estrutural disponível</strong>
                  <p>
                    Os decks ficarão disponíveis quando o catálogo tiver cartas suficientes para
                    montar uma lista válida de 40 cartas.
                  </p>
                </div>
              ) : (
                structuresQuery.data.structures.map((deck) => {
                  const heroArt =
                    deck.coverImageUrl ||
                    STRUCTURE_HERO_FALLBACKS[deck.slug] ||
                    deck.coverImage ||
                    null;
                  const available = deck.available !== false;
                  const enough = (user?.coins ?? 0) >= Number(deck.priceCoins || 0);
                  const cardCount = Math.max(1, Number(deck.cardCount || deck.availableCards || 40));
                  const isYugiStarter = deck.slug === 'starter-deck-yugi';
                  const deckLabel = isYugiStarter ? 'DECK INICIAL' : 'DECK ESTRUTURAL';
                  const buyLabel = isYugiStarter
                    ? 'Comprar deck inicial ↗'
                    : 'Comprar deck estrutural ↗';
                  const availabilityNote = available
                    ? isYugiStarter
                      ? 'As 50 cartas da lista original entram na coleção e no Deck Lab.'
                      : 'As cartas entram na coleção e no Deck Lab.'
                    : `${isYugiStarter ? 'Lista original incompleta' : `Necessárias ${cardCount} cartas liberadas`} · catálogo disponível: ${Number(deck.availableCards || 0)}.`;
                  const bonusCosmetics = (deck.cosmetics ?? []).filter(
                    (c) =>
                      (c.type === 'deckbox' || c.type === 'sleeve') &&
                      typeof c.imageUrl === 'string' &&
                      c.imageUrl.length > 0,
                  );
                  const previewCards = (deck.previewCards ?? []).slice(0, 3);
                  const totalCardListCount =
                    deck.cards?.reduce((sum, c) => sum + Number(c.quantity || 1), 0) ||
                    deck.availableCards ||
                    0;

                  return (
                    <article
                      key={deck.id}
                      className={`structure-deck-card accent-${deck.accent || 'violet'}${available ? '' : ' structure-unavailable'}`}
                    >
                      <div className="structure-deck-art structure-deck-art--016120">
                        {heroArt ? (
                          <img
                            className="structure-deck-hero-image"
                            src={heroArt}
                            alt={`Capa de ${deck.name}`}
                            loading="lazy"
                          />
                        ) : (
                          <span className="structure-deck-emblem">{deck.emblem || '♜'}</span>
                        )}
                        <span className="structure-deck-edition">
                          {deckLabel} · {cardCount} CARTAS
                        </span>
                      </div>
                      <div className="structure-deck-body">
                        {bonusCosmetics.length > 0 ? (
                          <div className="structure-bonus-row">
                            <span className="structure-bonus-title">BRINDES EXCLUSIVOS</span>
                            {bonusCosmetics.map((item, idx) => (
                              <span key={item.key || idx} className="structure-bonus-item">
                                <img
                                  src={item.imageUrl || ''}
                                  alt={item.type === 'deckbox' ? 'Deckbox' : 'Verso de carta'}
                                  loading="lazy"
                                />
                                <small>{item.type === 'deckbox' ? 'DECKBOX' : 'VERSO'}</small>
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <span className="eyebrow">{deck.subtitle || 'PRONTO PARA JOGAR'}</span>
                        <h3>{deck.name}</h3>
                        <p>{deck.description || ''}</p>
                        {previewCards.length > 0 ? (
                          <div className="structure-preview-row">
                            {previewCards.map((pc, idx) => (
                              <span key={pc.id ?? idx} className="structure-mini-card">
                                {pc.imageUrl ? (
                                  <img
                                    src={pc.imageUrl}
                                    alt={pc.name}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <i>✦</i>
                                )}
                                <BanlistBadge status={banlistMap.get(Number(pc.id))?.status} />
                              </span>
                            ))}
                            <span className="structure-preview-count">
                              +{Math.max(0, cardCount - previewCards.length)}
                            </span>
                          </div>
                        ) : null}
                        <div className="structure-deck-meta">
                          <span>Inclui {cardCount} cartas</span>
                          <strong className="md-price-inline">
                            <img
                              className="md-price-icon"
                              src={GAME_ICONS.ouro}
                              alt=""
                              aria-hidden="true"
                            />
                            <span>{Number(deck.priceCoins).toLocaleString('pt-BR')}</span>
                          </strong>
                        </div>
                        <button
                          className="btn btn-outline btn-full structure-list-button"
                          type="button"
                          onClick={() => setViewingStructure(deck)}
                        >
                          Ver cartas incluídas <span>({totalCardListCount})</span>
                        </button>
                        <ShopActionButton
                          variant="comprar"
                          className="structure-buy-img"
                          loading={
                            buyStructureMutation.isPending &&
                            buyStructureMutation.variables === deck.slug
                          }
                          disabled={!available || !enough || buyStructureMutation.isPending}
                          ariaLabel={
                            !available
                              ? 'Catálogo em validação'
                              : !enough
                                ? 'Ouro insuficiente'
                                : buyLabel
                          }
                          title={
                            !available
                              ? 'Catálogo em validação'
                              : !enough
                                ? 'Ouro insuficiente'
                                : buyLabel
                          }
                          onClick={() => setConfirmingStructure(deck)}
                        />
                        <small className="structure-buy-note">{availabilityNote}</small>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
            <p className="store-structure-note">
              Decks estruturais são adquiridos com Ouro. As cartas avulsas aceitam Ouro ou
              Diamantes.
            </p>
          </section>
        ) : null}

        {/* 5. CARTAS AVULSAS */}
        {tab === 'singles' ? (
          <section className="market-page active" id="shop-page-singles" role="tabpanel">
            <section className="md-singles-toolbar" aria-label="Filtros de cartas avulsas">
              <form
                id="store-search-form"
                className="md-singles-search-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSinglePage(1);
                  setSingleQ(singleSearchInput.trim());
                }}
              >
                <div className="md-singles-search-box">
                  <Search className="md-singles-search-icon" size={15} aria-hidden="true" />
                  <input
                    id="store-card-query"
                    type="search"
                    maxLength={100}
                    placeholder="Buscar carta, arquétipo ou ID..."
                    autoComplete="off"
                    value={singleSearchInput}
                    onChange={(e) => setSingleSearchInput(e.target.value)}
                  />
                </div>
                <button className="md-singles-search-btn" type="submit">
                  Buscar
                </button>
              </form>

              <ShopCardFilters
                idPrefix="store"
                values={{
                  type: singleType,
                  attribute: singleAttribute,
                  race: singleRace,
                  level: singleLevel,
                  sort: singleSort,
                }}
                onChange={(key, val) => {
                  const setters = {
                    type: setSingleType,
                    attribute: setSingleAttribute,
                    race: setSingleRace,
                    level: setSingleLevel,
                    sort: setSingleSort,
                  };
                  setters[key](val);
                  setSinglePage(1);
                }}
                showReset={
                  Boolean(singleQ) ||
                  singleType !== 'all' ||
                  singleAttribute !== 'all' ||
                  singleRace !== 'all' ||
                  singleLevel !== 'all' ||
                  singleSort !== 'name'
                }
                onReset={() => {
                  setSingleSearchInput('');
                  setSingleQ('');
                  setSingleType('all');
                  setSingleAttribute('all');
                  setSingleRace('all');
                  setSingleLevel('all');
                  setSingleSort('name');
                  setSinglePage(1);
                }}
                countId="store-catalog-total"
                countLabel={
                  singlesQuery.isPending ? '…' : `${singlesTotal.toLocaleString('pt-BR')} cartas`
                }
              />
            </section>

            <div id="store-singles-results" className="market-card-grid store-singles-grid">
              {singlesQuery.isPending ? (
                <div className="empty-state">
                  <div className="empty-glyph">♢</div>
                  <strong>Carregando catálogo completo</strong>
                  <p>As cartas liberadas serão exibidas aqui.</p>
                </div>
              ) : !(singlesQuery.data?.data?.length) ? (
                <div className="empty-state">
                  <div className="empty-glyph">⌕</div>
                  <strong>Nenhuma carta encontrada</strong>
                  <p>Altere os filtros ou tente outra busca.</p>
                </div>
              ) : (
                singlesQuery.data.data.map((card) => renderMarketCard(card))
              )}
            </div>

            <div className="store-catalog-pagination">
              <span id="store-catalog-page-label">
                Página {singlePage} de {singlesTotalPages}
              </span>
              <div>
                <button
                  className="btn btn-outline btn-small"
                  id="store-catalog-prev"
                  type="button"
                  disabled={singlePage <= 1}
                  onClick={() => setSinglePage((p) => Math.max(1, p - 1))}
                >
                  ← Anterior
                </button>
                <button
                  className="btn btn-outline btn-small"
                  id="store-catalog-next"
                  type="button"
                  disabled={singlePage >= singlesTotalPages}
                  onClick={() => setSinglePage((p) => p + 1)}
                >
                  Próxima →
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {/* 6. COSMÉTICOS */}
        {tab === 'cosmetics' ? (
          <section className="market-page active" id="shop-page-cosmetics" role="tabpanel">
            <div className="md-cosmetics-hub">
              <div className="md-cosmetics-main">
                <nav
                  className="md-cosmetics-tabs"
                  role="tablist"
                  aria-label="Categorias de cosméticos"
                >
                  {(
                    [
                      ['deckbox', '▣', 'Deckbox'],
                      ['sleeve', '▥', 'Sleeves'],
                      ['playmat', '▱', 'Playmats'],
                      ['color', 'Aa', 'Cores de Nicknames'],
                      ['frame', '◈', 'Molduras'],
                      ['rename', '✎', 'Troca de Nome'],
                    ] as const
                  ).map(([cat, glyph, label]) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={cosmeticCategory === cat}
                      data-cosmetic-category={cat}
                      className={cosmeticCategory === cat ? 'is-active' : undefined}
                      onClick={() => {
                        setCosmeticCategory(cat);
                        setCosmeticPage(1);
                      }}
                    >
                      {glyph} <span>{label}</span>
                    </button>
                  ))}
                </nav>

                <section
                  className="md-cosmetics-catalog"
                  id="md-cosmetics-catalog"
                  aria-labelledby="md-cosmetics-category-name"
                  hidden={cosmeticCategory === 'rename'}
                >
                  <div className="md-cosmetics-catalog-heading">
                    <div>
                      <span className="md-cosmetics-eyebrow">ACERVO DE PERSONALIZAÇÃO</span>
                      <h3 id="md-cosmetics-category-name">
                        {COSMETIC_CATEGORY_META[cosmeticCategory].name}
                      </h3>
                      <p id="md-cosmetics-count" role="status">
                        {cosmeticsQuery.isPending
                          ? 'Carregando catálogo…'
                          : `${filteredCosmetics.length} produto(s) · ${COSMETIC_CATEGORY_META[cosmeticCategory].description}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-small"
                      id="md-cosmetics-refresh"
                      onClick={() => void qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics })}
                    >
                      ↻ Atualizar
                    </button>
                  </div>

                  <div className="md-cosmetics-controls">
                    <label className="md-cosmetics-search">
                      <span>Buscar cosmético</span>
                      <input
                        id="md-cosmetics-search"
                        className="form-control"
                        type="search"
                        placeholder="Nome do item..."
                        maxLength={100}
                        autoComplete="off"
                        value={cosmeticSearch}
                        onChange={(e) => {
                          setCosmeticSearch(e.target.value);
                          setCosmeticPage(1);
                        }}
                      />
                    </label>
                    <label>
                      <span>Ordenar</span>
                      <select
                        id="md-cosmetics-sort"
                        className="form-control"
                        value={cosmeticSort}
                        onChange={(e) => {
                          setCosmeticSort(
                            e.target.value as 'recent' | 'price-asc' | 'price-desc' | 'name',
                          );
                          setCosmeticPage(1);
                        }}
                      >
                        <option value="recent">Mais recentes</option>
                        <option value="price-asc">Menor preço</option>
                        <option value="price-desc">Maior preço</option>
                        <option value="name">Nome A–Z</option>
                      </select>
                    </label>
                    <label>
                      <span>Exibir</span>
                      <select
                        id="md-cosmetics-status"
                        className="form-control"
                        value={cosmeticStatus}
                        onChange={(e) => {
                          setCosmeticStatus(
                            e.target.value as
                              | 'all'
                              | 'available'
                              | 'exclusive'
                              | 'owned'
                              | 'equipped',
                          );
                          setCosmeticPage(1);
                        }}
                      >
                        <option value="all">Todos disponíveis</option>
                        <option value="available">À venda</option>
                        <option value="exclusive">Exclusivos</option>
                        <option value="owned">Adquiridos</option>
                        <option value="equipped">Equipados</option>
                      </select>
                    </label>
                    <label>
                      <span>Preço máximo (Ouro)</span>
                      <input
                        id="md-cosmetics-maxprice"
                        className="form-control"
                        type="number"
                        min={0}
                        max={10000000}
                        step={100}
                        placeholder="Sem limite"
                        value={cosmeticMaxPrice}
                        onChange={(e) => {
                          setCosmeticMaxPrice(e.target.value);
                          setCosmeticPage(1);
                        }}
                      />
                    </label>
                  </div>

                  <div className="md-cosmetics-grid" id="md-cosmetics-grid" aria-live="polite">
                    {cosmeticsQuery.isPending ? (
                      <div className="md-cosmetics-empty">Carregando cosméticos…</div>
                    ) : !pagedCosmetics.length ? (
                      <div className="md-cosmetics-empty">
                        Nenhum item encontrado nesta categoria. Experimente limpar os filtros.
                      </div>
                    ) : (
                      pagedCosmetics.map((item) => {
                        const owned = ownedCosmeticsSet.has(item.key);
                        const isEquipped = equippedCosmeticsSet.has(item.key);
                        const itemCoins = Number(item.priceCoins ?? item.price ?? 0);
                        const itemDiamonds = Number(item.priceDiamonds ?? 0);
                        const artUrl = resolveCosmeticArt(item);
                        return (
                          <article
                            key={item.key}
                            className={`md-cosmetic-card md-preview-${item.key}`}
                          >
                            <div
                              className="md-cosmetics-item-art"
                              role="button"
                              tabIndex={0}
                              aria-label={`Ver detalhes de ${item.name}`}
                              onClick={() => setPreviewCosmetic(item)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setPreviewCosmetic(item);
                                }
                              }}
                            >
                              {artUrl ? (
                                <img src={artUrl} alt={item.name} loading="lazy" />
                              ) : (
                                <span className="md-cosmetics-symbol" aria-hidden="true">
                                  {item.type === 'color' ? 'Aa' : '✧'}
                                </span>
                              )}
                            </div>
                            <div className="md-cosmetics-pills">
                              {item.exclusive ? (
                                <span className="md-cosmetics-pill is-exclusive">✦ Exclusivo</span>
                              ) : null}
                              {isEquipped ? (
                                <span className="md-cosmetics-pill is-equipped">✓ Equipado</span>
                              ) : owned ? (
                                <span className="md-cosmetics-pill is-owned">✓ Adquirido</span>
                              ) : null}
                              {item.active === false ? (
                                <span className="md-cosmetics-pill">Fora de venda</span>
                              ) : null}
                            </div>
                            <h4 onClick={() => setPreviewCosmetic(item)}>{item.name}</h4>
                            <div className="md-cosmetics-price">
                              {itemCoins > 0 ? (
                                <span className="md-price-inline">
                                  <img
                                    className="md-price-icon"
                                    src={GAME_ICONS.ouro}
                                    alt=""
                                    aria-hidden="true"
                                  />
                                  <span>{itemCoins.toLocaleString('pt-BR')}</span>
                                </span>
                              ) : null}
                              {itemCoins > 0 && itemDiamonds > 0 ? (
                                <span className="market-dual-price-sep" aria-hidden="true">
                                  /
                                </span>
                              ) : null}
                              {itemDiamonds > 0 ? (
                                <span className="md-price-inline">
                                  <img
                                    className="md-price-icon"
                                    src={GAME_ICONS.diamantes}
                                    alt=""
                                    aria-hidden="true"
                                  />
                                  <span>{itemDiamonds.toLocaleString('pt-BR')}</span>
                                </span>
                              ) : null}
                              {itemCoins <= 0 && itemDiamonds <= 0 ? (
                                <span>Não está à venda</span>
                              ) : null}
                            </div>
                            <div className="md-cosmetics-actions">
                              {owned ? (
                                isEquipped ? (
                                  <ShopActionButton
                                    variant="desequipar"
                                    loading={
                                      unequipCosmeticMutation.isPending &&
                                      unequipCosmeticMutation.variables === item.type
                                    }
                                    disabled={unequipCosmeticMutation.isPending}
                                    ariaLabel={`Desequipar ${item.name}`}
                                    onClick={() => unequipCosmeticMutation.mutate(item.type)}
                                  />
                                ) : (
                                  <ShopActionButton
                                    variant="equipar"
                                    loading={
                                      equipCosmeticMutation.isPending &&
                                      equipCosmeticMutation.variables === item.key
                                    }
                                    disabled={equipCosmeticMutation.isPending}
                                    ariaLabel={`Equipar ${item.name}`}
                                    onClick={() => equipCosmeticMutation.mutate(item.key)}
                                  />
                                )
                              ) : item.active !== false && (itemCoins > 0 || itemDiamonds > 0) ? (
                                <ShopActionButton
                                  variant="comprar"
                                  ariaLabel={`Comprar ${item.name}`}
                                  title="Abrir confirmação de compra"
                                  onClick={() => setPreviewCosmetic(item)}
                                />
                              ) : (
                                <span className="md-cosmetics-unavailable">
                                  Item exclusivo ou retirado
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>

                  <nav className="md-cosmetics-pagination" aria-label="Páginas de cosméticos">
                    <button
                      type="button"
                      className="btn btn-outline"
                      id="md-cosmetics-prev"
                      disabled={safeCosmeticPage <= 1}
                      onClick={() => setCosmeticPage((p) => Math.max(1, p - 1))}
                    >
                      ‹ Anterior
                    </button>
                    <span id="md-cosmetics-page" aria-live="polite">
                      Página {safeCosmeticPage} de {cosmeticTotalPages}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline"
                      id="md-cosmetics-next"
                      disabled={safeCosmeticPage >= cosmeticTotalPages}
                      onClick={() => setCosmeticPage((p) => Math.min(cosmeticTotalPages, p + 1))}
                    >
                      Próxima ›
                    </button>
                  </nav>
                </section>

                <section
                  className="md-cosmetics-rename-section"
                  id="md-cosmetics-rename-section"
                  aria-labelledby="md-cosmetics-rename-title"
                  hidden={cosmeticCategory !== 'rename'}
                >
                  <header className="md-cosmetics-catalog-heading">
                    <div>
                      <span className="md-cosmetics-eyebrow">PERSONALIZAÇÃO DE CONTA</span>
                      <h3 id="md-cosmetics-rename-title">Troca de Nome</h3>
                      <p>Escolha um novo nickname para seu duelista.</p>
                    </div>
                  </header>
                  <form
                    className="md-rename-form panel"
                    id="md-rename-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = renameInput.trim();
                      if (!clean) return;
                      setConfirmingRename(clean);
                    }}
                  >
                    <div>
                      <h3>Alterar Nickname</h3>
                      <p>
                        A troca de nome é paga com Diamantes. Confira o valor e confirme sua escolha
                        antes de prosseguir. A cor do nickname pode ser adquirida e equipada
                        separadamente na categoria Cores de Nicknames.
                      </p>
                    </div>
                    <label htmlFor="md-rename-input">
                      Nome novo{' '}
                      <input
                        className="form-control"
                        id="md-rename-input"
                        minLength={2}
                        maxLength={32}
                        pattern="(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)"
                        title="Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos."
                        autoComplete="off"
                        required
                        value={renameInput}
                        onChange={(e) => setRenameInput(e.target.value)}
                      />
                    </label>
                    <button
                      className="btn btn-primary md-rename-submit-btn"
                      type="submit"
                      id="md-rename-button"
                      disabled={renameMutation.isPending || cosmeticsQuery.isPending}
                    >
                      {renameMutation.isPending ? (
                        'Alterando…'
                      ) : cosmeticsQuery.data?.renamePrice != null ? (
                        <span className="md-price-inline">
                          <span>Alterar nome ·</span>
                          <img
                            className="md-price-icon"
                            src={GAME_ICONS.diamantes}
                            alt=""
                            aria-hidden="true"
                          />
                          <span>
                            {Number(cosmeticsQuery.data.renamePrice).toLocaleString('pt-BR')}
                          </span>
                        </span>
                      ) : (
                        'Consultar valor da troca'
                      )}
                    </button>
                  </form>
                </section>
              </div>
            </div>
          </section>
        ) : null}

        {/* 7. VENDER CARTAS (mesmo padrão visual de Cartas Avulsas) */}
        {tab === 'sell' ? (
          <section className="market-page active temple-sell-page" id="shop-page-sell" role="tabpanel">
            <section className="md-singles-toolbar" aria-label="Filtros de venda">
              <form
                className="md-singles-search-form"
                onSubmit={(e) => e.preventDefault()}
              >
                <div className="md-singles-search-box">
                  <Search className="md-singles-search-icon" size={15} aria-hidden="true" />
                  <input
                    id="store-sell-query"
                    type="search"
                    maxLength={100}
                    placeholder="Buscar carta, arquétipo ou ID..."
                    autoComplete="off"
                    value={sell.search}
                    onChange={(e) => sell.setSearch(e.target.value)}
                  />
                </div>
              </form>

              <ShopCardFilters
                idPrefix="store-sell"
                values={sell.filters}
                onChange={sell.setFilter}
                showReset={sell.isFiltered}
                onReset={sell.resetFilters}
                countLabel={
                  collectionQuery.isPending
                    ? '…'
                    : `${sellableEntries.length.toLocaleString('pt-BR')} cartas`
                }
              >
                <span className="md-sell-rate-pill">
                  <span>Venda por 10% em</span>
                  <img className="md-price-icon" src={GAME_ICONS.ouro} alt="" aria-hidden="true" />
                  <strong>Ouro</strong>
                </span>
                <span className="md-sell-rate-pill"><img className="md-price-icon" src={GAME_ICONS.diamantes} alt="" />50% em Diamantes (compras em Diamantes)</span>
                <button
                  className="md-singles-reset-btn md-sell-refresh-btn"
                  type="button"
                  id="refresh-sell-cards"
                  onClick={() => void qc.invalidateQueries({ queryKey: queryKeys.collection.mine })}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Atualizar</span>
                </button>
              </ShopCardFilters>
            </section>

            <div id="store-sell-results" className="market-card-grid store-singles-grid">
              {collectionQuery.isPending ? (
                <div className="empty-state">
                  <div className="empty-glyph">◈</div>
                  <strong>Carregando suas cartas...</strong>
                </div>
              ) : !sellableEntries.length ? (
                <div className="empty-state">
                  <div className="empty-glyph">◈</div>
                  <strong>
                    {sell.isFiltered
                      ? 'Nenhuma carta encontrada com estes filtros'
                      : 'Você não tem cartas disponíveis para vender'}
                  </strong>
                  <p>
                    {sell.isFiltered
                      ? 'Ajuste a busca ou limpe os filtros.'
                      : 'Cópias reservadas nos seus decks ficam protegidas e não aparecem aqui. Compre cartas ou abra boosters para ampliar a sua coleção.'}
                  </p>
                  {sell.isFiltered ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-small"
                      onClick={sell.resetFilters}
                    >
                      Limpar filtros
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline btn-small"
                      onClick={() => setTab('singles')}
                    >
                      Comprar cartas ↗
                    </button>
                  )}
                </div>
              ) : (
                sellableEntries.map((entry) => {
                  const { card, rarity, variantMax, requiredCopies } = entry;
                  const qty = entry.ownedQty;
                  const unitSell = entry.unitSellPrice;
                  const entryKey = `${card.id}-${rarity}`;
                  const variantAvailable = variantMax > 0;

                  const lowerType = String(card.type || '').toLowerCase();
                  const isMonster = lowerType.includes('monster') || lowerType.includes('monstro');
                  const isSpell = lowerType.includes('spell') || lowerType.includes('magia');
                  const isTrap = lowerType.includes('trap') || lowerType.includes('armadilha');
                  const monsterKindLabel = isMonster
                    ? lowerType.includes('normal')
                      ? 'Normal'
                      : lowerType.includes('effect') || lowerType.includes('efeito')
                        ? 'Efeito'
                        : lowerType.includes('fusion')
                          ? 'Fusão'
                          : lowerType.includes('ritual')
                            ? 'Ritual'
                            : 'Efeito'
                    : null;
                  const cardTheme = getCardThemeKey(card);
                  const subtypeIcon = isSpell || isTrap ? getSpellTrapSubtypeIcon(card.race) : null;
                  const monsterKindIcon =
                    monsterKindLabel === 'Normal'
                      ? SHOP_CARD_ICONS.normalMonster
                      : monsterKindLabel
                        ? SHOP_CARD_ICONS.effectMonster
                        : null;

                  const openSellModal = () =>
                    setSellingEntry({
                      card,
                      rarity,
                      ownedQty: qty,
                      variantMax,
                      requiredCopies,
                      unitSellPrice: unitSell,
                    });

                  return (
                    <article
                      key={entryKey}
                      className={`market-card${variantAvailable ? '' : ' temple-sell-blocked'}`}
                      data-card-theme={cardTheme}
                      data-sell-entry={entryKey}
                    >
                      <div className="market-card-top">
                        <div className="market-card-side-tags market-card-side-tags--left">
                          {isMonster ? (
                            <>
                              <span className="market-side-stat">
                                <small>ATK</small>
                                <b>{card.atk ?? '—'}</b>
                              </span>
                              <span className="market-side-stat">
                                <small>DEF</small>
                                <b>{card.def ?? '—'}</b>
                              </span>
                            </>
                          ) : isSpell ? (
                            <>
                              <span className="market-card-tag market-card-tag--spell">
                                <ShopInlineIcon src={SHOP_CARD_ICONS.spell} />
                                <span>Spell</span>
                              </span>
                              {card.race ? (
                                <span className="market-card-type">
                                  {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                                  <span>{card.race}</span>
                                </span>
                              ) : null}
                            </>
                          ) : isTrap ? (
                            <>
                              <span className="market-card-tag market-card-tag--trap">
                                <ShopInlineIcon src={SHOP_CARD_ICONS.trap} />
                                <span>Trap</span>
                              </span>
                              {card.race ? (
                                <span className="market-card-type">
                                  {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                                  <span>{card.race}</span>
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="market-card-type">
                              {card.race || card.type || 'Carta'}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          className="market-card-art"
                          aria-label={`Vender ${cardNames.name(card)}`}
                          title={`Vender ${cardNames.name(card)}`}
                          onClick={openSellModal}
                        >
                          {card.imageUrl ? (
                            <img
                              src={card.imageUrl}
                              alt={cardNames.name(card)}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span className="market-card-no-art">✧</span>
                          )}
                          <BanlistBadge status={banlistMap.get(card.id)?.status} />
                          <span
                            className={`market-card-rarity market-card-rarity--overlay rarity-${rarity.replace(/\s+/g, '-')}`}
                          >
                            {RARITY_LABELS[rarity] || card.rarity || getCardBadge(card)}
                          </span>
                        </button>

                        <div className="market-card-side-tags market-card-side-tags--right">
                          <span
                            className={`market-card-rarity rarity-${rarity.replace(/\s+/g, '-')}`}
                          >
                            {RARITY_LABELS[rarity] || card.rarity || getCardBadge(card)}
                          </span>
                          {monsterKindLabel ? (
                            <span
                              className={`market-card-tag market-card-tag--kind-${monsterKindLabel.toLowerCase()}`}
                            >
                              {monsterKindIcon ? <ShopInlineIcon src={monsterKindIcon} /> : null}
                              <span>{monsterKindLabel}</span>
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="market-card-copy">
                        <h3 title={cardNames.name(card)} onClick={openSellModal}>
                          {cardNames.name(card)}
                        </h3>
                        <div className="market-card-stats">
                          {isMonster ? (
                            <>
                              <span>
                                ATK <b>{card.atk ?? '—'}</b>
                              </span>
                              <span>
                                DEF <b>{card.def ?? '—'}</b>
                              </span>
                            </>
                          ) : isSpell ? (
                            <>
                              <span className="market-card-tag market-card-tag--spell">
                                <ShopInlineIcon src={SHOP_CARD_ICONS.spell} />
                                <span>Spell</span>
                              </span>
                              {card.race ? (
                                <span className="market-card-type">
                                  {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                                  <span>{card.race}</span>
                                </span>
                              ) : null}
                            </>
                          ) : isTrap ? (
                            <>
                              <span className="market-card-tag market-card-tag--trap">
                                <ShopInlineIcon src={SHOP_CARD_ICONS.trap} />
                                <span>Trap</span>
                              </span>
                              {card.race ? (
                                <span className="market-card-type">
                                  {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                                  <span>{card.race}</span>
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="market-card-type">
                              {card.race || card.type || 'Carta'}
                            </span>
                          )}
                        </div>
                        <div className="market-card-stock">
                          <span>
                            {variantAvailable ? `VENDÁVEIS ×${variantMax}` : 'EM DECK'}
                          </span>
                          <strong>×{qty}</strong>
                        </div>
                        <div className="market-card-buy-row">
                          <div
                            className="market-card-price market-card-price-dual"
                            aria-label={`Recebe ${unitSell.toLocaleString('pt-BR')} Ouro por cópia`}
                          >
                            <span className="market-dual-price-gold">
                              <img
                                className="md-price-icon"
                                src={GAME_ICONS.ouro}
                                alt=""
                                aria-hidden="true"
                              />
                              <span>{unitSell.toLocaleString('pt-BR')}</span>
                            </span>
                            {Math.min(variantMax, (card.diamondResaleLots ?? []).reduce((n,lot)=>n+lot.quantity,0))>0 && (card.diamondResaleLots ?? []).some(lot=>lot.unitPrice>0) ? <span className="market-dual-price-diamond" title="Cópias elegíveis para venda em Diamantes"><img className="md-price-icon" src={GAME_ICONS.diamantes} alt="Diamantes" /> ×{Math.min(variantMax,(card.diamondResaleLots ?? []).reduce((n,lot)=>n+lot.quantity,0))}</span> : null}
                          </div>
                          <ShopActionButton
                            variant="vender"
                            ariaLabel={`Vender ${cardNames.name(card)}`}
                            title={
                              variantAvailable
                                ? 'Escolher quantidade e confirmar venda'
                                : `Reservada em decks (${requiredCopies} cópia(s))`
                            }
                            loading={
                              sellCardMutation.isPending &&
                              sellCardMutation.variables?.cardId === card.id
                            }
                            disabled={!variantAvailable || sellCardMutation.isPending}
                            onClick={openSellModal}
                          />
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ) : null}

        {/* 8. HISTÓRICO (agrupado por data com dropdown: hoje aberto, demais fechados) */}
        {tab === 'history' ? (
          <section
            className="market-page active"
            id="shop-page-history"
            role="tabpanel"
            aria-label="Histórico financeiro"
          >
            <div className="market-section-heading">
              <div>
                <div className="eyebrow">CARTEIRA · MOVIMENTAÇÕES</div>
                <h2>Meu histórico financeiro</h2>
                <p>
                  Compras, vendas, recargas e recompensas organizadas por data. Somente suas
                  movimentações são exibidas.
                </p>
              </div>
            </div>

            <div className="md-economy-history" id="shop-economy-history" aria-live="polite">
              {historyQuery.isPending ? (
                <div className="md-history-empty">Carregando movimentações…</div>
              ) : historyQuery.isError ? (
                <div className="md-history-empty">
                  Falha ao carregar histórico:{' '}
                  {historyQuery.error instanceof ApiError
                    ? historyQuery.error.message
                    : 'erro inesperado'}
                </div>
              ) : !historyDayGroups.length ? (
                <div className="md-history-empty">Ainda não há movimentações registradas.</div>
              ) : (
                historyDayGroups.map((group) => {
                  const isOpen = Boolean(openHistoryDays[group.dateKey]);
                  return (
                    <div
                      key={group.dateKey}
                      className={`md-history-day-group${isOpen ? ' is-open' : ''}`}
                    >
                      <button
                        type="button"
                        className="md-history-day-trigger"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setOpenHistoryDays((prev) => ({
                            ...prev,
                            [group.dateKey]: !prev[group.dateKey],
                          }))
                        }
                      >
                        <span className="md-history-day-title">{group.label}</span>
                        <span className="md-history-day-right">
                          <span className="md-history-day-count">
                            {group.items.length}{' '}
                            {group.items.length === 1 ? 'registro' : 'registros'}
                          </span>
                          <ChevronDown className="md-history-day-chevron" size={16} aria-hidden="true" />
                        </span>
                      </button>

                      {isOpen ? (
                        <div className="md-history-day-list">
                          {group.items.map((entry) => {
                            const meta = ECONOMY_ACTION_META[entry.action] ?? {
                              badge: entry.action.replaceAll('_', ' '),
                              fallbackTitle: entry.action.replaceAll('_', ' '),
                              tone: 'neutral' as const,
                            };
                            const dt = new Date(entry.createdAt);
                            const timeLabel = Number.isNaN(dt.getTime())
                              ? ''
                              : dt.toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                            const rarityText = entry.rarity
                              ? RARITY_LABELS[entry.rarity.toLowerCase()] || entry.rarity
                              : null;
                            const qtyCount =
                              entry.action === 'pack_opening' && entry.packQuantity
                                ? entry.packQuantity
                                : entry.quantity && entry.quantity > 1
                                  ? entry.quantity
                                  : null;
                            const displayName = entry.itemName || meta.fallbackTitle;
                            const subParts = [
                              rarityText,
                              qtyCount ? `×${qtyCount}` : null,
                              timeLabel || null,
                            ].filter(Boolean);

                            const currencies = (
                              [
                                { amount: Number(entry.coins || 0), icon: GAME_ICONS.ouro, label: 'Ouro' },
                                { amount: Number(entry.diamonds || 0), icon: GAME_ICONS.diamantes, label: 'Diamantes' },
                                { amount: Number(entry.chips || 0), icon: GAME_ICONS.chips, label: 'Chips' },
                              ] as const
                            ).filter((c) => c.amount !== 0);

                            return (
                              <div key={entry.id} className="md-economy-entry">
                                <div className="md-history-entry-left">
                                  <span className={`md-history-badge md-history-badge--${meta.tone}`}>
                                    {meta.badge}
                                  </span>
                                  <div className="md-history-entry-info">
                                    <strong>{displayName}</strong>
                                    {subParts.length > 0 ? (
                                      <small>{subParts.join(' · ')}</small>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="md-history-entry-values">
                                  {currencies.length > 0 ? (
                                    currencies.map((c) => (
                                      <span
                                        key={c.label}
                                        className={`md-history-amount ${c.amount > 0 ? 'is-positive' : 'is-negative'}`}
                                        aria-label={`${c.amount > 0 ? '+' : ''}${c.amount.toLocaleString('pt-BR')} ${c.label}`}
                                      >
                                        <span>
                                          {c.amount > 0 ? '+' : ''}
                                          {c.amount.toLocaleString('pt-BR')}
                                        </span>
                                        <img
                                          className="md-price-icon"
                                          src={c.icon}
                                          alt=""
                                          aria-hidden="true"
                                        />
                                      </span>
                                    ))
                                  ) : (
                                    <span className="md-history-amount is-neutral">—</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              className="btn btn-outline"
              id="shop-economy-more"
              hidden={!historyNextCursor}
              disabled={historyLoadingMore}
              onClick={() => void handleLoadMoreHistory()}
            >
              {historyLoadingMore ? 'Carregando…' : 'Carregar movimentações anteriores'}
            </button>
          </section>
        ) : null}
      </div>

      {/* Modais */}
      <BuySingleCardModal
        card={buyingCard}
        ownedCount={buyingCard ? ownedByCardId.get(buyingCard.id) ?? 0 : 0}
        walletCoins={Number(user?.coins ?? 0)}
        walletDiamonds={Number(user?.diamonds ?? 0)}
        isPending={buySingleMutation.isPending}
        onBuy={(cardId, currency, quantity) =>
          buySingleMutation.mutate({ cardId, currency, quantity })
        }
        onClose={() => setBuyingCard(null)}
      />

      <SellSingleCardModal
        card={sellingEntry?.card ?? null}
        rarity={sellingEntry?.rarity ?? 'common'}
        ownedQty={sellingEntry?.ownedQty ?? 0}
        variantMax={sellingEntry?.variantMax ?? 0}
        requiredCopies={sellingEntry?.requiredCopies ?? 0}
        unitSellPrice={sellingEntry?.unitSellPrice ?? 300}
        walletCoins={Number(user?.coins ?? 0)}
        walletDiamonds={Number(user?.diamonds ?? 0)}
        isPending={sellCardMutation.isPending}
        onSell={(cardId, rarity, quantity, currency, expectedDiamonds) =>
          sellCardMutation.mutate({ cardId, rarity, quantity, currency, expectedDiamonds, requestKey: Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join('') })
        }
        onClose={() => setSellingEntry(null)}
      />

      <BuyCosmeticModal
        item={previewCosmetic}
        artUrl={previewCosmetic ? resolveCosmeticArt(previewCosmetic) : ''}
        owned={previewCosmetic ? ownedCosmeticsSet.has(previewCosmetic.key) : false}
        equipped={previewCosmetic ? equippedCosmeticsSet.has(previewCosmetic.key) : false}
        walletCoins={Number(user?.coins ?? 0)}
        walletDiamonds={Number(user?.diamonds ?? 0)}
        isPending={
          buyCosmeticMutation.isPending ||
          equipCosmeticMutation.isPending ||
          unequipCosmeticMutation.isPending
        }
        onBuy={(key, currency) => buyCosmeticMutation.mutate({ key, currency })}
        onEquip={(key) => equipCosmeticMutation.mutate(key)}
        onUnequip={(type) => unequipCosmeticMutation.mutate(type)}
        onClose={() => setPreviewCosmetic(null)}
      />

      <ConfirmPackBuyModal
        pack={confirmingPack}
        walletCoins={Number(user?.coins ?? 0)}
        walletTournamentChips={Number(user?.tournamentChips ?? 0)}
        isPending={openPackMutation.isPending}
        onConfirm={(pack, quantity) => openPackMutation.mutate({ pack, quantity })}
        onClose={() => setConfirmingPack(null)}
      />

      <ConfirmStructureBuyModal
        structure={confirmingStructure}
        coverArt={
          confirmingStructure
            ? confirmingStructure.coverImageUrl ||
              STRUCTURE_HERO_FALLBACKS[confirmingStructure.slug] ||
              confirmingStructure.coverImage ||
              null
            : null
        }
        walletCoins={Number(user?.coins ?? 0)}
        isPending={buyStructureMutation.isPending}
        onConfirm={(slug) => buyStructureMutation.mutate(slug)}
        onClose={() => setConfirmingStructure(null)}
      />

      <ConfirmRenameModal
        open={Boolean(confirmingRename)}
        newName={confirmingRename ?? ''}
        priceDiamonds={Number(cosmeticsQuery.data?.renamePrice ?? 0)}
        walletDiamonds={Number(user?.diamonds ?? 0)}
        isPending={renameMutation.isPending}
        onConfirm={() => {
          if (confirmingRename) renameMutation.mutate(confirmingRename);
        }}
        onClose={() => setConfirmingRename(null)}
      />

      <StructureCardsModal
        structure={viewingStructure}
        onClose={() => setViewingStructure(null)}
      />

      <PackDetailsModal
        pack={viewingPack}
        walletCoins={Number(user?.coins ?? 0)}
        walletTournamentChips={Number(user?.tournamentChips ?? 0)}
        isPending={openPackMutation.isPending}
        onBuy={(pack, quantity) => openPackMutation.mutate({ pack, quantity })}
        onClose={() => setViewingPack(null)}
      />

      <PackOpeningModal
        open={Boolean(openedPack)}
        sessionKey={openedPack?.sessionKey ?? 0}
        pack={openedPack?.pack ?? null}
        packName={openedPack?.name ?? ''}
        quantity={openedPack?.quantity ?? 1}
        cardsPerPack={openedPack?.cardsPerPack}
        cards={openedPack?.cards ?? []}
        walletCoins={Number(user?.coins ?? 0)}
        walletTournamentChips={Number(user?.tournamentChips ?? 0)}
        isBuyingMore={openPackMutation.isPending}
        onBuyOneMore={(packToBuy) => {
          openPackMutation.mutate({ pack: packToBuy, quantity: 1 });
        }}
        onViewCollection={() => navigate('/colecao')}
        onClose={() => setOpenedPack(null)}
      />
    </section>
  );
}
