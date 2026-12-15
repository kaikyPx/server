'use strict';

const SET_NAME = 'Tournament Pack: 1st Season';
const SET_SLUG = 'tournament-pack-1st-season';
const TOURNAMENT_CHIPS_PRICE = 10;
const TOURNAMENT_CARDS_PER_PACK = 3;

// Lista oficial do TP1; raridades referem-se à impressão norte-americana do set.
const TOURNAMENT_PACK_CARD_RARITIES = Object.freeze({
  'Mechanicalchaser': 'ultra rare',
  'Axe Raider': 'super rare',
  'Kwagar Hercules': 'super rare',
  'Patrol Robo': 'super rare',
  'White Hole': 'super rare',
  "Elf's Light": 'rare',
  'Steel Shell': 'rare',
  'Blue Medicine': 'rare',
  'Raimei': 'rare',
  'Burning Spear': 'rare',
  'Gust Fan': 'rare',
  'Tiger Axe': 'rare',
  'Goddess with the Third Eye': 'rare',
  'Beastking of the Swamps': 'rare',
  'Versago the Destroyer': 'rare',
  'Wattkid': 'common',
  'Giant Flea': 'common',
  'Bean Soldier': 'common',
  'The Statue of Easter Island': 'common',
  'Corroding Shark': 'common',
  'Wow Warrior': 'common',
  'Winged Dragon, Guardian of the Fortress #2': 'common',
  'Oscillo Hero': 'common',
  'Shining Friendship': 'common',
  'Hercules Beetle': 'common',
  'The Judgement Hand': 'common',
  'Wodan the Resident of the Forest': 'common',
  'Cyber Soldier of Darkworld': 'common',
  'Cockroach Knight': 'common',
  'Kuwagata α': 'common'
});
const TOURNAMENT_PACK_CARD_NAMES = Object.freeze(Object.keys(TOURNAMENT_PACK_CARD_RARITIES));
const TOURNAMENT_PACK_RARITY_WEIGHTS = Object.freeze({ common: 875, rare: 567, 'super rare': 80, 'ultra rare': 35 });

// YGOPRODeck, o catálogo antigo e impressões históricas podem usar nomes alternativos.
// Esses aliases nunca acrescentam cartas ao set: todos apontam para um dos 30 nomes oficiais.
const TOURNAMENT_PACK_CARD_ALIASES = Object.freeze({
  'Wattkid': Object.freeze(['Oscillo Hero #2', 'Oscillo Hero 2']),
  // Nome já traduzido no MySQL; apenas o passcode canônico pode usar este alias.
  'Tiger Axe': Object.freeze(['Tigre do Machado'])
});
const normalizeCardName = value => String(value || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'")
  .replace(/[^a-z0-9]+/g, ' ').trim();
const OFFICIAL_NAME_BY_KEY = new Map(TOURNAMENT_PACK_CARD_NAMES.map(name => [normalizeCardName(name), name]));
for (const [canonicalName, aliases] of Object.entries(TOURNAMENT_PACK_CARD_ALIASES)) {
  for (const alias of aliases) OFFICIAL_NAME_BY_KEY.set(normalizeCardName(alias), canonicalName);
}

function canonicalTournamentPackCardName(value) {
  return OFFICIAL_NAME_BY_KEY.get(normalizeCardName(value)) || null;
}

// A tradução de Tiger Axe nunca pode autorizar um registro com passcode diferente.
function canonicalTournamentPackCardNameForCard(card) {
  if (normalizeCardName(card?.name) === 'tigre do machado'
      && Number(card?.id ?? card?.card_id) !== 49791927) return null;
  return canonicalTournamentPackCardName(card?.name);
}

/**
 * Creates the draw pool from official set results plus already-enabled local cards.
 * API records are accepted only when their ID is enabled in-game; local records backfill
 * partial/missing API results. A single canonical card name can appear only once.
 */
function buildTournamentPackCandidates(apiCards = [], enabledLocalCards = []) {
  const localById = new Map();
  const localByName = new Map();
  for (const row of enabledLocalCards) {
    const id = Number(row?.id ?? row?.card_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    localById.set(id, row);
    const canonicalName = canonicalTournamentPackCardNameForCard(row);
    if (!canonicalName) continue;
    const key = normalizeCardName(canonicalName);
    if (!localByName.has(key)) localByName.set(key, []);
    localByName.get(key).push(row);
  }

  const byOfficialName = new Map();
  for (const card of apiCards) {
    const id = Number(card?.id);
    if (!Number.isSafeInteger(id) || id <= 0 || !localById.has(id)) continue;
    const localRow = localById.get(id);
    const canonicalName = canonicalTournamentPackCardNameForCard(card)
      || canonicalTournamentPackCardNameForCard(localRow);
    if (!canonicalName) continue;
    const key = normalizeCardName(canonicalName);
    if (byOfficialName.has(key)) continue;
    const rarity = TOURNAMENT_PACK_CARD_RARITIES[canonicalName];
    byOfficialName.set(key, {
      id,
      name: canonicalName,
      rarity,
      weight: TOURNAMENT_PACK_RARITY_WEIGHTS[rarity] || TOURNAMENT_PACK_RARITY_WEIGHTS.common,
      source: 'api'
    });
  }

  // Always backfill missing official cards, even when the API returned a partial set.
  for (const canonicalName of TOURNAMENT_PACK_CARD_NAMES) {
    const key = normalizeCardName(canonicalName);
    if (byOfficialName.has(key)) continue;
    const localRow = (localByName.get(key) || [])[0];
    const id = Number(localRow?.id ?? localRow?.card_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const rarity = TOURNAMENT_PACK_CARD_RARITIES[canonicalName];
    byOfficialName.set(key, {
      id,
      name: canonicalName,
      rarity,
      weight: TOURNAMENT_PACK_RARITY_WEIGHTS[rarity] || TOURNAMENT_PACK_RARITY_WEIGHTS.common,
      source: 'local'
    });
  }

  return TOURNAMENT_PACK_CARD_NAMES
    .map(name => byOfficialName.get(normalizeCardName(name)))
    .filter(Boolean);
}

module.exports = {
  SET_NAME, SET_SLUG, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK,
  TOURNAMENT_PACK_CARD_NAMES, TOURNAMENT_PACK_CARD_RARITIES, TOURNAMENT_PACK_RARITY_WEIGHTS,
  TOURNAMENT_PACK_CARD_ALIASES, normalizeCardName, canonicalTournamentPackCardName,
  buildTournamentPackCandidates
};
