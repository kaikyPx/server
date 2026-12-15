'use strict';

// Snapshot da lista oficial Yu-Gi-Oh! TCG Advanced Format, efetiva em 19/10/2026.
// O MetaDuel limita esta configuração às cartas que podem existir no catálogo ativo.
const { readIndex } = require('../../engine/ocgcore/catalog');

const BANLIST_FORMAT = 'Duel Format';
const BANLIST_EFFECTIVE_DATE = '2026-10-19';
const BANLIST_SOURCE_URL = 'https://www.yugioh-card.com/en/limited/list_2026-10-19/';

const STATUS_META = Object.freeze({
  forbidden: Object.freeze({ label: 'Proibida', shortLabel: 'PROIBIDA', maxCopies: 0, description: 'Não pode entrar no Main, Extra ou Side Deck.' }),
  limited: Object.freeze({ label: 'Limitada', shortLabel: 'LIMITADA ×1', maxCopies: 1, description: 'Máximo de 1 cópia da carta, somando todas as versões e as seções Main, Extra e Side.' }),
  'semi-limited': Object.freeze({ label: 'Semi-limitada', shortLabel: 'SEMI ×2', maxCopies: 2, description: 'Máximo de 2 cópias da carta, somando todas as versões e as seções Main, Extra e Side.' }),
  unlimited: Object.freeze({ label: 'Livre', shortLabel: 'LIVRE ×3', maxCopies: 3, description: 'Máximo padrão de 3 cópias da carta, independentemente da versão/impressão, somando Main, Extra e Side.' })
});

// Entradas da lista oficial que correspondem ao pool clássico habilitado no MetaDuel.
// Cartas não listadas são consideradas Livres (máximo 3). Os IDs são passcodes oficiais.
const BANLIST_ENTRIES = Object.freeze([
  { cardId: 80604091, name: 'Ultimate Offering', status: 'forbidden' },
  // Proibida por política do MetaDuel: mantém registro e símbolo, nunca pode integrar decks.
  { cardId: 61740673, name: 'Imperial Order', status: 'forbidden' },

  { cardId: 7902349, name: 'Left Arm of the Forbidden One', status: 'limited' },
  { cardId: 44519536, name: 'Left Leg of the Forbidden One', status: 'limited' },
  { cardId: 70903634, name: 'Right Arm of the Forbidden One', status: 'limited' },
  { cardId: 8124921, name: 'Right Leg of the Forbidden One', status: 'limited' },
  { cardId: 33396948, name: 'Exodia the Forbidden One', status: 'limited' },
  { cardId: 72892473, name: 'Card Destruction', status: 'limited' },
  { cardId: 18144506, name: "Harpie's Feather Duster", status: 'limited' },
  { cardId: 83764718, name: 'Monster Reborn', status: 'limited' },
  { cardId: 41420027, name: 'Solemn Judgment', status: 'limited' },
  { cardId: 55144522, name: 'Pot of Greed', status: 'forbidden' },
  { cardId: 19613556, name: 'Heavy Storm', status: 'limited' },
  { cardId: 42703248, name: 'Giant Trunade', status: 'limited' },
  { cardId: 79571449, name: 'Graceful Charity', status: 'limited' },
  { cardId: 12580477, name: 'Raigeki', status: 'limited' },
  { cardId: 53129443, name: 'Dark Hole', status: 'limited' },
  { cardId: 44095762, name: 'Mirror Force', status: 'limited' },
  { cardId: 4031928, name: 'Change of Heart', status: 'limited' },
  { cardId: 85602018, name: 'Last Will', status: 'limited' },
  { cardId: 12607053, name: 'Waboku', status: 'limited' },
  
  { cardId: 72302403, name: 'Swords of Revealing Light', status: 'semi-limited' },
  { cardId: 98069388, name: 'Horn of Heaven', status: 'semi-limited' },
  { cardId: 82732705, name: 'Skill Drain', status: 'semi-limited' }
].map(entry => Object.freeze({ ...entry, ...STATUS_META[entry.status] })));

function normalizeCardName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'").replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase();
}

// Identidade de jogo da carta, independente da impressão/arte. Variantes que
// compartilham o nome canônico contam para o mesmo limite de cópias. Sufixos
// explícitos de arte alternativa também não criam uma carta nova.
function normalizeCardIdentity(value) {
  const canonical = String(value || '')
    .replace(/\s*\((?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\)\s*$/i, '')
    .replace(/\s*\[(?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\]\s*$/i, '')
    .replace(/\s*[-–—:]?\s*(?:alternate|alternative|alt)\s*(?:art|artwork|illustration)(?:\s*(?:#|no\.?)?\s*\d+)?\s*$/i, '');
  return normalizeCardName(canonical);
}

// Personalizações definidas pelo administrador, carregadas do MySQL no bootstrap.
// A identidade de carta é o passcode oficial; restrições são aplicadas em todas
// as impressões que compartilham o mesmo nome através do validador de decks.
// Use trusted native metadata, not the localized MySQL display name or the art ID.
function getCardCopyIdentity(cardId, cardName = '') {
  const id = Number(cardId);
  const index = readIndex();
  let card = index.get(id);
  const seen = new Set();
  while (card?.alias && index.has(card.alias) && !seen.has(card.id)) {
    seen.add(card.id);
    card = index.get(card.alias);
  }
  return normalizeCardIdentity(card?.name || cardName) || `id:${card?.id || id}`;
}

let adminOverrides = new Map();
let overridesByIdentity = new Map();
function replaceAdminBanlistOverrides(rows) {
  const updated = new Map();
  for (const row of rows) {
    const id = Number(row.cardId ?? row.card_id);
    const status = row.status;
    if (!Number.isSafeInteger(id) || id <= 0 || !STATUS_META[status]) throw new Error('Override de banlist inválido.');
    if (id === 61740673 && status !== 'forbidden') throw new Error('Imperial Order permanece proibida por política do jogo.');
    updated.set(id, { cardId: id, name: String(row.name || ''), status, ...STATUS_META[status] });
  }
  const grouped = new Map();
  for (const item of updated.values()) {
    const key = getCardCopyIdentity(item.cardId, item.name);
    if (key === getCardCopyIdentity(61740673) && item.status !== 'forbidden') throw new Error('Imperial Order permanece proibida por política do jogo.');
    const previous = grouped.get(key);
    if (!previous || item.maxCopies < previous.maxCopies) grouped.set(key, item);
  }
  adminOverrides = updated;
  overridesByIdentity = grouped;
}
function getOriginalCardBanlistInfo(cardId, cardName='') {
  const id = Number(cardId);
  return entriesById.get(id) || entriesByName.get(normalizeCardName(cardName))
    || entriesByIdentity.get(getCardCopyIdentity(id, cardName))
    || { cardId: Number.isSafeInteger(id) ? id : null, name: String(cardName || ''), status: 'unlimited', ...STATUS_META.unlimited };
}
const entriesById = new Map(BANLIST_ENTRIES.map(entry => [Number(entry.cardId), entry]));
const entriesByName = new Map(BANLIST_ENTRIES.map(entry => [normalizeCardName(entry.name), entry]));
const entriesByIdentity = new Map(BANLIST_ENTRIES.map(entry => [normalizeCardIdentity(entry.name), entry]));

function getCardBanlistInfo(cardId, cardName = '') {
  const id = Number(cardId);
  const original = getOriginalCardBanlistInfo(id, cardName);
  const identity = getCardCopyIdentity(id, cardName);
  const override = overridesByIdentity.get(identity) || (!cardName ? adminOverrides.get(id) : undefined);
  if (override) return { ...override, name: cardName || override.name || original.name };
  return original;
}

function describeCopyLimit(info, cardName = '') {
  const name = String(cardName || info.name || `Carta #${info.cardId || '?'}`);
  if (info.status === 'forbidden') return `${name} está Proibida na lista TCG Advanced (19/10/2026) e não pode ser usada em decks.`;
  return `${name} é ${info.label.toLowerCase()} na lista TCG Advanced (19/10/2026): máximo de ${info.maxCopies} cópia(s) da mesma carta, independentemente da versão, no deck inteiro.`;
}

function validateDeckCardLimits(totalsByCard, namesByCard = new Map(), resolveRule = getCardBanlistInfo) {
  // Agrega antes por identidade/nome canônico, não pelo ID da impressão. Isso
  // combina versões alternativas da mesma carta entre Main, Extra e Side Deck.
  const grouped = new Map();
  for (const [rawId, rawCount] of totalsByCard.entries()) {
    const cardId = Number(rawId);
    const count = Number(rawCount || 0);
    if (count <= 0) continue;
    const cardName = namesByCard.get(cardId) || namesByCard.get(rawId) || readIndex().get(cardId)?.name || '';
    const identity = getCardCopyIdentity(cardId, cardName);
    const rule = resolveRule(cardId, cardName);
    const existing = grouped.get(identity) || { cardId, count: 0, name: cardName || `Carta #${cardId}`, info: rule };
    existing.count += count;
    // A restrição mais rígida aplicada a qualquer impressão do mesmo nome vale
    // para todas as suas versões.
    if (Number(rule.maxCopies) < Number(existing.info.maxCopies)) existing.info = rule;
    if (!existing.name && cardName) existing.name = cardName;
    grouped.set(identity, existing);
  }
  for (const group of grouped.values()) {
    if (group.count > group.info.maxCopies) {
      return {
        ok: false, cardId: group.cardId, count: group.count,
        maxCopies: group.info.maxCopies, status: group.info.status,
        name: group.name || group.info.name || `Carta #${group.cardId}`,
        identity: getCardCopyIdentity(group.cardId, group.name),
        error: describeCopyLimit(group.info, group.name)
      };
    }
  }
  return { ok: true };
}

// Resolve a restrição de cada impressão com a mesma função usada no duelo.
// Só envia entradas restritas, inclusive para IDs/nomes alternativos.
function getResolvedBanlistEntries(cards) {
  return cards.flatMap(card => {
    const cardId = Number(card.id);
    const rule = getCardBanlistInfo(cardId, card.name);
    return rule.status === 'unlimited' ? [] : [{ cardId, name: card.name, status: rule.status, maxCopies: rule.maxCopies }];
  });
}

function getPublicBanlist() {
  const entries = new Map(BANLIST_ENTRIES.map(entry => [Number(entry.cardId), entry]));
  for (const item of adminOverrides.values()) entries.set(Number(item.cardId), item);
  return {
    format: BANLIST_FORMAT,
    effectiveDate: BANLIST_EFFECTIVE_DATE,
    sourceUrl: BANLIST_SOURCE_URL,
    scope: 'Banlist do MetaDuel: regras oficiais iniciais e ajustes administrativos locais. Limites aplicados a todas as impressões da mesma carta.',
    copyIdentityPolicy: 'canonical_name_across_printings',
    rules: { forbidden: 0, limited: 1, 'semi-limited': 2, unlimited: 3 },
    entries: [...entries.values()].map(entry => ({ ...entry, ...getCardBanlistInfo(entry.cardId, entry.name), cardId: entry.cardId, copyIdentity: getCardCopyIdentity(entry.cardId, entry.name) }))
  };
}

module.exports = {
  BANLIST_FORMAT,
  BANLIST_EFFECTIVE_DATE,
  BANLIST_SOURCE_URL,
  BANLIST_ENTRIES,
  replaceAdminBanlistOverrides, getOriginalCardBanlistInfo,
  STATUS_META,
  normalizeCardName,
  normalizeCardIdentity, getCardCopyIdentity,
  getCardBanlistInfo,
  describeCopyLimit,
  validateDeckCardLimits,
  getPublicBanlist, getResolvedBanlistEntries
};
