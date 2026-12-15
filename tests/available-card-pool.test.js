'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  ALLOWED_SET_NAMES, ALLOWED_SET_SLUGS, ALLOWED_CARD_NAMES,
  isAllowedSetName, isAllowedSetCard
} = require('../src/game/available-card-pool');
const { SET_NAME: TP1_SET_NAME, SET_SLUG: TP1_SET_SLUG, TOURNAMENT_PACK_CARD_NAMES } = require('../src/game/tournament-pack');
const { SET_NAME: TP2_SET_NAME, SET_SLUG: TP2_SET_SLUG, TOURNAMENT_PACK_2_NAMES } = require('../src/game/tournament-pack-2');
const { SET_NAME: TP3_SET_NAME, SET_SLUG: TP3_SET_SLUG, TOURNAMENT_PACK_3_NAMES } = require('../src/game/tournament-pack-3');
const { SET_NAME: PSV_SET_NAME, SET_SLUG: PSV_SET_SLUG, CARD_NAMES: PSV_CARD_NAMES } = require('../src/game/pharaohs-servant');
const { SET_NAME: SRL_SET_NAME, SET_SLUG: SRL_SET_SLUG, SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');
const { SET_NAME: LON_SET_NAME, SET_SLUG: LON_SET_SLUG, CARD_NAMES: LON_CARD_NAMES } = require('../src/game/labyrinth-of-nightmare');

const root = path.resolve(__dirname, '..');

test('o pool habilitado inclui LOB, Starter Decks: Yugi/Kaiba, Metal Raiders, Tournament Pack: 1st Season e Spell Ruler', () => {
  assert.deepEqual(ALLOWED_SET_NAMES, ['Legend of Blue Eyes White Dragon', 'Starter Deck: Yugi', 'Starter Deck: Kaiba', 'Starter Deck: Joey', 'Starter Deck: Pegasus', 'Metal Raiders', TP1_SET_NAME, TP2_SET_NAME, TP3_SET_NAME, SRL_SET_NAME, PSV_SET_NAME, LON_SET_NAME]);
  assert.deepEqual(ALLOWED_SET_SLUGS, ['legend-of-blue-eyes', 'starter-deck-yugi', 'starter-deck-kaiba', 'starter-deck-joey', 'starter-deck-pegasus', 'metal-raiders', TP1_SET_SLUG, TP2_SET_SLUG, TP3_SET_SLUG, SRL_SET_SLUG, PSV_SET_SLUG, LON_SET_SLUG]);
  assert.equal(ALLOWED_CARD_NAMES.length, new Set(ALLOWED_CARD_NAMES).size);
  const { METAL_RAIDERS_CARD_NAMES } = require('../src/game/metal-raiders-pack');
  assert.equal(METAL_RAIDERS_CARD_NAMES.length, 144, 'Metal Raiders tem 146 cartas impressas, com duas variantes que repetem nomes');
  assert.ok(METAL_RAIDERS_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)), 'todos os nomes únicos de Metal Raiders devem ser permitidos');
  assert.equal(TOURNAMENT_PACK_CARD_NAMES.length, 30, 'TP1 tem 30 nomes oficiais');
  assert.equal(TOURNAMENT_PACK_2_NAMES.length, 30, 'TP2 tem 30 nomes oficiais');
  assert.equal(TOURNAMENT_PACK_3_NAMES.length, 20, 'TP3 tem 20 nomes oficiais');
  assert.ok(TOURNAMENT_PACK_3_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.equal(isAllowedSetName(TP3_SET_NAME), true);
  assert.ok(TOURNAMENT_PACK_2_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.equal(SPELL_RULER_CARD_NAMES.length, 104, 'Spell Ruler tem 104 nomes únicos em 105 impressões');
  assert.ok(SPELL_RULER_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.equal(LON_CARD_NAMES.length, 105);
  assert.ok(LON_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.equal(isAllowedSetName(LON_SET_NAME), true);
  assert.equal(PSV_CARD_NAMES.length, 105);
  assert.ok(PSV_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.equal(isAllowedSetName(PSV_SET_NAME), true);
  assert.ok(TOURNAMENT_PACK_CARD_NAMES.every(name => ALLOWED_CARD_NAMES.includes(name)));
  assert.ok(ALLOWED_CARD_NAMES.length > 300, 'a união nominal inclui LOB, SDY, SDK, MRD, TP1 e Spell Ruler');
  assert.equal(isAllowedSetName('Legend of Blue Eyes White Dragon'), true);
  assert.equal(isAllowedSetName('Starter Deck: Yugi'), true);
  assert.equal(isAllowedSetName('Starter Deck: Kaiba'), true);
  assert.equal(isAllowedSetName('Metal Raiders'), true);
  assert.equal(isAllowedSetName(TP1_SET_NAME), true);
  assert.equal(isAllowedSetName(SRL_SET_NAME), true);
  assert.equal(isAllowedSetCard({ id: 20000005, name: 'Axe Raider' }, new Set()), true, 'Axe Raider também faz parte do TP1');
});

test('somente IDs sincronizados desses sets ou nomes presentes nos manifestos entram como candidatos', () => {
  const importedSetIds = new Set([89631139]);
  assert.equal(isAllowedSetCard({ id: 89631139, name: 'Blue-Eyes White Dragon' }, importedSetIds), true);
  assert.equal(isAllowedSetCard({ id: 20000001, name: 'Mystical Elf' }, new Set()), true);
  assert.equal(isAllowedSetCard({ id: 20000002, name: 'Not In Any Allowed Pack' }, new Set()), false);
  assert.equal(isAllowedSetCard({ id: 20000004, name: 'Master & Expert' }, new Set()), true);
  assert.equal(isAllowedSetCard({ id: 20000003, name: 'Not In Any Allowed Pack' }, importedSetIds), false);
});

test('loja oferece booster LOB e decks iniciais fixos de Yugi e Kaiba; nenhum deck estrutural genérico', () => {
  const service = fs.readFileSync(path.join(root, 'src/services/shop.service.js'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(service, /UPDATE card_packs SET is_active=FALSE WHERE id > 0 AND slug NOT IN \(\?, \?, \?, \?, \?, \?, \?, \?\)/);
  assert.match(service, /price_currency='tournament_chips'/);
  assert.match(service, /price_tournament_chips=VALUES\(price_tournament_chips\)/);
  assert.match(service, /TOURNAMENT_CARDS_PER_PACK/);
  assert.match(service, /MRD_SET_NAME/);
  assert.match(service, /Metal Raiders permanece inativo/);
  const structures = fs.readFileSync(path.join(root, 'src/services/shop-structures.service.js'), 'utf8');
  assert.match(structures, /slug:'starter-deck-yugi'/);
  assert.match(structures, /slug:'starter-deck-kaiba'/);
  assert.match(routes, /listStructureDecks\(\)/);
  assert.match(routes, /UPDATE users SET tournament_chips=tournament_chips-\? WHERE id=\? AND tournament_chips>=\?/);
  assert.match(routes, /SELECT id, name, price_coins, price_currency, price_tournament_chips, cards_per_pack/);
  assert.doesNotMatch(routes, /dragon-forge|arcane-order|warrior-vanguard|Forja dos Dragões|Ordem Arcana|Vanguarda Guerreira/);
  assert.match(server, /await ensureStoreCatalog\(\)/);
});

test('pool anual oculta cartões antigos sem apagar inventários ou decks salvos', () => {
  const service = fs.readFileSync(path.join(root, 'src/services/game-catalog.service.js'), 'utf8');
  const release = fs.readFileSync(path.join(root, 'scripts/ocg-catalog-release.js'), 'utf8');
  assert.match(release, /UPDATE cards SET is_in_game=FALSE WHERE id IN/);
  assert.match(release, /existing.filter\(c=>c.is_in_game&&!ids.has\(Number\(c.id\)\)\)/);
  assert.doesNotMatch(service + release, /DELETE FROM (cards|user_cards|deck_cards)/i);
  assert.match(service, /is_in_game=TRUE/);
});
