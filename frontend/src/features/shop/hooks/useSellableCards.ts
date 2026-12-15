import { useMemo, useState } from 'react';
import type { GameCardItem } from '@/features/collection/services/collection.service';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import {
  type CardFilterValues,
  DEFAULT_CARD_FILTERS,
} from '@/features/shop/components/shopCardFilterOptions';

const RARITY_SELL_PRICES: Record<string, number> = {
  common: 300,
  rare: 800,
  'super rare': 1500,
  'ultra rare': 2500,
  'secret rare': 3500,
};

export interface SellableEntry {
  card: GameCardItem;
  rarity: string;
  ownedQty: number;
  variantMax: number;
  requiredCopies: number;
  unitSellPrice: number;
}

const has = (text: string, ...terms: string[]) => terms.some((t) => text.includes(t));

/** Espelha no cliente o filtro de tipo de GET /api/shop/catalog (shop-monster-filter.js). */
function matchesType(card: GameCardItem, type: string): boolean {
  if (type === 'all') return true;
  const cardType = String(card.type || '').toLowerCase();
  const frame = String(card.frameType || '').toLowerCase();
  const isMonster = has(cardType, 'monster', 'monstro');
  const isNormal = /normal.*monster/.test(cardType) || ['normal', 'normal_pendulum'].includes(frame);
  switch (type) {
    case 'monster':
      return isMonster;
    case 'spell':
      return has(cardType, 'spell', 'magia');
    case 'trap':
      return has(cardType, 'trap', 'armadilha');
    case 'normal_monster':
      return isNormal && !has(cardType, 'effect', 'efeito');
    case 'effect_monster':
      return (
        isMonster &&
        !/normal.*monster/.test(cardType) &&
        (has(cardType, 'effect', 'efeito', 'gemini monster', 'spirit monster', 'toon monster', 'union monster') ||
          ['effect', 'effect_pendulum', 'ritual_pendulum'].includes(frame))
      );
    case 'extra':
      return (
        has(frame, 'fusion', 'synchro', 'xyz', 'link') ||
        has(cardType, 'fusion', 'synchro', 'xyz', 'link monster')
      );
    default:
      return true;
  }
}

function matchesFilters(card: GameCardItem, f: CardFilterValues): boolean {
  if (!matchesType(card, f.type)) return false;
  if (f.attribute !== 'all' && String(card.attribute || '').toLowerCase() !== f.attribute.toLowerCase()) {
    return false;
  }
  if (f.race !== 'all' && !String(card.race || '').toLowerCase().includes(f.race.toLowerCase())) {
    return false;
  }
  if (f.level !== 'all' && Number(card.level) !== Number(f.level)) return false;
  return true;
}

/** Nulos sempre no fim, como no ORDER BY do catálogo. */
function compareNullable(a: number | null | undefined, b: number | null | undefined, desc: boolean) {
  const aNull = a == null;
  const bNull = b == null;
  if (aNull || bNull) return aNull === bNull ? 0 : aNull ? 1 : -1;
  return desc ? Number(b) - Number(a) : Number(a) - Number(b);
}

/**
 * Cartas da coleção que podem ser vendidas agora (descontando as cópias reservadas em decks),
 * com busca e os mesmos filtros/ordenações de Cartas Avulsas, aplicados localmente.
 */
export function useSellableCards(cards: GameCardItem[] | undefined) {
  const cardNames = useCardNames();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<CardFilterValues>(DEFAULT_CARD_FILTERS);

  const ownedByCardId = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of cards ?? []) map.set(c.id, (map.get(c.id) ?? 0) + Number(c.quantity || 0));
    return map;
  }, [cards]);

  const available = useMemo<SellableEntry[]>(() => {
    const out: SellableEntry[] = [];
    for (const card of cards ?? []) {
      const ownedQty = Math.max(0, Number(card.quantity || 0));
      if (ownedQty <= 0) continue;
      const requiredCopies = Math.max(0, Number(card.requiredCopies || 0));
      const totalOwned = ownedByCardId.get(card.id) ?? ownedQty;
      const variantMax = Math.min(ownedQty, Math.max(0, totalOwned - requiredCopies));
      if (variantMax <= 0) continue;
      const rarity = String(card.rarity || 'common').toLowerCase();
      out.push({
        card,
        rarity,
        ownedQty,
        variantMax,
        requiredCopies,
        unitSellPrice: RARITY_SELL_PRICES[rarity] ?? 300,
      });
    }
    return out;
  }, [cards, ownedByCardId]);

  const entries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = available.filter(({ card }) => {
      if (
        q &&
        !(
          cardNames.matches(card, q) ||
          String(card.rarity || '').toLowerCase().includes(q) ||
          String(card.type || '').toLowerCase().includes(q) ||
          String(card.archetype || '').toLowerCase().includes(q) ||
          String(card.id) === q
        )
      ) {
        return false;
      }
      return matchesFilters(card, filters);
    });

    const byName = (a: SellableEntry, b: SellableEntry) =>
      cardNames.name(a.card).localeCompare(cardNames.name(b.card), 'pt-BR') || a.card.id - b.card.id;
    const comparators: Record<string, (a: SellableEntry, b: SellableEntry) => number> = {
      attack: (a, b) => compareNullable(a.card.atk, b.card.atk, true),
      attack_asc: (a, b) => compareNullable(a.card.atk, b.card.atk, false),
      defense: (a, b) => compareNullable(a.card.def, b.card.def, true),
      defense_asc: (a, b) => compareNullable(a.card.def, b.card.def, false),
      level: (a, b) => compareNullable(a.card.level, b.card.level, true),
      level_asc: (a, b) => compareNullable(a.card.level, b.card.level, false),
      price_asc: (a, b) => a.unitSellPrice - b.unitSellPrice,
      price_desc: (a, b) => b.unitSellPrice - a.unitSellPrice,
    };
    const primary = comparators[filters.sort];
    return [...filtered].sort((a, b) => (primary ? primary(a, b) : 0) || byName(a, b));
  }, [available, search, filters, cardNames]);

  const isFiltered =
    search.trim() !== '' ||
    (Object.keys(DEFAULT_CARD_FILTERS) as Array<keyof CardFilterValues>).some(
      (k) => filters[k] !== DEFAULT_CARD_FILTERS[k],
    );

  return {
    entries,
    search,
    setSearch,
    filters,
    setFilter: (key: keyof CardFilterValues, value: string) =>
      setFilters((prev) => ({ ...prev, [key]: value })),
    resetFilters: () => {
      setSearch('');
      setFilters(DEFAULT_CARD_FILTERS);
    },
    isFiltered,
  };
}
