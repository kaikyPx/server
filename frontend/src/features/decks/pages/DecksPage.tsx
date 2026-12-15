import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules, useDeckCopyIdentities } from '@/components/shared/banlist/useBanlistRules';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ApiError } from '@/lib/api';
import { useBodyClass } from '@/lib/legacyStyles';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useSectionHero } from '@/lib/useSectionHero';
import {
  fetchMyCollection,
  type GameCardItem,
} from '@/features/collection/services/collection.service';
import {
  activateDeck,
  createDeck,
  deleteDeck,
  fetchDeckDetail,
  fetchMyDecks,
  saveDeck,
  updateDeckBox,
  claimStarterDeck,
  type DeckSummary,
} from '@/features/decks/services/decks.service';
import { fetchCosmeticsState } from '@/features/shop/services/shop.service';
import { useDeckEditorUiStore } from '@/features/decks/store/deckEditorUi.store';
import {
  useDeckDragDrop,
  type DropResolution,
} from '@/features/decks/hooks/useDeckDragDrop';
import { copyIdentity, countDeckIdentities, availableCopies } from '@/features/decks/utils/copyLimits';
import { exportDeckToYdk, parseYdkContent } from '@/features/decks/utils/ydk';
import { CardDetailModal } from '@/features/collection/components/CardDetailModal';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import {
  DeckShareImageDialog,
  type DeckSharePreview,
} from '@/features/decks/components/DeckShareImageDialog';
import { renderDeckShareImage } from '@/features/decks/utils/deckShareImage';
import { ShopFilterSelect } from '@/features/shop/components/ShopFilterSelect';
import { DeckLibraryFilterDisclosure } from '@/features/decks/components/DeckLibraryFilterDisclosure';
import { TYPE_FILTER_OPTIONS, ATTRIBUTE_FILTER_OPTIONS, RACE_FILTER_OPTIONS, LEVEL_FILTER_OPTIONS, SORT_FILTER_OPTIONS } from '@/features/shop/components/shopCardFilterOptions';
import { matchesDeckLibraryFilters, compareDeckLibraryStats } from '@/features/decks/utils/libraryFilters';
import '@/features/decks/styles/deckbuilder.css';
import { confirmDialog, promptDialog } from '@/components/shared/dialogs/gameDialog.store';

interface BuilderEntry {
  cardId: number;
  name: string;
  imageUrl?: string | null;
  type?: string | null;
  quantity: number;
}

type DeckSection = 'main' | 'extra' | 'side';

// Preços pertencem à loja, não ao catálogo de cartas possuídas.
const DECK_LIBRARY_SORT_OPTIONS = [
  ...SORT_FILTER_OPTIONS.filter(({ value }) => value !== 'price_asc' && value !== 'price_desc'),
  { value: 'owned', label: 'Mais cópias' },
  { value: 'available', label: 'Mais disponíveis' },
];

function isExtraDeckCard(card: { type?: string | null; frameType?: string | null }): boolean {
  return /(fusion|synchro|xyz|link)/i.test(`${card.type || ''} ${card.frameType || ''}`);
}

function cardKindLabel(card: { type?: string | null; frameType?: string | null }): string {
  if (isExtraDeckCard(card)) return 'EXTRA';
  const t = String(card.type || '').toLowerCase();
  if (t.includes('spell')) return 'MAGIA';
  if (t.includes('trap')) return 'ARMADILHA';
  return 'MONSTRO';
}

export default function DecksPage() {
  const qc = useQueryClient();
  const cardNames = useCardNames();
  const navigate = useNavigate();
  const hero = useSectionHero('decks');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const setEditingDeck = useDeckEditorUiStore((s) => s.setEditingDeck);

  const [galleryOpen, setGalleryOpen] = useState(true);
  const [selectedDeckId, setSelectedDeckId] = useState<number | null>(null);
  const [deckName, setDeckName] = useState('');
  const [main, setMain] = useState<BuilderEntry[]>([]);
  const [extra, setExtra] = useState<BuilderEntry[]>([]);
  const [side, setSide] = useState<BuilderEntry[]>([]);
  const [activeSection, setActiveSection] = useState<DeckSection>('main');
  const [cardSearch, setCardSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [attributeFilter, setAttributeFilter] = useState('all');
  const [raceFilter, setRaceFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [atkFilter, setAtkFilter] = useState('all');
  const [defFilter, setDefFilter] = useState('all');
  const [banlistFilter, setBanlistFilter] = useState('all');
  const [librarySort, setLibrarySort] = useState('name');
  const [libraryPage, setLibraryPage] = useState(1);
  const [mobilePanel, setMobilePanel] = useState<'deck' | 'library'>('deck');
  const [detailCard, setDetailCard] = useState<GameCardItem | null>(null);
  const [deckboxPickerDeck, setDeckboxPickerDeck] = useState<DeckSummary | null>(null);

  const isEditing = !galleryOpen;

  // Só ativa modo imersivo (tela cheia sem sidebar/topbar) quando um deck está aberto para edição
  useBodyClass('deckbuilder-immersive', isEditing);

  useEffect(() => {
    setEditingDeck(isEditing);
    return () => {
      setEditingDeck(false);
    };
  }, [isEditing, setEditingDeck]);

  const decksQuery = useQuery({
    queryKey: queryKeys.decks.mine,
    queryFn: fetchMyDecks,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const collectionQuery = useQuery({
    queryKey: queryKeys.collection.mine,
    queryFn: fetchMyCollection,
    staleTime: CACHE_TIMES.USER.staleTime,
    enabled: isEditing,
  });

  const banlistMap = useBanlistRules(isEditing);
  const copyIdentities = useDeckCopyIdentities(isEditing);

  const detailQuery = useQuery({
    queryKey: queryKeys.decks.detail(selectedDeckId ?? 0),
    queryFn: () => fetchDeckDetail(selectedDeckId!),
    enabled: isEditing && selectedDeckId !== null,
  });

  const cosmeticsQuery = useQuery({
    queryKey: queryKeys.shop.cosmetics,
    queryFn: fetchCosmeticsState,
    staleTime: CACHE_TIMES.USER.staleTime,
    enabled: deckboxPickerDeck !== null,
  });

  const ownedDeckboxes = useMemo(() => {
    const ownedSet = new Set(cosmeticsQuery.data?.owned ?? []);
    return (cosmeticsQuery.data?.items ?? []).filter(
      (item) => item.type === 'deckbox' && ownedSet.has(item.key),
    );
  }, [cosmeticsQuery.data]);

  useEffect(() => {
    if (!detailQuery.data?.deck) return;
    const rawCards = detailQuery.data.deck.cards ?? detailQuery.data.cards;
    const toBuilderEntries = (
      items: Array<{
        id?: number;
        cardId?: number;
        name?: string | null;
        imageUrl?: string | null;
        type?: string | null;
        quantity?: number;
      }> = [],
    ): BuilderEntry[] => {
      const grouped = new Map<number, BuilderEntry>();
      for (const item of Array.isArray(items) ? items : []) {
        if (!item) continue;
        const cardId = Number(item.cardId ?? item.id ?? 0);
        if (!cardId) continue;
        const qty = Math.max(1, Number(item.quantity ?? 1) || 1);
        const existing = grouped.get(cardId);
        if (existing) {
          existing.quantity += qty;
        } else {
          grouped.set(cardId, {
            cardId,
            name: String(item.name || `Carta #${cardId}`),
            imageUrl: item.imageUrl ?? null,
            type: item.type ?? null,
            quantity: qty,
          });
        }
      }
      return Array.from(grouped.values());
    };
    setDeckName(detailQuery.data.deck.name || '');
    setMain(toBuilderEntries(rawCards?.main));
    setExtra(toBuilderEntries(rawCards?.extra));
    setSide(toBuilderEntries(rawCards?.side));
  }, [detailQuery.data]);

  const ownedCatalog = useMemo(() => {
    const map = new Map<number, GameCardItem & { totalOwned: number }>();
    for (const c of collectionQuery.data?.cards ?? []) {
      const existing = map.get(c.id);
      if (existing) {
        existing.totalOwned += c.quantity ?? 1;
      } else {
        map.set(c.id, { ...c, totalOwned: c.quantity ?? 1 });
      }
    }
    return Array.from(map.values());
  }, [collectionQuery.data]);

  const ownedCatalogMap = useMemo(() => {
    return new Map(ownedCatalog.map((c) => [c.id, c]));
  }, [ownedCatalog]);

  const copiesInDeckMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of [...main, ...extra, ...side]) {
      map.set(entry.cardId, (map.get(entry.cardId) ?? 0) + entry.quantity);
    }
    return map;
  }, [main, extra, side]);

  const identityCopies = useMemo(() => countDeckIdentities([...main, ...extra, ...side], copyIdentities), [main, extra, side, copyIdentities]);
  const availability = useCallback((c: GameCardItem & { totalOwned: number }) => {
    return availableCopies(c.totalOwned, copiesInDeckMap.get(c.id) ?? 0,
      identityCopies.get(copyIdentity(c.id, c.name, copyIdentities)) ?? 0, banlistMap.get(c.id)?.maxCopies ?? 3);
  }, [copiesInDeckMap, identityCopies, copyIdentities, banlistMap]);
  const visibleOwnedCatalog = useMemo(() => ownedCatalog.filter(c =>
    (banlistMap.get(c.id)?.maxCopies ?? 3) < 3 || availability(c) > 0
  ), [ownedCatalog, banlistMap, availability]);

  const filteredOwnedAll = useMemo(() => {
    const term = cardSearch.trim().toLowerCase();
    const list = visibleOwnedCatalog.filter((c) => {
      if (!matchesDeckLibraryFilters(c, { type: typeFilter, attribute: attributeFilter, race: raceFilter,
        level: levelFilter, atk: atkFilter, def: defFilter })) return false;
      if (banlistFilter !== 'all') {
        const rule = banlistMap.get(c.id);
        const status = rule?.status ?? 'unlimited';
        if (status !== banlistFilter) return false;
      }
      if (!term) return true;
      return cardNames.matches(c, term) || String(c.id).includes(term);
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (librarySort === 'owned') {
        return b.totalOwned - a.totalOwned || cardNames.name(a).localeCompare(cardNames.name(b), 'pt-BR');
      }
      if (librarySort === 'available') {
        const availA = availability(a);
        const availB = availability(b);
        return availB - availA || cardNames.name(a).localeCompare(cardNames.name(b), 'pt-BR');
      }
      return compareDeckLibraryStats(a, b, librarySort) || cardNames.name(a).localeCompare(cardNames.name(b), 'pt-BR') || a.id - b.id;
    });
    return sorted;
  }, [
    visibleOwnedCatalog,
    cardSearch,
    typeFilter,
    attributeFilter,
    raceFilter,
    levelFilter,
    atkFilter,
    defFilter,
    banlistFilter,
    librarySort,
    banlistMap,
    availability,
    cardNames,
  ]);

  const LIBRARY_PAGE_SIZE = 48;
  const libraryTotalPages = Math.max(1, Math.ceil(filteredOwnedAll.length / LIBRARY_PAGE_SIZE));
  const safeLibraryPage = Math.min(libraryPage, libraryTotalPages);
  const filteredOwned = filteredOwnedAll.slice(
    (safeLibraryPage - 1) * LIBRARY_PAGE_SIZE,
    safeLibraryPage * LIBRARY_PAGE_SIZE,
  );

  const totalMain = main.reduce((s, c) => s + c.quantity, 0);
  const totalExtra = extra.reduce((s, c) => s + c.quantity, 0);
  const totalSide = side.reduce((s, c) => s + c.quantity, 0);

  const mainBreakdown = useMemo(() => {
    let monsters = 0;
    let spells = 0;
    let traps = 0;
    for (const entry of main) {
      const kind = cardKindLabel(entry);
      if (kind === 'MAGIA') spells += entry.quantity;
      else if (kind === 'ARMADILHA') traps += entry.quantity;
      else monsters += entry.quantity;
    }
    return { monsters, spells, traps };
  }, [main]);

  function addCard(
    card: GameCardItem & { totalOwned: number },
    preferredSection?: DeckSection,
  ) {
    if (!copyIdentities) {
      toast({ title: 'Aguarde o carregamento da lista de cartas e limites.', variant: 'warning' });
      return;
    }
    const rule = banlistMap.get(card.id);
    const maxAllowed = Math.min(3, rule ? rule.maxCopies : 3);
    if (maxAllowed <= 0) {
      toast({ title: 'Carta proibida pela banlist', variant: 'destructive' });
      return;
    }
    if (availability(card) <= 0) {
      toast({
        title: 'Limite atingido',
        description: `Máximo de ${maxAllowed} cópia(s) de ${cardNames.name(card)} somando todas as artes e seções, respeitando sua coleção.`,
        variant: 'warning',
      });
      return;
    }

    const isExtra = isExtraDeckCard(card);
    const section: DeckSection =
      preferredSection === 'side'
        ? 'side'
        : preferredSection === 'extra'
          ? isExtra
            ? 'extra'
            : 'main'
          : preferredSection === 'main'
            ? isExtra
              ? 'extra'
              : 'main'
            : activeSection === 'side'
              ? 'side'
              : isExtra
                ? 'extra'
                : 'main';

    if (section === 'main' && totalMain >= 60) {
      toast({ title: 'Main Deck cheio (máximo 60 cartas)', variant: 'warning' });
      return;
    }
    if (section === 'extra' && totalExtra >= 15) {
      toast({ title: 'Extra Deck cheio (máximo 15 cartas)', variant: 'warning' });
      return;
    }
    if (section === 'side' && totalSide >= 15) {
      toast({ title: 'Side Deck cheio (máximo 15 cartas)', variant: 'warning' });
      return;
    }

    const updater = (prev: BuilderEntry[]) => {
      const idx = prev.findIndex((x) => x.cardId === card.id);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x));
      }
      return [
        ...prev,
        {
          cardId: card.id,
          name: card.name,
          imageUrl: card.imageUrl,
          type: card.type,
          quantity: 1,
        },
      ];
    };

    if (section === 'main') setMain(updater);
    else if (section === 'extra') setExtra(updater);
    else setSide(updater);
  }

  function removeOne(section: DeckSection, cardId: number) {
    const updater = (prev: BuilderEntry[]) =>
      prev
        .map((x) => (x.cardId === cardId ? { ...x, quantity: x.quantity - 1 } : x))
        .filter((x) => x.quantity > 0);
    if (section === 'main') setMain(updater);
    else if (section === 'extra') setExtra(updater);
    else setSide(updater);
  }

  function moveCardSection(fromSection: DeckSection, toSection: DeckSection, cardId: number) {
    if (fromSection === toSection) return;
    const sourceList = fromSection === 'main' ? main : fromSection === 'extra' ? extra : side;
    const entry = sourceList.find((x) => x.cardId === cardId);
    if (!entry) return;

    const isExtra = isExtraDeckCard(entry);
    if (toSection === 'main' && isExtra) {
      toast({ title: 'Cartas de Extra Deck não podem ir para o Main Deck', variant: 'warning' });
      return;
    }
    if (toSection === 'extra' && !isExtra) {
      toast({ title: 'Apenas Fusão, Sincro, Xyz ou Link vão para o Extra Deck', variant: 'warning' });
      return;
    }
    if (toSection === 'main' && totalMain >= 60) {
      toast({ title: 'Main Deck cheio (máximo 60 cartas)', variant: 'warning' });
      return;
    }
    if (toSection === 'extra' && totalExtra >= 15) {
      toast({ title: 'Extra Deck cheio (máximo 15 cartas)', variant: 'warning' });
      return;
    }
    if (toSection === 'side' && totalSide >= 15) {
      toast({ title: 'Side Deck cheio (máximo 15 cartas)', variant: 'warning' });
      return;
    }

    removeOne(fromSection, cardId);
    const addUpdater = (prev: BuilderEntry[]) => {
      const idx = prev.findIndex((x) => x.cardId === cardId);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x));
      }
      return [...prev, { ...entry, quantity: 1 }];
    };
    if (toSection === 'main') setMain(addUpdater);
    else if (toSection === 'extra') setExtra(addUpdater);
    else setSide(addUpdater);
  }

  function reorderDeckCard(section: DeckSection, fromCardId: number, toCardId: number) {
    if (fromCardId === toCardId) return;
    const reorder = (prev: BuilderEntry[]) => {
      const fromIdx = prev.findIndex((x) => x.cardId === fromCardId);
      const toIdx = prev.findIndex((x) => x.cardId === toCardId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    };
    if (section === 'main') setMain(reorder);
    else if (section === 'extra') setExtra(reorder);
    else setSide(reorder);
  }

  function handleDragDrop({ payload, zone, targetDeckCardId }: DropResolution) {
    if (payload.source === 'library') {
      const card = ownedCatalogMap.get(payload.cardId);
      if (!card) return;
      if (zone === 'section-side') {
        addCard(card, 'side');
      } else if (zone === 'section-extra') {
        addCard(card, 'extra');
      } else if (zone === 'section-main') {
        addCard(card, 'main');
      } else if (zone === 'deck-panel' || zone === 'mobile-deck' || targetDeckCardId !== null) {
        addCard(card);
      }
      return;
    }

    const fromSection = payload.fromSection ?? activeSection;
    if (zone === 'library-panel' || zone === 'mobile-library') {
      removeOne(fromSection, payload.cardId);
      return;
    }
    if (zone === 'section-main' && fromSection !== 'main') {
      moveCardSection(fromSection, 'main', payload.cardId);
      return;
    }
    if (zone === 'section-extra' && fromSection !== 'extra') {
      moveCardSection(fromSection, 'extra', payload.cardId);
      return;
    }
    if (zone === 'section-side' && fromSection !== 'side') {
      moveCardSection(fromSection, 'side', payload.cardId);
      return;
    }
    if (targetDeckCardId !== null && targetDeckCardId !== payload.cardId) {
      reorderDeckCard(fromSection, payload.cardId, targetDeckCardId);
    }
  }

  const {
    dragging,
    activeZone,
    hoverDeckCardId,
    ghostRef,
    startPointerTracking,
    shouldSuppressClick,
  } = useDeckDragDrop({
    enabled: isEditing && selectedDeckId !== null,
    onDrop: handleDragDrop,
    onLongPress: (payload) => {
      const match = ownedCatalogMap.get(payload.cardId);
      setDetailCard(
        match ?? {
          id: payload.cardId,
          name: payload.name,
          imageUrl: payload.imageUrl,
        },
      );
    },
  });

  function resetLibraryFilters() {
    setCardSearch('');
    setTypeFilter('all');
    setAttributeFilter('all');
    setRaceFilter('all');
    setLevelFilter('all');
    setAtkFilter('all');
    setDefFilter('all');
    setBanlistFilter('all');
    setLibrarySort('name');
    setLibraryPage(1);
  }

  const hasAdvancedFilters = atkFilter !== 'all' || defFilter !== 'all' || banlistFilter !== 'all';
  const hasOtherFilters = attributeFilter !== 'all' || raceFilter !== 'all' ||
    levelFilter !== 'all' || librarySort !== 'name' || hasAdvancedFilters;
  const hasLibraryFilters = !!cardSearch || typeFilter !== 'all' || hasOtherFilters;
  const updateLibraryFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setLibraryPage(1);
  };

  const createMutation = useMutation({
    mutationFn: (name: string) => createDeck(name),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: queryKeys.decks.mine });
      setSelectedDeckId(res.deck.id);
      setActiveSection('main');
      setGalleryOpen(false);
      toast({ title: 'Deck criado!', variant: 'success' });
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      saveDeck(selectedDeckId!, {
        name: deckName.trim() || 'Deck',
        cards: {
          main: main.map((c) => ({ cardId: c.cardId, quantity: c.quantity })),
          extra: extra.map((c) => ({ cardId: c.cardId, quantity: c.quantity })),
          side: side.map((c) => ({ cardId: c.cardId, quantity: c.quantity })),
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.decks.mine }),
        qc.invalidateQueries({ queryKey: queryKeys.decks.detail(selectedDeckId!) }),
      ]);
      toast({ title: 'Deck salvo com sucesso!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao salvar deck',
        description: err instanceof ApiError ? err.message : 'Verifique as regras do deck.',
        variant: 'destructive',
      });
    },
  });

  const activateMutation = useMutation({
    mutationFn: (id: number) => activateDeck(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.decks.mine });
      toast({ title: 'Deck definido como ativo para duelos!', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível ativar',
        description: err instanceof ApiError ? err.message : 'O Main Deck precisa de 40–60 cartas.',
        variant: 'warning',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteDeck(id),
    onSuccess: async () => {
      setSelectedDeckId(null);
      setGalleryOpen(true);
      await qc.invalidateQueries({ queryKey: queryKeys.decks.mine });
      toast({ title: 'Deck excluído' });
    },
  });

  const deckboxMutation = useMutation({
    mutationFn: ({ deckId, key }: { deckId: number; key: string | null }) =>
      updateDeckBox(deckId, key),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: queryKeys.decks.mine });
      setDeckboxPickerDeck(null);
      toast({
        title: vars.key ? 'Deckbox atualizada!' : 'Deckbox padrão restaurada!',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível trocar a Deckbox',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const starterMutation = useMutation({
    mutationFn: claimStarterDeck,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.decks.mine }),
        qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
      ]);
      if (res.alreadyClaimed) {
        toast({
          title: 'Deck inicial já resgatado',
          description: res.message || 'Seus decks foram atualizados.',
        });
        return;
      }
      toast({
        title: 'Deck inicial pronto!',
        description: res.message || 'As 40 cartas agora fazem parte da sua coleção.',
        variant: 'success',
      });
      if (res.deck?.id) {
        setSelectedDeckId(res.deck.id);
        setActiveSection('main');
        setGalleryOpen(false);
      }
    },
    onError: async (err) => {
      // 409 é o estado esperado de quem já resgatou ou ainda precisa escolher no modal inicial:
      // recarrega os decks salvos em vez de tratar como falha.
      if (err instanceof ApiError && err.status === 409) {
        await qc.invalidateQueries({ queryKey: queryKeys.decks.mine });
        toast({ title: 'Deck inicial indisponível', description: err.message, variant: 'warning' });
        return;
      }
      toast({
        title: 'Não foi possível resgatar o deck inicial',
        description: err instanceof ApiError ? err.message : 'Tente novamente em instantes.',
        variant: 'destructive',
      });
    },
  });

  const [sharePreview, setSharePreview] = useState<DeckSharePreview | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const closeSharePreview = useCallback(() => setSharePreview(null), []);

  async function handleShareImage() {
    if (shareBusy) return;
    if (!main.length && !extra.length) {
      toast({ title: 'Adicione cartas ao Main ou Extra antes de compartilhar.' });
      return;
    }
    // Snapshot das cartas em edição (inclui alterações ainda não salvas), uma entrada por cópia.
    const expand = (list: BuilderEntry[]) =>
      list.flatMap((entry) =>
        Array.from({ length: entry.quantity }, () => ({
          id: entry.cardId,
          name: cardNames.name({ id: entry.cardId, name: entry.name }),
        })),
      );
    const name = deckName.trim() || 'Deck';
    setShareBusy(true);
    try {
      const result = await renderDeckShareImage({ name, main: expand(main), extra: expand(extra) });
      setSharePreview({ blob: result.blob, deckName: name, missing: result.missing });
    } catch (error) {
      toast({
        title: 'Não foi possível gerar a imagem',
        description: error instanceof Error ? error.message : 'Erro inesperado.',
        variant: 'destructive',
      });
    } finally {
      setShareBusy(false);
    }
  }

  async function handleCreatePrompt() {
    const name = await promptDialog({
      title: 'Novo deck',
      message: 'Dê um nome para o seu novo deck.',
      label: 'Nome do deck',
      defaultValue: 'Novo Deck',
      minLength: 1,
      maxLength: 60,
      confirmLabel: 'Criar deck',
    });
    if (name && name.trim()) {
      createMutation.mutate(name.trim());
    }
  }

  async function handleRenamePrompt() {
    const next = await promptDialog({
      title: 'Renomear deck',
      message: 'Escolha o novo nome do deck.',
      label: 'Nome do deck',
      defaultValue: deckName,
      minLength: 1,
      maxLength: 60,
      confirmLabel: 'Renomear',
    });
    if (next && next.trim()) setDeckName(next.trim());
  }

  function handleExportYdk() {
    let content: string;
    try {
      content = exportDeckToYdk(main, extra, side);
    } catch (error) {
      toast({
        title: 'Não foi possível exportar o .ydk',
        description: error instanceof Error ? error.message : 'Deck com carta inválida.',
        variant: 'destructive',
      });
      return;
    }
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(deckName || 'metaduel-deck').replace(/[^a-z0-9_-]/gi, '_')}.ydk`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportYdk(file: File | undefined) {
    if (!file) return;
    if (!copyIdentities) {
      toast({ title: 'Aguarde o carregamento da lista de cartas e limites.', variant: 'warning' });
      return;
    }
    let parsed: ReturnType<typeof parseYdkContent>;
    try {
      parsed = parseYdkContent(await file.text());
    } catch (error) {
      toast({
        title: 'Arquivo .ydk inválido',
        description: error instanceof Error ? error.message : 'Não foi possível ler o arquivo.',
        variant: 'destructive',
      });
      return;
    }
    const byId = new Map(ownedCatalog.map((c) => [c.id, c]));

    const buildSection = (ids: number[]): BuilderEntry[] => {
      const counts = new Map<number, number>();
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
      const list: BuilderEntry[] = [];
      for (const [cardId, quantity] of counts.entries()) {
        const info = byId.get(cardId);
        list.push({
          cardId,
          name: info?.name || `Carta #${cardId}`,
          imageUrl: info?.imageUrl,
          type: info?.type,
          quantity,
        });
      }
      return list;
    };

    const nextMain = buildSection(parsed.main), nextExtra = buildSection(parsed.extra), nextSide = buildSection(parsed.side);
    const all = [...nextMain, ...nextExtra, ...nextSide];
    const totals = countDeckIdentities(all, copyIdentities);
    const invalid = all.find(c => (totals.get(copyIdentity(c.cardId, c.name, copyIdentities)) ?? 0) > Math.min(3, banlistMap.get(c.cardId)?.maxCopies ?? 3));
    if (invalid) {
      toast({ title: 'Limite de cópias excedido', description: `${invalid.name}: revise todas as artes no Main, Extra e Side Deck.`, variant: 'destructive' });
      return;
    }
    setMain(nextMain);
    setExtra(nextExtra);
    setSide(nextSide);
    toast({
      title: 'Arquivo .ydk importado',
      description: 'Revise as cópias e clique em Salvar para validar no servidor.',
      variant: 'success',
    });
  }

  const decks = decksQuery.data?.data ?? [];
  const selectedDeckSummary = decks.find((d) => d.id === selectedDeckId) ?? null;
  const activeList = activeSection === 'main' ? main : activeSection === 'extra' ? extra : side;
  const expandedActiveDeck = useMemo(() => {
    const items: Array<{ entry: BuilderEntry; copyIndex: number }> = [];
    for (const entry of activeList) {
      for (let i = 0; i < entry.quantity; i += 1) {
        items.push({ entry, copyIndex: i });
      }
    }
    return items;
  }, [activeList]);
  const isMainValid = totalMain >= 40 && totalMain <= 60;

  return (
    <section
      className={`view active md-decks-page${galleryOpen ? ' md-decks-page--gallery' : ' md-decks-page--editor'}`}
      id="view-decks"
      aria-label="Construtor de decks"
    >
      {galleryOpen ? (
        /* ==================================================================
         * SELETOR DE DECKS (Sidebar e Topbar permanecem visíveis)
         * ================================================================== */
        <>
          <header className={`md-decks-hero${hero.imageUrl ? ' has-cover' : ''}`}>
            {hero.imageUrl ? (
              <img
                className="md-decks-hero-cover"
                src={hero.imageUrl}
                alt=""
                aria-hidden="true"
                decoding="async"
              />
            ) : null}
            <div className="md-decks-hero-copy">
              <h1>
                {hero.titlePrefix != null ? `${hero.titlePrefix} ` : 'Meus '}
                <em>{hero.titleAccent || 'decks'}</em>
              </h1>
              <p>
                {hero.description ||
                  'Escolha um baralho para abrir o editor em tela cheia ou crie um novo deck para a arena.'}
              </p>
            </div>
            <div className="md-decks-hero-actions">
              <button
                type="button"
                className="md-db-btn md-db-btn--ghost"
                onClick={() => navigate('/')}
              >
                ← Início
              </button>
              <button
                id="deck-gallery-new-btn"
                type="button"
                className="md-db-btn md-db-btn--primary"
                disabled={createMutation.isPending}
                onClick={handleCreatePrompt}
              >
                ＋ Criar novo deck
              </button>
              <button
                id="starter-deck-btn"
                type="button"
                className="md-db-btn md-db-btn--ghost"
                disabled={starterMutation.isPending}
                onClick={() => starterMutation.mutate()}
              >
                {starterMutation.isPending ? 'Resgatando coleção…' : '✦ Resgatar deck inicial'}
              </button>
            </div>
          </header>

          <div className="md-decks-grid" id="deck-gallery-grid">
            {decksQuery.isLoading ? (
              <div className="md-decks-empty">
                <strong>Carregando seus decks...</strong>
                <p>Buscando seus baralhos salvos no servidor.</p>
              </div>
            ) : decks.length === 0 ? (
              <div className="md-decks-empty">
                <strong>Seu primeiro deck começa aqui</strong>
                <p>Crie um deck e monte sua estratégia com as cartas da sua coleção.</p>
                <button
                  type="button"
                  className="md-db-btn md-db-btn--primary"
                  disabled={createMutation.isPending}
                  onClick={handleCreatePrompt}
                >
                  ＋ Criar primeiro deck
                </button>
              </div>
            ) : (
              decks.map((deck) => {
                const isReady = deck.mainCount >= 40;
                return (
                  <article
                    key={deck.id}
                    className={`md-deck-card${deck.isActive ? ' is-active' : ''}`}
                  >
                    <div className="md-deck-card-top">
                      <span
                        className="md-deck-card-deckbox-label"
                        title={deck.deckboxName || 'Deckbox Padrão'}
                      >
                        {deck.deckboxName || 'Deckbox Padrão'}
                      </span>
                      <span
                        className={`md-deck-card-status ${
                          deck.isActive
                            ? 'md-deck-card-status--active'
                            : isReady
                              ? 'md-deck-card-status--ready'
                              : 'md-deck-card-status--draft'
                        }`}
                      >
                        {deck.isActive ? '✦ Deck ativo' : isReady ? 'Pronto' : 'Em construção'}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="md-deck-card-showcase"
                      aria-label={`Abrir editor do deck ${deck.name}`}
                      onClick={() => {
                        setSelectedDeckId(deck.id);
                        setActiveSection('main');
                        setGalleryOpen(false);
                      }}
                    >
                      <div className="md-deck-card-box-wrap">
                        {deck.deckboxImageUrl ? (
                          <img
                            className="md-deck-card-box-img"
                            src={deck.deckboxImageUrl}
                            alt={deck.deckboxName || `Deckbox de ${deck.name}`}
                            loading="lazy"
                          />
                        ) : (
                          <div className="md-deck-card-box-default" aria-hidden="true">
                            <span>𓂀</span>
                            <small>DECK BOX</small>
                          </div>
                        )}
                      </div>

                      <div className="md-deck-card-monsters" aria-hidden="true">
                        {[0, 1, 2].map((idx) => {
                          const monster = deck.featuredMonsters?.[idx];
                          return monster?.imageUrl ? (
                            <span key={monster.id ?? idx} className="md-deck-card-monster">
                              <img
                                src={monster.imageUrl}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            </span>
                          ) : (
                            <span
                              key={idx}
                              className="md-deck-card-monster md-deck-card-monster--placeholder"
                            >
                              ✦
                            </span>
                          );
                        })}
                      </div>
                    </button>

                    <button
                      type="button"
                      className="md-deck-card-info"
                      aria-label={`Abrir editor do deck ${deck.name}`}
                      onClick={() => {
                        setSelectedDeckId(deck.id);
                        setActiveSection('main');
                        setGalleryOpen(false);
                      }}
                    >
                      <h2 className="md-deck-card-title" title={deck.name}>
                        {deck.name}
                      </h2>

                      <div className="md-deck-card-counts">
                        <div className="md-deck-card-stat">
                          <small>MAIN</small>
                          <strong>{deck.mainCount}</strong>
                        </div>
                        <div className="md-deck-card-stat">
                          <small>EXTRA</small>
                          <strong>{deck.extraCount}</strong>
                        </div>
                        <div className="md-deck-card-stat">
                          <small>SIDE</small>
                          <strong>{deck.sideCount ?? 0}</strong>
                        </div>
                      </div>
                    </button>

                    <div className="md-deck-card-actions">
                      <button
                        type="button"
                        className="md-db-btn md-db-btn--primary md-db-btn--sm md-deck-card-edit-btn"
                        onClick={() => {
                          setSelectedDeckId(deck.id);
                          setActiveSection('main');
                          setGalleryOpen(false);
                        }}
                      >
                        Editar deck ↗
                      </button>
                      <button
                        type="button"
                        className="md-db-btn md-db-btn--ghost md-db-btn--sm"
                        title="Trocar Deckbox deste deck"
                        onClick={() => setDeckboxPickerDeck(deck)}
                      >
                        Deckbox
                      </button>
                      <button
                        type="button"
                        className={`md-db-btn md-db-btn--sm ${
                          deck.isActive ? 'md-db-btn--active is-current-active' : 'md-db-btn--active'
                        }`}
                        disabled={deck.isActive || !isReady || activateMutation.isPending}
                        title={
                          deck.isActive
                            ? 'Este já é o seu deck ativo'
                            : !isReady
                              ? 'O Main Deck precisa de pelo menos 40 cartas'
                              : 'Definir como deck ativo para duelos'
                        }
                        onClick={() => activateMutation.mutate(deck.id)}
                      >
                        {deck.isActive ? '✦ Ativo' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        className="md-db-btn md-db-btn--danger md-db-btn--sm"
                        disabled={deleteMutation.isPending}
                        onClick={async () => {
                          if (await confirmDialog(`Excluir o deck “${deck.name}”?`)) {
                            deleteMutation.mutate(deck.id);
                          }
                        }}
                      >
                        Excluir
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      ) : (
        /* ==================================================================
         * EDITOR DE DECK EM TELA CHEIA (sem Sidebar e sem Topbar)
         * ================================================================== */
        <div
          className={`md-db-editor${dragging ? ' is-dragging' : ''}`}
          data-mobile-panel={mobilePanel}
        >
          <header className="md-db-header" aria-label="Controles do editor de deck">
            <div className="md-db-header-left">
              <button
                id="deck-gallery-back-btn"
                type="button"
                className="md-db-btn md-db-btn--ghost"
                onClick={() => setGalleryOpen(true)}
              >
                ‹ Meus decks
              </button>

              <span className="md-db-header-divider" aria-hidden="true" />

              <div className="md-db-identity">
                <div className="md-db-deck-title-group">
                  <h2 id="editing-deck-name" className="md-db-deck-title" title={deckName}>
                    {deckName || 'Carregando deck...'}
                  </h2>
                  <button
                    id="rename-deck-btn"
                    type="button"
                    className="md-db-icon-btn"
                    title="Renomear deck"
                    aria-label="Renomear deck"
                    onClick={handleRenamePrompt}
                  >
                    ✎
                  </button>
                </div>

                <select
                  id="deck-select"
                  className="md-db-deck-select"
                  aria-label="Trocar deck em edição"
                  value={selectedDeckId ?? ''}
                  onChange={(e) => setSelectedDeckId(e.target.value ? Number(e.target.value) : null)}
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="md-db-header-counts" aria-label="Contagem de cartas no deck">
              <button
                type="button"
                className={`md-db-count-pill${activeSection === 'main' ? ' is-selected' : ''} ${
                  isMainValid ? 'is-valid' : 'is-warning'
                }`}
                onClick={() => setActiveSection('main')}
              >
                <small>MAIN</small>
                <strong id="main-count">
                  {totalMain} <i>/ 60</i>
                </strong>
              </button>
              <button
                type="button"
                className={`md-db-count-pill${activeSection === 'extra' ? ' is-selected' : ''}`}
                onClick={() => setActiveSection('extra')}
              >
                <small>EXTRA</small>
                <strong id="extra-count">
                  {totalExtra} <i>/ 15</i>
                </strong>
              </button>
              <button
                type="button"
                className={`md-db-count-pill${activeSection === 'side' ? ' is-selected' : ''}`}
                onClick={() => setActiveSection('side')}
              >
                <small>SIDE</small>
                <strong id="side-count">
                  {totalSide} <i>/ 15</i>
                </strong>
              </button>
            </div>

            <div className="md-db-header-actions">
              <button
                id="save-deck-btn"
                type="button"
                className="md-db-btn md-db-btn--save"
                disabled={!selectedDeckId || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? 'Salvando...' : 'Salvar ✓'}
              </button>

              <button
                id="activate-deck-btn"
                type="button"
                className="md-db-btn md-db-btn--active"
                disabled={
                  !selectedDeckId ||
                  activateMutation.isPending ||
                  Boolean(selectedDeckSummary?.isActive)
                }
                onClick={() => selectedDeckId && activateMutation.mutate(selectedDeckId)}
              >
                {selectedDeckSummary?.isActive ? '✦ Deck ativo' : 'Definir ativo'}
              </button>

              <button
                id="deck-clear-btn"
                type="button"
                className="md-db-btn md-db-btn--ghost md-db-clear-desktop"
                onClick={async () => {
                  if (
                    totalMain + totalExtra + totalSide === 0 ||
                    await confirmDialog('Remover todas as cartas deste deck?')
                  ) {
                    setMain([]);
                    setExtra([]);
                    setSide([]);
                  }
                }}
              >
                Limpar
              </button>

              <details className="md-db-more">
                <summary title="Mais opções" aria-label="Mais opções">
                  ⋯
                </summary>
                <div className="md-db-more-menu">
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    disabled={!selectedDeckSummary}
                    onClick={() => selectedDeckSummary && setDeckboxPickerDeck(selectedDeckSummary)}
                  >
                    ◈ Trocar Deckbox
                  </button>
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    onClick={handleCreatePrompt}
                  >
                    ＋ Novo deck
                  </button>
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    onClick={async () => {
                      if (
                        totalMain + totalExtra + totalSide === 0 ||
                        await confirmDialog('Remover todas as cartas deste deck?')
                      ) {
                        setMain([]);
                        setExtra([]);
                        setSide([]);
                      }
                    }}
                  >
                    ⌫ Limpar deck
                  </button>
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    onClick={() => importInputRef.current?.click()}
                  >
                    ⇩ Importar .ydk
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".ydk,text/plain"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      // Limpa a seleção para o mesmo arquivo poder ser importado de novo.
                      e.target.value = '';
                      void handleImportYdk(file);
                    }}
                  />
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    onClick={handleExportYdk}
                  >
                    ⇧ Exportar .ydk
                  </button>
                  <button
                    id="deck-export-image-btn"
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    disabled={shareBusy}
                    aria-busy={shareBusy || undefined}
                    onClick={() => void handleShareImage()}
                  >
                    {shareBusy ? 'Gerando imagem…' : '▣ Compartilhar imagem'}
                  </button>
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--ghost"
                    onClick={() => navigate('/loja')}
                  >
                    ♢ Comprar cartas
                  </button>
                  <button
                    type="button"
                    className="md-db-btn md-db-btn--danger"
                    disabled={!selectedDeckId}
                    onClick={async () => {
                      if (selectedDeckId && await confirmDialog(`Excluir o deck “${deckName}”?`)) {
                        deleteMutation.mutate(selectedDeckId);
                      }
                    }}
                  >
                    Excluir deck
                  </button>
                </div>
              </details>
            </div>
          </header>

          {/* Alternador mobile */}
          <div className="md-db-mobile-switch" role="group" aria-label="Alternar painel">
            <button
              type="button"
              data-drop-zone="mobile-deck"
              className={`md-db-mobile-tab${mobilePanel === 'deck' ? ' is-active' : ''}${
                dragging?.source === 'library' && activeZone === 'mobile-deck'
                  ? ' is-drop-active'
                  : ''
              }`}
              onClick={() => setMobilePanel('deck')}
            >
              {dragging?.source === 'library' ? '＋ Soltar no deck' : `Meu deck (${totalMain})`}
            </button>
            <button
              type="button"
              data-drop-zone="mobile-library"
              className={`md-db-mobile-tab${mobilePanel === 'library' ? ' is-active' : ''}${
                dragging?.source === 'deck' && activeZone === 'mobile-library'
                  ? ' is-drop-active'
                  : ''
              }`}
              onClick={() => setMobilePanel('library')}
            >
              {dragging?.source === 'deck'
                ? '✕ Soltar p/ remover'
                : `Biblioteca (${visibleOwnedCatalog.length})`}
            </button>
          </div>

          <div className="md-db-workspace">
            {/* COLUNA ESQUERDA: CARTAS NO DECK */}
            <section
              className={`md-db-panel md-db-panel--deck${
                dragging?.source === 'library'
                  ? activeZone === 'deck-panel'
                    ? ' is-drop-active'
                    : ' is-drop-target'
                  : ''
              }`}
              data-drop-zone="deck-panel"
              aria-label="Cartas no deck"
            >
              <div className="md-db-section-tabs" role="tablist" aria-label="Seção do deck">
                {(
                  [
                    ['main', 'MAIN DECK', `${totalMain}/60`, 'section-main'],
                    ['extra', 'EXTRA DECK', `${totalExtra}/15`, 'section-extra'],
                    ['side', 'SIDE DECK', `${totalSide}/15`, 'section-side'],
                  ] as const
                ).map(([sec, label, countText, dropId]) => (
                  <button
                    key={sec}
                    type="button"
                    role="tab"
                    data-drop-zone={dropId}
                    aria-selected={activeSection === sec}
                    className={`md-db-section-tab${activeSection === sec ? ' is-active' : ''}${
                      dragging && activeZone === dropId ? ' is-drop-active' : ''
                    }`}
                    onClick={() => setActiveSection(sec)}
                  >
                    <span>{label}</span>
                    <span className="md-db-section-tab-count">{countText}</span>
                  </button>
                ))}
              </div>

              <div className="md-db-deck-scroll">
                {detailQuery.isLoading ? (
                  <div className="md-db-deck-empty">
                    <strong>Carregando cartas do deck...</strong>
                  </div>
                ) : expandedActiveDeck.length === 0 ? (
                  <div className="md-db-deck-empty">
                    <div className="md-db-deck-empty-glyph">▱</div>
                    <strong>{activeSection.toUpperCase()} Deck vazio</strong>
                    <p>
                      Arraste ou toque nas cartas da biblioteca para adicioná-las a esta seção.
                    </p>
                  </div>
                ) : (
                  <div id="deck-card-list" className="md-db-deck-grid">
                    {expandedActiveDeck.map(({ entry, copyIndex }) => {
                      const catalogMatch = ownedCatalogMap.get(entry.cardId);
                      const rule = banlistMap.get(entry.cardId);
                      const isDraggingThis =
                        dragging?.source === 'deck' && dragging.cardId === entry.cardId;
                      const isReorderHover =
                        dragging?.source === 'deck' &&
                        dragging.cardId !== entry.cardId &&
                        hoverDeckCardId === entry.cardId;
                      return (
                        <article
                          key={`${entry.cardId}-${copyIndex}`}
                          data-deck-card-id={entry.cardId}
                          className={`md-db-card md-db-card--pure${
                            isDraggingThis ? ' is-drag-source' : ''
                          }${isReorderHover ? ' is-drag-over' : ''}`}
                          title={`${cardNames.name(entry)} — arraste para mover/remover ou clique para remover`}
                        >
                          <button
                            type="button"
                            className="md-db-card-art-btn"
                            aria-label={`Remover uma cópia de ${cardNames.name(entry)}`}
                            onPointerDown={(e) =>
                              startPointerTracking(e, {
                                source: 'deck',
                                cardId: entry.cardId,
                                name: entry.name,
                                imageUrl: entry.imageUrl,
                                fromSection: activeSection,
                              })
                            }
                            onClick={() => {
                              if (shouldSuppressClick()) return;
                              removeOne(activeSection, entry.cardId);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setDetailCard(
                                catalogMatch ?? {
                                  id: entry.cardId,
                                  name: entry.name,
                                  imageUrl: entry.imageUrl,
                                  type: entry.type,
                                },
                              );
                            }}
                          >
                            {entry.imageUrl ? (
                              <img
                                src={entry.imageUrl}
                                alt={cardNames.name(entry)}
                                loading="lazy"
                                draggable={false}
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="md-db-card-no-art">✧</span>
                            )}
                            <BanlistBadge status={rule?.status} />
                          </button>
                          <button
                            type="button"
                            className="md-db-card-info-btn"
                            title={`Ver detalhes de ${cardNames.name(entry)}`}
                            aria-label={`Ver detalhes de ${cardNames.name(entry)}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailCard(
                                catalogMatch ?? {
                                  id: entry.cardId,
                                  name: entry.name,
                                  imageUrl: entry.imageUrl,
                                  type: entry.type,
                                },
                              );
                            }}
                          >
                            i
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              <footer className="md-db-deck-footer">
                <div className="md-db-status-line">
                  <span className={`md-db-status-dot${isMainValid ? ' is-valid' : ''}`} />
                  <span id="deck-save-status">
                    {totalMain < 40
                      ? `Rascunho · faltam ${40 - totalMain} carta(s) no Main Deck`
                      : 'Deck válido para entrar na arena.'}
                  </span>
                </div>
                <div className="md-db-deck-breakdown">
                  <span>
                    Monstros: <b>{mainBreakdown.monsters}</b>
                  </span>
                  <span>
                    Magias: <b>{mainBreakdown.spells}</b>
                  </span>
                  <span>
                    Armadilhas: <b>{mainBreakdown.traps}</b>
                  </span>
                </div>
              </footer>
            </section>

            {/* COLUNA DIREITA: BIBLIOTECA DE CARTAS */}
            <section
              className={`md-db-panel md-db-panel--library${
                dragging?.source === 'deck'
                  ? activeZone === 'library-panel'
                    ? ' is-drop-active'
                    : ' is-drop-target'
                  : ''
              }`}
              data-drop-zone="library-panel"
              aria-label="Biblioteca das cartas possuídas"
            >
              <div className="md-db-library-controls">
                <div className="md-db-search-row">
                  <div className="md-db-search-box">
                    <span className="md-db-search-icon" aria-hidden="true">
                      ⌕
                    </span>
                    <input
                      id="deck-collection-filter"
                      aria-label="Buscar carta por nome ou ID"
                      className="md-db-search-input"
                      type="search"
                      placeholder="Buscar por nome ou ID da carta..."
                      autoComplete="off"
                      maxLength={100}
                      value={cardSearch}
                      onChange={(e) => {
                        setCardSearch(e.target.value);
                        setLibraryPage(1);
                      }}
                    />
                    {cardSearch ? (
                      <button
                        type="button"
                        className="md-db-search-clear"
                        aria-label="Limpar busca"
                        onClick={() => {
                          setCardSearch('');
                          setLibraryPage(1);
                        }}
                      >
                        ✕
                      </button>
                    ) : null}
                  </div>
                </div>

                <DeckLibraryFilterDisclosure
                  typeFilter={
                    <ShopFilterSelect id="deck-collection-type-filter" ariaLabel="Tipo de carta" value={typeFilter} options={TYPE_FILTER_OPTIONS} onChange={updateLibraryFilter(setTypeFilter)} />
                  }
                  active={hasOtherFilters}
                >
                  <ShopFilterSelect id="deck-collection-attribute-filter" ariaLabel="Atributo" value={attributeFilter} options={ATTRIBUTE_FILTER_OPTIONS} onChange={updateLibraryFilter(setAttributeFilter)} />
                  <ShopFilterSelect id="deck-collection-race-filter" ariaLabel="Raça" value={raceFilter} options={RACE_FILTER_OPTIONS} onChange={updateLibraryFilter(setRaceFilter)} />
                  <ShopFilterSelect id="deck-collection-level-filter" ariaLabel="Nível" value={levelFilter} options={LEVEL_FILTER_OPTIONS} onChange={updateLibraryFilter(setLevelFilter)} />
                  <ShopFilterSelect id="deck-library-sort" ariaLabel="Ordenar por" value={librarySort}
                    options={DECK_LIBRARY_SORT_OPTIONS} onChange={updateLibraryFilter(setLibrarySort)} />
                    <select
                      id="deck-collection-atk-filter"
                      aria-label="ATK mínimo"
                      className="md-db-select"
                      value={atkFilter}
                      onChange={(e) => {
                        setAtkFilter(e.target.value);
                        setLibraryPage(1);
                      }}
                    >
                      <option value="all">Qualquer ATK</option>
                      <option value="1500">ATK ≥ 1500</option>
                      <option value="2000">ATK ≥ 2000</option>
                      <option value="2500">ATK ≥ 2500</option>
                      <option value="3000">ATK ≥ 3000</option>
                    </select>

                    <select
                      id="deck-collection-def-filter"
                      aria-label="DEF mínima"
                      className="md-db-select"
                      value={defFilter}
                      onChange={(e) => {
                        setDefFilter(e.target.value);
                        setLibraryPage(1);
                      }}
                    >
                      <option value="all">Qualquer DEF</option>
                      <option value="1500">DEF ≥ 1500</option>
                      <option value="2000">DEF ≥ 2000</option>
                      <option value="2500">DEF ≥ 2500</option>
                    </select>

                    <select
                      id="deck-collection-banlist-filter"
                      aria-label="Banlist"
                      className="md-db-select"
                      value={banlistFilter}
                      onChange={(e) => {
                        setBanlistFilter(e.target.value);
                        setLibraryPage(1);
                      }}
                    >
                      <option value="all">Banlist: todas</option>
                      <option value="unlimited">Liberadas (3)</option>
                      <option value="semi-limited">Semi-limitadas (2)</option>
                      <option value="limited">Limitadas (1)</option>
                      <option value="forbidden">Proibidas (0)</option>
                    </select>
                  <button type="button" className="md-db-btn md-db-btn--ghost md-db-btn--sm md-db-reset-filters" disabled={!hasLibraryFilters} onClick={resetLibraryFilters}>Limpar filtros</button>
                </DeckLibraryFilterDisclosure>
              </div>

              <div className="md-db-library-bar">
                <span id="classic-library-result-count">
                  <strong>{filteredOwnedAll.length}</strong> carta(s) · Página{' '}
                  <strong>{safeLibraryPage}</strong> de <strong>{libraryTotalPages}</strong>
                </span>
                {libraryTotalPages > 1 ? (
                  <div className="md-db-pagination">
                    <button
                      type="button"
                      className="md-db-btn md-db-btn--ghost md-db-btn--sm"
                      disabled={safeLibraryPage <= 1}
                      onClick={() => setLibraryPage((p) => Math.max(1, p - 1))}
                    >
                      ‹ Anterior
                    </button>
                    <button
                      type="button"
                      className="md-db-btn md-db-btn--ghost md-db-btn--sm"
                      disabled={safeLibraryPage >= libraryTotalPages}
                      onClick={() => setLibraryPage((p) => Math.min(libraryTotalPages, p + 1))}
                    >
                      Próxima ›
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="md-db-library-scroll">
                {collectionQuery.isLoading ? (
                  <div className="md-db-deck-empty">
                    <strong>Carregando sua coleção...</strong>
                  </div>
                ) : filteredOwned.length === 0 ? (
                  <div className="md-db-deck-empty">
                    <strong>Nenhuma carta encontrada</strong>
                    <p>Tente ajustar a busca ou limpar os filtros ativos.</p>
                  </div>
                ) : (
                  <div id="deck-owned-grid" className="md-db-library-grid">
                    {filteredOwned.map((card) => {
                      const rule = banlistMap.get(card.id);
                      const available = availability(card);

                      const isDraggingThis =
                        dragging?.source === 'library' && dragging.cardId === card.id;

                      return (
                        <article
                          key={card.id}
                          className={`md-db-lib-card md-db-lib-card--pure${
                            isDraggingThis ? ' is-drag-source' : ''
                          }`}
                          title={`${cardNames.name(card)} (${available} disponível${available > 1 ? 'is' : ''}) — arraste ou clique para adicionar`}
                        >
                          <button
                            type="button"
                            className="md-db-card-art-btn"
                            disabled={!selectedDeckId}
                            aria-label={`Adicionar ${cardNames.name(card)} ao deck (${available} disponível)`}
                            onPointerDown={(e) =>
                              available > 0 && startPointerTracking(e, {
                                source: 'library',
                                cardId: card.id,
                                name: card.name,
                                imageUrl: card.imageUrl,
                              })
                            }
                            onClick={() => {
                              if (shouldSuppressClick()) return;
                              addCard(card);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setDetailCard(card);
                            }}
                          >
                            {card.imageUrl ? (
                              <img
                                src={card.imageUrl}
                                alt={cardNames.name(card)}
                                loading="lazy"
                                draggable={false}
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="md-db-card-no-art">✦</span>
                            )}
                            <span className="md-db-card-qty-badge">×{available}</span>
                            <BanlistBadge status={rule?.status} />
                          </button>
                          <button
                            type="button"
                            className="md-db-card-info-btn"
                            title={`Ver detalhes de ${cardNames.name(card)}`}
                            aria-label={`Ver detalhes de ${cardNames.name(card)}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailCard(card);
                            }}
                          >
                            i
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          {dragging ? (
            <div ref={ghostRef} className="md-db-drag-ghost" aria-hidden="true">
              {dragging.imageUrl ? (
                <img src={dragging.imageUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="md-db-card-no-art">✦</span>
              )}
            </div>
          ) : null}
        </div>
      )}

      <CardDetailModal
        card={detailCard}
        elevated
        onClose={() => setDetailCard(null)}
        onAddToDeck={
          detailCard && isEditing
            ? (card) => {
                const match = ownedCatalogMap.get(card.id);
                if (match) addCard(match);
              }
            : undefined
        }
        onRemoveFromDeck={
          detailCard && isEditing && (copiesInDeckMap.get(detailCard.id) ?? 0) > 0
            ? (card) => {
                const section: DeckSection =
                  side.some((c) => c.cardId === card.id) && activeSection === 'side'
                    ? 'side'
                    : isExtraDeckCard(card)
                      ? 'extra'
                      : main.some((c) => c.cardId === card.id)
                        ? 'main'
                        : side.some((c) => c.cardId === card.id)
                          ? 'side'
                          : activeSection;
                removeOne(section, card.id);
              }
            : undefined
        }
      />

      {deckboxPickerDeck ? (
        <div
          className="md-deckbox-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Escolher Deckbox para ${deckboxPickerDeck.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeckboxPickerDeck(null);
          }}
        >
          <div className="md-deckbox-modal">
            <header className="md-deckbox-modal-head">
              <div>
                <h3>Trocar Deckbox</h3>
                <p>
                  Escolha a aparência exclusiva do deck <strong>{deckboxPickerDeck.name}</strong>.
                </p>
              </div>
              <button
                type="button"
                className="md-db-icon-btn"
                aria-label="Fechar"
                onClick={() => setDeckboxPickerDeck(null)}
              >
                ✕
              </button>
            </header>

            <div className="md-deckbox-modal-body">
              {cosmeticsQuery.isLoading ? (
                <div className="md-db-deck-empty">
                  <strong>Carregando suas Deckboxes...</strong>
                </div>
              ) : (
                <div className="md-deckbox-grid">
                  <button
                    type="button"
                    className={`md-deckbox-option${!deckboxPickerDeck.deckboxKey ? ' is-selected' : ''}`}
                    disabled={deckboxMutation.isPending}
                    onClick={() =>
                      deckboxMutation.mutate({ deckId: deckboxPickerDeck.id, key: null })
                    }
                  >
                    <div className="md-deckbox-option-preview">
                      <div className="md-deck-card-box-default" aria-hidden="true">
                        <span>𓂀</span>
                        <small>DECK BOX</small>
                      </div>
                    </div>
                    <span className="md-deckbox-option-name">Deckbox Padrão</span>
                    {!deckboxPickerDeck.deckboxKey ? (
                      <span className="md-deckbox-option-badge">Equipada</span>
                    ) : null}
                  </button>

                  {ownedDeckboxes.map((item) => {
                    const isSelected = deckboxPickerDeck.deckboxKey === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`md-deckbox-option${isSelected ? ' is-selected' : ''}`}
                        disabled={deckboxMutation.isPending}
                        onClick={() =>
                          deckboxMutation.mutate({ deckId: deckboxPickerDeck.id, key: item.key })
                        }
                      >
                        <div className="md-deckbox-option-preview">
                          {item.imageUrl ? (
                            <img src={item.imageUrl} alt={item.name} loading="lazy" />
                          ) : (
                            <div className="md-deck-card-box-default" aria-hidden="true">
                              <span>𓂀</span>
                              <small>DECK BOX</small>
                            </div>
                          )}
                        </div>
                        <span className="md-deckbox-option-name">{item.name}</span>
                        {isSelected ? (
                          <span className="md-deckbox-option-badge">Equipada</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <footer className="md-deckbox-modal-foot">
              <button
                type="button"
                className="md-db-btn md-db-btn--ghost md-db-btn--sm"
                onClick={() => {
                  setDeckboxPickerDeck(null);
                  navigate('/loja');
                }}
              >
                Ver mais Deckboxes na Loja →
              </button>
              <button
                type="button"
                className="md-db-btn md-db-btn--primary md-db-btn--sm"
                onClick={() => setDeckboxPickerDeck(null)}
              >
                Fechar
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      <DeckShareImageDialog preview={sharePreview} onClose={closeSharePreview} />
    </section>
  );
}
