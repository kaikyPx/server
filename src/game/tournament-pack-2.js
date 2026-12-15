'use strict';

const SET_NAME = 'Tournament Pack: 2nd Season';
const SET_SLUG = 'tournament-pack-2nd-season';
const TOURNAMENT_CHIPS_PRICE = 10;
const TOURNAMENT_CARDS_PER_PACK = 3;
// Set histórico TP2-001 a TP2-030: 1 Ultra, 4 Super, 10 Rare, 15 Common.
const TOURNAMENT_PACK_2_RARITIES = Object.freeze({
  'Morphing Jar': 'ultra rare',
  'Dragon Seeker': 'super rare',
  'Giant Red Seasnake': 'super rare',
  'Exile of the Wicked': 'super rare',
  'Call of the Grave': 'super rare',
  'Mikazukinoyaiba': 'rare',
  'Skull Guardian': 'rare',
  "Novox's Prayer": 'rare',
  'Dokurorider': 'rare',
  'Revival of Dokurorider': 'rare',
  'Beautiful Headhuntress': 'rare',
  'Sonic Maid': 'rare',
  'Mystical Sheep #1': 'rare',
  'Warrior of Tradition': 'rare',
  'Soul of the Pure': 'rare',
  'Dancing Elf': 'common',
  'Turu-Purun': 'common',
  'Dharma Cannon': 'common',
  'Stuffed Animal': 'common',
  'Spirit of the Books': 'common',
  'Faith Bird': 'common',
  'Takuhee': 'common',
  'Maiden of the Moonlight': 'common',
  'Queen of Autumn Leaves': 'common',
  'Two-Headed King Rex': 'common',
  'Garoozis': 'common',
  'Crawling Dragon #2': 'common',
  'Parrot Dragon': 'common',
  'Sky Dragon': 'common',
  'Water Magician': 'common'
});
const TOURNAMENT_PACK_2_NAMES = Object.freeze(Object.keys(TOURNAMENT_PACK_2_RARITIES));
const WEIGHTS = Object.freeze({ common: 875, rare: 567, 'super rare': 80, 'ultra rare': 35 });
const normalizeName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NAME = new Map(TOURNAMENT_PACK_2_NAMES.map(name => [normalizeName(name), name]));
function buildTournamentPack2Candidates(apiCards = [], enabledLocalCards = []) {
  const localById = new Map(enabledLocalCards.map(row => [Number(row.id ?? row.card_id), row]));
  const localByName = new Map(enabledLocalCards.map(row => [normalizeName(row.name), row]));
  const cards = new Map();
  for (const remote of apiCards) {
    const id = Number(remote?.id);
    if (!Number.isSafeInteger(id) || !localById.has(id)) continue;
    const name = BY_NAME.get(normalizeName(remote.name)) || BY_NAME.get(normalizeName(localById.get(id).name));
    if (!name || cards.has(name)) continue;
    const rarity = TOURNAMENT_PACK_2_RARITIES[name];
    cards.set(name, { id, name, rarity, weight: WEIGHTS[rarity], source: 'api' });
  }
  for (const name of TOURNAMENT_PACK_2_NAMES) {
    if (cards.has(name)) continue;
    const local = localByName.get(normalizeName(name));
    if (!local) continue;
    const id = Number(local.id ?? local.card_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const rarity = TOURNAMENT_PACK_2_RARITIES[name];
    cards.set(name, { id, name, rarity, weight: WEIGHTS[rarity], source: 'local' });
  }
  return TOURNAMENT_PACK_2_NAMES.map(name => cards.get(name)).filter(Boolean);
}
module.exports = { SET_NAME, SET_SLUG, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK,
  TOURNAMENT_PACK_2_RARITIES, TOURNAMENT_PACK_2_NAMES, WEIGHTS, normalizeName, buildTournamentPack2Candidates };
