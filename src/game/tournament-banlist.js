'use strict';

// Uma lista independente e imutável por torneio. A lista global nunca é
// consultada ao validar um snapshot: alterações administrativas futuras não
// podem mudar as regras de um torneio já publicado.
const { STATUS_META, getCardCopyIdentity, getCardBanlistInfo, validateDeckCardLimits } = require('./banlist');
const { normalizeTournamentAttribute } = require('./tournament-attribute');
const LOCKED_FORBIDDEN_ID = 61740673;

function tournamentBanlistError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function normalizeTournamentOverrides(raw) {
  if (!Array.isArray(raw) || raw.length > 600) throw tournamentBanlistError('A banlist deve conter até 600 alterações de cartas.');
  const overrides = new Map();
  for (const item of raw) {
    const id = Number(item?.cardId);
    const status = item?.status;
    if (!Number.isSafeInteger(id) || id <= 0 || !STATUS_META[status] || overrides.has(id)) {
      throw tournamentBanlistError('A banlist personalizada contém carta, status ou ID repetido inválido.');
    }
    if (id === LOCKED_FORBIDDEN_ID && status !== 'forbidden') {
      throw tournamentBanlistError('Imperial Order permanece proibida por política do MetaDuel.');
    }
    overrides.set(id, status);
  }
  return overrides;
}

function createTournamentBanlist(cards, config = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw tournamentBanlistError('Configuração de banlist inválida.');
  const { mode = 'global', overrides = [] } = config;
  if (!['global', 'unlimited'].includes(mode)) throw tournamentBanlistError('Base da banlist do torneio inválida.');
  const changes = normalizeTournamentOverrides(overrides);
  const existing = new Set(cards.filter(c => Boolean(c.is_in_game)).map(c => Number(c.id)));
  for (const id of changes.keys()) if (!existing.has(id)) throw tournamentBanlistError(`Carta #${id} não está habilitada no catálogo.`);
  const changedIdentity = new Map();
  const canonicalById = new Map(cards.filter(c => Boolean(c.is_in_game)).map(c => [Number(c.id), getCardCopyIdentity(c.id, c.name)]));
  const imperialIdentity = canonicalById.get(LOCKED_FORBIDDEN_ID) || 'imperial order';
  for (const [id, status] of changes) {
    const identity = canonicalById.get(id);
    if (identity === imperialIdentity && status !== 'forbidden') throw tournamentBanlistError('Imperial Order permanece proibida.');
    if (changedIdentity.has(identity) && changedIdentity.get(identity) !== status) {
      throw tournamentBanlistError('Impressões da mesma carta devem ter a mesma restrição.');
    }
    changedIdentity.set(identity, status);
  }
  const rules = cards.filter(c => Boolean(c.is_in_game)).map(card => {
    const cardId = Number(card.id), name = String(card.name);
    const identity = getCardCopyIdentity(cardId, name);
    const status = identity === imperialIdentity ? 'forbidden'
      : (changedIdentity.get(identity) || (mode === 'global' ? getCardBanlistInfo(cardId, name).status : 'unlimited'));
    return { cardId, name, status };
  });
  return { version: 1, mode, rules };
}

function parseTournamentBanlist(value) {
  if (value == null) return null; // Torneios legados mantêm a banlist global.
  const result = typeof value === 'string' ? JSON.parse(value) : value;
  if (result?.version !== 1 || !Array.isArray(result.rules)) throw new Error('Snapshot de banlist de torneio corrompido.');
  if (result.requiredAttribute != null) normalizeTournamentAttribute(result.requiredAttribute);
  return result;
}

function createTournamentBanlistResolver(snapshot) {
  if (!snapshot) return getCardBanlistInfo;
  const byId = new Map();
  const byIdentity = new Map();
  for (const entry of snapshot.rules) {
    const cardId = Number(entry.cardId);
    if (!Number.isSafeInteger(cardId) || !STATUS_META[entry.status]) throw new Error('Banlist do torneio contém entradas inválidas.');
    const rule = { cardId, name: entry.name, status: entry.status, ...STATUS_META[entry.status] };
    byId.set(cardId, rule);
    const identity = getCardCopyIdentity(cardId, entry.name);
    if (identity) {
      const prev = byIdentity.get(identity);
      if (!prev || rule.maxCopies < prev.maxCopies) byIdentity.set(identity, rule);
    }
  }
  return (id, name = '') => {
    const cardId = Number(id);
    if (getCardCopyIdentity(cardId, name) === getCardCopyIdentity(LOCKED_FORBIDDEN_ID)) return { cardId, name, status: 'forbidden', ...STATUS_META.forbidden };
    const candidate = byId.get(cardId);
    const alias = byIdentity.get(getCardCopyIdentity(cardId, name));
    const rule = candidate && alias && alias.maxCopies < candidate.maxCopies ? alias : (candidate || alias);
    // Não se pode introduzir carta desconhecida após publicar o torneio.
    return rule || { cardId, name, status: 'forbidden', ...STATUS_META.forbidden };
  };
}

function validateTournamentDeck(totals, names, snapshot) {
  return validateDeckCardLimits(totals, names, createTournamentBanlistResolver(snapshot));
}

function publicTournamentBanlist(snapshot) {
  if (!snapshot) return { custom: false, mode: 'legacy', entries: [] };
  // Exibição por identidade: várias edições/ilustrações compartilham o limite
  // do deck, portanto devem aparecer como uma única entrada para o jogador.
  const byIdentity = new Map();
  for (const rule of snapshot.rules) {
    if (rule.status === 'unlimited') continue;
    const identity = getCardCopyIdentity(rule.cardId, rule.name);
    const entry = { cardId: Number(rule.cardId), name: String(rule.name), status: rule.status,
      maxCopies: STATUS_META[rule.status].maxCopies, copyIdentity: identity };
    const previous = byIdentity.get(identity);
    if (!previous || entry.maxCopies < previous.maxCopies) byIdentity.set(identity, entry);
  }
  const rank = { forbidden: 0, limited: 1, 'semi-limited': 2 };
  const entries = [...byIdentity.values()].sort((a, b) =>
    rank[a.status] - rank[b.status] || a.name.localeCompare(b.name, 'pt-BR'));
  return { custom: true, mode: snapshot.mode, entries, totalCards: snapshot.rules.length };
}

module.exports = { LOCKED_FORBIDDEN_ID, normalizeTournamentOverrides, createTournamentBanlist,
  parseTournamentBanlist, createTournamentBanlistResolver, validateTournamentDeck, publicTournamentBanlist };
