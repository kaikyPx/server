import type { GameCardItem } from '@/features/collection/services/collection.service';

export interface DeckLibraryFilters {
  type: string;
  attribute: string;
  race: string;
  level: string;
  atk: string;
  def: string;
}

const lower = (value: string | null | undefined) => String(value ?? '').trim().toLowerCase();
const has = (text: string, ...terms: string[]) => terms.some(term => text.includes(term));

// Mesmas categorias da loja. Não usa preço nem modifica a coleção ou o deck.
export function matchesDeckLibraryType(card: GameCardItem, filter: string): boolean {
  const type = lower(card.type), frame = lower(card.frameType);
  const monster = has(type, 'monster', 'monstro');
  const normal = /normal.*monster|monstro.*normal/.test(type) || ['normal', 'normal_pendulum'].includes(frame);
  switch (filter) {
    case 'all': return true;
    case 'monster': return monster;
    case 'normal_monster': return normal && !has(type, 'effect', 'efeito');
    case 'effect_monster': return monster && !normal && (has(type, 'effect', 'efeito', 'gemini monster', 'spirit monster', 'toon monster', 'union monster') || ['effect', 'effect_pendulum', 'ritual_pendulum'].includes(frame));
    case 'spell': return has(type, 'spell', 'magia');
    case 'trap': return has(type, 'trap', 'armadilha');
    case 'extra': return has(`${type} ${frame}`, 'fusion', 'synchro', 'xyz', 'link');
    default: return false;
  }
}

export function matchesDeckLibraryFilters(card: GameCardItem, filters: DeckLibraryFilters): boolean {
  if (!matchesDeckLibraryType(card, filters.type)) return false;
  if (filters.attribute !== 'all' && lower(card.attribute) !== lower(filters.attribute)) return false;
  if (filters.race !== 'all' && lower(card.race) !== lower(filters.race)) return false;
  if (filters.level !== 'all' && (card.level == null || Number(card.level) !== Number(filters.level))) return false;
  if (filters.atk !== 'all' && (card.atk == null || Number(card.atk) < Number(filters.atk))) return false;
  if (filters.def !== 'all' && (card.def == null || Number(card.def) < Number(filters.def))) return false;
  return true;
}

function compareNullable(a: number | null | undefined, b: number | null | undefined, ascending: boolean): number {
  // Estatísticas desconhecidas (incluindo ATK ?) e cartas sem estatística ficam por último.
  const valid = (v: number | null | undefined): v is number => v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
  if (!valid(a) || !valid(b)) return Number(valid(b)) - Number(valid(a));
  return ascending ? Number(a) - Number(b) : Number(b) - Number(a);
}

export function compareDeckLibraryStats(a: GameCardItem, b: GameCardItem, sort: string): number {
  switch (sort) {
    case 'attack': case 'attack_asc': return compareNullable(a.atk, b.atk, sort.endsWith('_asc'));
    case 'defense': case 'defense_asc': return compareNullable(a.def, b.def, sort.endsWith('_asc'));
    case 'level': case 'level_asc': return compareNullable(a.level, b.level, sort.endsWith('_asc'));
    default: return 0;
  }
}
