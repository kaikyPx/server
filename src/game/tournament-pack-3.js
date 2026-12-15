'use strict';

const SET_NAME = 'Tournament Pack: 3rd Season';
const SET_SLUG = 'tournament-pack-3rd-season';
const TOURNAMENT_CHIPS_PRICE = 10;
const TOURNAMENT_CARDS_PER_PACK = 3;
// Set histórico oficial TP3-001 a TP3-020: 1 Ultra, 4 Super, 4 Rare, 11 Common.
const TOURNAMENT_PACK_3_RARITIES = Object.freeze({
  "Needle Worm": "ultra rare",
  "Anti Raigeki": "super rare",
  "Mechanicalchaser": "super rare",
  "Black Skull Dragon": "super rare",
  "Horn of Heaven": "super rare",
  "Axe Raider": "rare",
  "Kwagar Hercules": "rare",
  "Patrol Robo": "rare",
  "White Hole": "rare",
  "Dragon Capture Jar": "common",
  "Goblin's Secret Remedy": "common",
  "Final Flame": "common",
  "Spirit of the Harp": "common",
  "Pot of Greed": "common",
  "Karbonala Warrior": "common",
  "Darkfire Dragon": "common",
  "Elegant Egotist": "common",
  "Dark Elf": "common",
  "Little Chimera": "common",
  "Bladefly": "common"
});
const TOURNAMENT_PACK_3_NAMES = Object.freeze(Object.keys(TOURNAMENT_PACK_3_RARITIES));
// Passcodes oficiais (TP3-001 a TP3-020). Usar ID, não somente nome, evita
// variações traduzidas da API e reimpressões não pertencentes ao catálogo.
const TOURNAMENT_PACK_3_CARD_IDS = Object.freeze({
  'Needle Worm': 81843628,
  'Anti Raigeki': 42364257,
  'Mechanicalchaser': 7359741,
  'Black Skull Dragon': 11901678,
  'Horn of Heaven': 98069388,
  'Axe Raider': 48305365,
  'Kwagar Hercules': 95144193,
  'Patrol Robo': 76775123,
  'White Hole': 43487744,
  'Dragon Capture Jar': 50045299,
  "Goblin's Secret Remedy": 11868825,
  'Final Flame': 73134081,
  'Spirit of the Harp': 80770678,
  'Pot of Greed': 55144522,
  'Karbonala Warrior': 54541900,
  'Darkfire Dragon': 17881964,
  'Elegant Egotist': 90219263,
  'Dark Elf': 21417692,
  'Little Chimera': 68658728,
  'Bladefly': 28470714
});
const TOURNAMENT_PACK_3_CATALOG_CARD_IDS = Object.freeze(Object.values(TOURNAMENT_PACK_3_CARD_IDS));

const WEIGHTS = Object.freeze({ common: 875, rare: 567, 'super rare': 80, 'ultra rare': 35 });
const normalizeName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NAME = new Map(TOURNAMENT_PACK_3_NAMES.map(name => [normalizeName(name), name]));
function buildTournamentPack3Candidates(apiCards = [], enabledLocalCards = []) {
  // Basta que o passcode oficial esteja habilitado. A importação do set ou a
  // recuperação por ID podem resultar em nomes PT diferentes dos canônicos.
  const localById = new Map(enabledLocalCards.map(row => [Number(row.id ?? row.card_id), row]));
  const remoteIds = new Set(apiCards.filter(card => Array.isArray(card?.sets)
    && card.sets.some(set => normalizeName(set.setName) === normalizeName(SET_NAME)))
    .map(card => Number(card.id)));
  return TOURNAMENT_PACK_3_NAMES.flatMap(name => {
    const id = TOURNAMENT_PACK_3_CARD_IDS[name];
    if (!localById.has(id)) return [];
    const rarity = TOURNAMENT_PACK_3_RARITIES[name];
    return [{ id, name, rarity, weight: WEIGHTS[rarity], source: remoteIds.has(id) ? 'api' : 'local' }];
  });
}
module.exports = { SET_NAME, SET_SLUG, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK,
  TOURNAMENT_PACK_3_RARITIES, TOURNAMENT_PACK_3_NAMES, TOURNAMENT_PACK_3_CARD_IDS, TOURNAMENT_PACK_3_CATALOG_CARD_IDS, WEIGHTS, normalizeName, buildTournamentPack3Candidates };
