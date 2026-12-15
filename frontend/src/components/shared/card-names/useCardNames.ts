import { useQuery, type Query } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import {
  fetchLocalizedCardNames,
  type LocalizedCardNamesResponse,
} from '@/components/shared/card-names/cardNames.service';

/** Carta mínima aceita pelos tradutores (catálogo, coleção, deck, loja ou duelo). */
export type CardNameSource =
  | string
  | {
      id?: number | string | null;
      cardId?: number | string | null;
      name?: string | null;
      description?: string | null;
      desc?: string | null;
    }
  | null
  | undefined;

export interface CardNameLookup {
  /** Nome em português para exibição; cai no nome canônico se não houver tradução. */
  name: (card: CardNameSource, id?: number | null) => string;
  /** Descrição em português para exibição; cai na descrição canônica. */
  description: (card: CardNameSource, id?: number | null) => string;
  /** Busca local que aceita tanto o nome canônico quanto o traduzido. */
  matches: (card: CardNameSource, query: string) => boolean;
  loaded: boolean;
}

interface CardNameMaps {
  byId: Map<number, string>;
  byCanonical: Map<string, string>;
  descriptionsById: Map<number, string>;
  descriptionsByCanonical: Map<string, string>;
}

const ID_KEY = /^\d{1,10}$/;

function buildMaps(data: LocalizedCardNamesResponse | undefined): CardNameMaps {
  const byId = new Map<number, string>();
  const byCanonical = new Map<string, string>();
  const descriptionsById = new Map<number, string>();
  const descriptionsByCanonical = new Map<string, string>();
  const fillById = (target: Map<number, string>, source?: Record<string, string>) => {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (ID_KEY.test(key) && typeof value === 'string' && value.trim()) target.set(Number(key), value.trim());
    }
  };
  const fillByName = (target: Map<string, string>, source?: Record<string, string>) => {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (key && typeof value === 'string' && value.trim()) target.set(key, value.trim());
    }
  };
  fillById(byId, data?.byId);
  fillByName(byCanonical, data?.byCanonicalName);
  fillById(descriptionsById, data?.descriptionsById);
  fillByName(descriptionsByCanonical, data?.descriptionsByCanonicalName);
  return { byId, byCanonical, descriptionsById, descriptionsByCanonical };
}

export function normalizeCardSearch(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim().replace(/\s+/g, ' ');
}

function resolveId(card: CardNameSource, explicit?: number | null): number | null {
  const raw = explicit ?? (card && typeof card === 'object' ? (card.id ?? card.cardId) : null);
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Normaliza termos que restaram em inglês num texto já em português, sem gerar frases
 * híbridas quando o efeito ainda está todo em inglês (mesma regra do legado).
 */
function localizeEffectTerminology(text: string, maps: CardNameMaps): string {
  let result = String(text || '');
  if (!result) return result;
  if (
    !/[ãõçáéíóúâêô]|\b(?:quando|você|esta|carta|oponente|cemitério|invoque|campo|virados|seu|sua)\b/i.test(
      result,
    )
  ) {
    return result;
  }
  result = result
    .replace(/\bSpecial Summon\b/gi, 'Invocar por Invocação-Especial')
    .replace(/\bNormal Summon\b/gi, 'Invocar por Invocação-Normal')
    .replace(/\bFlip Summon\b/gi, 'Invocar por Invocação-Virar')
    .replace(/\bface-up\b/gi, 'com a face para cima')
    .replace(/\bface-down\b/gi, 'com a face para baixo');
  return result.replace(/(["“])([^"”\n]{1,200})(["”])/g, (all, begin: string, name: string, end: string) => {
    const pt = maps.byCanonical.get(name.trim());
    return pt && pt.toLowerCase() !== name.trim().toLowerCase() ? `${begin}${pt}${end}` : all;
  });
}

function createLookup(data: LocalizedCardNamesResponse | undefined): CardNameLookup {
  const maps = buildMaps(data);
  const name: CardNameLookup['name'] = (card, explicitId) => {
    const original = typeof card === 'string' ? card : String(card?.name ?? '');
    // Carta sem nome (oculta/virada) continua sem nome: nunca revelar identidade pelo id.
    if (!original) return original;
    const id = resolveId(card, explicitId);
    if (id !== null) {
      const pt = maps.byId.get(id);
      if (pt) return pt;
    }
    return maps.byCanonical.get(original) ?? original;
  };
  const description: CardNameLookup['description'] = (card, explicitId) => {
    const original =
      typeof card === 'string' ? card : String(card?.description ?? card?.desc ?? '');
    if (card && typeof card === 'object' && !card.name) return original;
    const id = resolveId(card, explicitId);
    const byId = id !== null ? maps.descriptionsById.get(id) : undefined;
    if (byId) return localizeEffectTerminology(byId, maps);
    const canonicalName = card && typeof card === 'object' ? String(card.name ?? '') : '';
    return localizeEffectTerminology(maps.descriptionsByCanonical.get(canonicalName) ?? original, maps);
  };
  const matches: CardNameLookup['matches'] = (card, query) => {
    const term = normalizeCardSearch(query);
    if (!term) return true;
    const canonical = typeof card === 'string' ? card : card?.name;
    return normalizeCardSearch(canonical).includes(term) || normalizeCardSearch(name(card)).includes(term);
  };
  return { name, description, matches, loaded: data !== undefined };
}

const EMPTY_LOOKUP = createLookup(undefined);

// Um único conjunto de mapas por resposta, compartilhado por todos os observadores.
const lookupCache = new WeakMap<LocalizedCardNamesResponse, CardNameLookup>();
function selectLookup(data: LocalizedCardNamesResponse): CardNameLookup {
  let lookup = lookupCache.get(data);
  if (!lookup) {
    lookup = createLookup(data);
    lookupCache.set(data, lookup);
  }
  return lookup;
}

/** Reconsulta quando o servidor avisa que há traduções automáticas a caminho. */
function pendingRefetchInterval(query: Query<LocalizedCardNamesResponse>): number | false {
  const data = query.state.data;
  if (!data || !(Number(data.pendingAutoCount) > 0)) return false;
  const retryAt = Date.parse(data.autoRetryAt || '');
  return Number.isFinite(retryAt) && retryAt > Date.now()
    ? Math.max(30_000, Math.min(86_400_000, retryAt - Date.now() + 2_000))
    : 30_000;
}

/**
 * Nomes e descrições das cartas em português, com cache longo e uma única requisição
 * compartilhada por todas as telas (catálogo, coleção, Deck Lab, loja e duelo).
 */
export function useCardNames(): CardNameLookup {
  const query = useQuery({
    queryKey: queryKeys.cards.localizedNames,
    queryFn: fetchLocalizedCardNames,
    select: selectLookup,
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
    refetchInterval: pendingRefetchInterval,
  });
  return query.data ?? EMPTY_LOOKUP;
}
