'use strict';

const { SET_NAME, SET_SLUG, PACK_CARD_NAMES } = require('./legend-blue-eyes-pack');
const { isShopSingleOnlyCard } = require('./shop-single-only-cards');
const {
  YUGI_SET_NAME,
  YUGI_DECK_SLUG,
  YUGI_DECK_CARD_NAMES,
  normalizeYugiCardName
} = require('./starter-deck-yugi');
const { KAIBA_SET_NAME, KAIBA_DECK_SLUG, KAIBA_DECK_CARD_NAMES } = require('./starter-deck-kaiba');
const { JOEY_SET_NAME, JOEY_DECK_SLUG, JOEY_DECK_CARD_NAMES } = require('./starter-deck-joey');
const { PEGASUS_SET_NAME, PEGASUS_DECK_SLUG, PEGASUS_DECK_CARD_NAMES } = require('./starter-deck-pegasus');
const { SET_NAME: MRD_SET_NAME, SET_SLUG: MRD_SET_SLUG, METAL_RAIDERS_CARD_NAMES } = require('./metal-raiders-pack');
const { SET_NAME: TP1_SET_NAME, SET_SLUG: TP1_SET_SLUG, TOURNAMENT_PACK_CARD_NAMES } = require('./tournament-pack');
const { SET_NAME: TP2_SET_NAME, SET_SLUG: TP2_SET_SLUG, TOURNAMENT_PACK_2_NAMES } = require('./tournament-pack-2');
const { SET_NAME: TP3_SET_NAME, SET_SLUG: TP3_SET_SLUG, TOURNAMENT_PACK_3_NAMES } = require('./tournament-pack-3');
const { SET_NAME: PSV_SET_NAME, SET_SLUG: PSV_SET_SLUG, CARD_NAMES: PSV_CARD_NAMES, LEGACY_NAMES: PSV_LEGACY_NAMES } = require('./pharaohs-servant');
const { SET_NAME: SRL_SET_NAME, SET_SLUG: SRL_SET_SLUG, SPELL_RULER_CARD_NAMES } = require('./spell-ruler-pack');
const { SET_NAME: LON_SET_NAME, SET_SLUG: LON_SET_SLUG, CARD_NAMES: LON_CARD_NAMES } = require('./labyrinth-of-nightmare');

const ALLOWED_SET_NAMES = Object.freeze([SET_NAME, YUGI_SET_NAME, KAIBA_SET_NAME, JOEY_SET_NAME, PEGASUS_SET_NAME, MRD_SET_NAME, TP1_SET_NAME, TP2_SET_NAME, TP3_SET_NAME, SRL_SET_NAME, PSV_SET_NAME, LON_SET_NAME]);
const ALLOWED_SET_SLUGS = Object.freeze([SET_SLUG, YUGI_DECK_SLUG, KAIBA_DECK_SLUG, JOEY_DECK_SLUG, PEGASUS_DECK_SLUG, MRD_SET_SLUG, TP1_SET_SLUG, TP2_SET_SLUG, TP3_SET_SLUG, SRL_SET_SLUG, PSV_SET_SLUG, LON_SET_SLUG]);
const ALLOWED_CARD_NAMES = Object.freeze([...new Set([...PACK_CARD_NAMES, ...YUGI_DECK_CARD_NAMES, ...KAIBA_DECK_CARD_NAMES, ...JOEY_DECK_CARD_NAMES, ...PEGASUS_DECK_CARD_NAMES, ...METAL_RAIDERS_CARD_NAMES, ...TOURNAMENT_PACK_CARD_NAMES, ...TOURNAMENT_PACK_2_NAMES, ...TOURNAMENT_PACK_3_NAMES, ...SPELL_RULER_CARD_NAMES, ...PSV_CARD_NAMES, ...PSV_LEGACY_NAMES, ...LON_CARD_NAMES])]);
const ALLOWED_CARD_NAME_KEYS = new Set(ALLOWED_CARD_NAMES.map(normalizeYugiCardName));

function isAllowedSetName(value) {
  const key = normalizeYugiCardName(value);
  return ALLOWED_SET_NAMES.some(name => normalizeYugiCardName(name) === key);
}

function isAllowedSetCard(card, importedSetIds = new Set()) {
  if (!card || typeof card !== 'object') return false;
  if (isShopSingleOnlyCard(card)) return true;
  const id = Number(card.id ?? card.card_id);
  if (Number.isSafeInteger(id) && id > 0 && importedSetIds.has(id)) return true;
  return ALLOWED_CARD_NAME_KEYS.has(normalizeYugiCardName(card.name));
}

module.exports = {
  ALLOWED_SET_NAMES,
  ALLOWED_SET_SLUGS,
  ALLOWED_CARD_NAMES,
  ALLOWED_CARD_NAME_KEYS,
  isAllowedSetName,
  isAllowedSetCard
};
