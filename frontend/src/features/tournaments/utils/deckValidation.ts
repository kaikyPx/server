import { attributeLabel } from './attributes';
import type { DeckCardEntry, DeckDetailResponse, DeckSummary } from '@/features/decks/services/decks.service';
import type {
  BanlistStatus,
  DeckTournamentValidationResult,
  DeckValidationIssue,
  TournamentBanlistEntry,
  TournamentCardOption,
} from '@/features/tournaments/types/tournaments.types';

const LOCKED_FORBIDDEN_ID = 61740673;

const STATUS_MAX_COPIES: Record<BanlistStatus, number> = {
  forbidden: 0,
  limited: 1,
  'semi-limited': 2,
};

const STATUS_LABEL_PT: Record<BanlistStatus, string> = {
  forbidden: 'Proibida',
  limited: 'Limitada',
  'semi-limited': 'Semi-limitada',
};

const STATUS_ORDER: Record<BanlistStatus, number> = {
  forbidden: 0,
  limited: 1,
  'semi-limited': 2,
};

export function normalizeCardIdentity(value: string): string {
  const canonical = String(value || '')
    .replace(/\s*\((?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\)\s*$/i, '')
    .replace(/\s*\[(?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\]\s*$/i, '')
    .replace(/\s*[-–—:]?\s*(?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\s*$/i, '');

  return canonical
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isBanlistStatus(value: string): value is BanlistStatus {
  return value === 'forbidden' || value === 'limited' || value === 'semi-limited';
}

export function consolidateBanlistEntries(
  rawEntries: Array<{ cardId?: number; id?: number; name?: string; status: string; maxCopies?: number; copyIdentity?: string }>,
): TournamentBanlistEntry[] {
  const unique = new Map<string, TournamentBanlistEntry>();

  for (const rule of rawEntries) {
    if (!isBanlistStatus(rule.status)) continue;
    const cardId = Number(rule.cardId ?? rule.id ?? 0);
    const name = String(rule.name || `Carta #${cardId}`);
    const identity = rule.copyIdentity || normalizeCardIdentity(name) || `id:${cardId}`;
    const maxCopies = STATUS_MAX_COPIES[rule.status];
    const current = unique.get(identity);
    if (!current || maxCopies < current.maxCopies) {
      unique.set(identity, {
        cardId,
        name,
        status: rule.status,
        maxCopies, copyIdentity: rule.copyIdentity,
      });
    }
  }

  return [...unique.values()].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name, 'pt-BR'),
  );
}

function extractDeckCards(detail: DeckDetailResponse | undefined): {
  main: DeckCardEntry[];
  extra: DeckCardEntry[];
  side: DeckCardEntry[];
} {
  const source = detail?.deck?.cards ?? detail?.cards;
  return {
    main: Array.isArray(source?.main) ? source.main : [],
    extra: Array.isArray(source?.extra) ? source.extra : [],
    side: Array.isArray(source?.side) ? source.side : [],
  };
}

export function validateDeckForTournament(params: {
  deckSummary?: DeckSummary | null;
  deckDetail?: DeckDetailResponse | null;
  banlistEntries: TournamentBanlistEntry[];
  tournamentCards?: TournamentCardOption[];
  requiredAttribute?: string | null;
}): DeckTournamentValidationResult {
  const { deckSummary, deckDetail, banlistEntries, tournamentCards, requiredAttribute } = params;
  const issues: DeckValidationIssue[] = [];

  const sections = extractDeckCards(deckDetail ?? undefined);
  const allEntries = [...sections.main, ...sections.extra, ...sections.side];
  if (requiredAttribute) {
    if (!deckDetail) issues.push({ code: 'attribute', message: 'Carregue as cartas do deck para validar o atributo obrigatório.' });
    const seen = new Set<number>();
    for (const card of allEntries) {
      const type = String(card.type || '').trim().toLowerCase();
      if (type === 'spell card' || type === 'trap card') continue;
      if (type.includes('monster') && String(card.attribute || '').trim().toUpperCase() === requiredAttribute) continue;
      const cardId = Number(card.cardId ?? card.id ?? 0);
      if (seen.has(cardId)) continue;
      seen.add(cardId);
      issues.push({ code: 'attribute', cardId, cardName: card.name, message: `${card.name}: somente monstros de ${attributeLabel(requiredAttribute)} são permitidos neste torneio.` });
    }
  }

  const mainCount = deckDetail
    ? sections.main.reduce((sum, c) => sum + Number(c.quantity ?? 1), 0)
    : Number(deckSummary?.mainCount ?? 0);
  const extraCount = deckDetail
    ? sections.extra.reduce((sum, c) => sum + Number(c.quantity ?? 1), 0)
    : Number(deckSummary?.extraCount ?? 0);
  const sideCount = deckDetail
    ? sections.side.reduce((sum, c) => sum + Number(c.quantity ?? 1), 0)
    : Number(deckSummary?.sideCount ?? 0);

  if (mainCount < 40 || mainCount > 60) {
    issues.push({
      code: 'size',
      message: `O Main Deck precisa ter entre 40 e 60 cartas (atual: ${mainCount}).`,
    });
  }
  if (extraCount > 15) {
    issues.push({
      code: 'size',
      message: `O Extra Deck não pode ultrapassar 15 cartas (atual: ${extraCount}).`,
    });
  }
  if (sideCount > 15) {
    issues.push({
      code: 'size',
      message: `O Side Deck não pode ultrapassar 15 cartas (atual: ${sideCount}).`,
    });
  }

  if (Number(deckSummary?.disabledCount ?? 0) > 0) {
    issues.push({
      code: 'disabled',
      message: `Este deck possui ${deckSummary?.disabledCount} carta(s) desabilitada(s) no pool do jogo.`,
    });
  }

  // O endpoint /api/tournaments/cards retorna até 500 cartas habilitadas.
  // Quando a lista está completa (< 500), conseguimos validar diretamente a presença no pool.
  const poolComplete =
    Array.isArray(tournamentCards) && tournamentCards.length > 0 && tournamentCards.length < 500;
  const enabledPoolIds = poolComplete
    ? new Set(tournamentCards.map((c) => Number(c.id)))
    : null;
  const poolNameById = new Map(
    (tournamentCards ?? []).map((c) => [Number(c.id), c.name]),
  );

  // Indexar banlist por ID e por identidade canônica
  const banById = new Map<number, TournamentBanlistEntry>();
  const banByIdentity = new Map<string, TournamentBanlistEntry>();
  for (const entry of banlistEntries) {
    if (entry.cardId > 0) banById.set(entry.cardId, entry);
    const idKey = entry.copyIdentity || normalizeCardIdentity(entry.name);
    if (idKey) {
      const prev = banByIdentity.get(idKey);
      if (!prev || entry.maxCopies < prev.maxCopies) {
        banByIdentity.set(idKey, entry);
      }
    }
  }

  // Somar cópias por identidade canônica (Main + Extra + Side)
  const grouped = new Map<
    string,
    { cardId: number; name: string; count: number; disabled: boolean }
  >();

  for (const card of allEntries) {
    const cardId = Number(card.cardId ?? card.id ?? 0);
    const qty = Number(card.quantity ?? 1);
    if (cardId <= 0 || qty <= 0) continue;
    const name = card.name || poolNameById.get(cardId) || `Carta #${cardId}`;
    const identity = card.copyIdentity || normalizeCardIdentity(name) || `id:${cardId}`;
    const isDisabled = enabledPoolIds !== null && !enabledPoolIds.has(cardId);

    const existing = grouped.get(identity);
    if (existing) {
      existing.count += qty;
      existing.disabled = existing.disabled || isDisabled;
    } else {
      grouped.set(identity, { cardId, name, count: qty, disabled: isDisabled });
    }
  }

  for (const [identity, item] of grouped) {
    if (item.disabled) {
      issues.push({
        code: 'disabled',
        cardId: item.cardId,
        cardName: item.name,
        message: `${item.name}: fora do pool habilitado para torneios.`,
      });
    }

    if (item.cardId === LOCKED_FORBIDDEN_ID) {
      issues.push({
        code: 'banlist',
        cardId: item.cardId,
        cardName: item.name,
        message: `${item.name}: Proibida (0 cópias permitidas, ${item.count} no deck).`,
      });
      continue;
    }

    const byId = banById.get(item.cardId);
    const byName = banByIdentity.get(identity);
    const rule =
      byId && byName
        ? byName.maxCopies < byId.maxCopies
          ? byName
          : byId
        : byId || byName;

    const maxAllowed = rule ? rule.maxCopies : 3;
    if (item.count > maxAllowed) {
      const label = rule ? STATUS_LABEL_PT[rule.status] : 'Limite padrão';
      issues.push({
        code: 'banlist',
        cardId: item.cardId,
        cardName: item.name,
        message:
          maxAllowed === 0
            ? `${item.name}: ${label} (0 cópias permitidas, ${item.count} no deck).`
            : `${item.name}: ${label} (máx. ${maxAllowed}, ${item.count} no deck).`,
      });
    }
  }

  return {
    valid: issues.length === 0,
    mainCount,
    extraCount,
    sideCount,
    issues,
  };
}
