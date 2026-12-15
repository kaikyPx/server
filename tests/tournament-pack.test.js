'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const {
  SET_NAME, SET_SLUG, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_CARDS_PER_PACK,
  TOURNAMENT_PACK_CARD_NAMES, TOURNAMENT_PACK_CARD_RARITIES,
  TOURNAMENT_PACK_RARITY_WEIGHTS, buildTournamentPackCandidates, canonicalTournamentPackCardName
} = require('../src/game/tournament-pack');

const root = path.resolve(__dirname, '..');

test('TP1 possui lista oficial de 30 cartas, custo em chips e 3 cartas por abertura', () => {
  assert.equal(SET_NAME, 'Tournament Pack: 1st Season');
  assert.equal(SET_SLUG, 'tournament-pack-1st-season');
  assert.equal(TOURNAMENT_PACK_CARD_NAMES.length, 30);
  assert.equal(new Set(TOURNAMENT_PACK_CARD_NAMES).size, 30);
  assert.equal(TOURNAMENT_CARDS_PER_PACK, 3);
  assert.equal(TOURNAMENT_CHIPS_PRICE, 10);
  assert.equal(Object.keys(TOURNAMENT_PACK_CARD_RARITIES).length, 30);
  assert.ok(Object.values(TOURNAMENT_PACK_RARITY_WEIGHTS).every(weight => Number.isSafeInteger(weight) && weight > 0));
  const rarities = Object.values(TOURNAMENT_PACK_CARD_RARITIES).reduce((counts, rarity) => {
    counts[rarity] = (counts[rarity] || 0) + 1;
    return counts;
  }, {});
  assert.deepEqual(rarities, { 'ultra rare': 1, 'super rare': 4, rare: 10, common: 15 });
});

test('a moeda de torneio é separada e a compra do TP1 só debita chips no servidor', () => {
  const schema = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'database/migrations/009_tournament_pack_chips.sql'), 'utf8');
  const routes = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');
  const sockets = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
  assert.match(schema, /tournament_chips BIGINT UNSIGNED NOT NULL DEFAULT 0/);
  assert.match(schema, /price_currency ENUM\('coins','tournament_chips'\)/);
  assert.match(schema, /tournament_chip_delta BIGINT NOT NULL DEFAULT 0/);
  assert.match(migration, /add_tournament_chips_columns_if_missing/);
  assert.match(routes, /UPDATE users SET tournament_chips=tournament_chips-\? WHERE id=\? AND tournament_chips>=\?/);
  assert.match(routes, /priceCurrency === 'tournament_chips' \? -totalPrice : 0/);
  assert.match(sockets, /tournament_chips=tournament_chips\+\?/);
  assert.match(sockets, /tournamentChipsForMatch/);
});

test('TP1: lista parcial da API é reconciliada com as cartas oficiais já habilitadas no catálogo local', () => {
  const localCards = TOURNAMENT_PACK_CARD_NAMES.map((name, index) => ({ id: 700000 + index, name, image_url: null }));
  const missingNames = ['Beastking of the Swamps', 'Versago the Destroyer', 'Blue Medicine', 'Wodan the Resident of the Forest'];
  const apiCards = localCards
    .filter(card => !missingNames.includes(card.name))
    .map(card => ({ id: card.id, name: card.name }));

  const candidates = buildTournamentPackCandidates(apiCards, localCards);
  assert.equal(candidates.length, 30, 'o catálogo local completa a lista mesmo que a API retorne só 26 cartas');
  assert.equal(new Set(candidates.map(card => card.id)).size, 30, 'nenhum ID duplicado no booster');
  assert.equal(new Set(candidates.map(card => card.name)).size, 30, 'cada nome oficial aparece uma única vez');
  for (const name of missingNames) {
    const card = candidates.find(item => item.name === name);
    assert.ok(card, `${name} deve ser recuperada do catálogo local`);
    assert.equal(card.source, 'local');
  }
  assert.equal(candidates.find(card => card.name === 'Blue Medicine').rarity, 'rare');
  assert.equal(candidates.find(card => card.name === 'Wodan the Resident of the Forest').rarity, 'common');
});

test('TP1: reconciliação aceita aliases históricos e ignora cartas que não pertencem ao set ou não estão habilitadas', () => {
  assert.equal(canonicalTournamentPackCardName('Oscillo Hero #2'), 'Wattkid');
  assert.equal(canonicalTournamentPackCardName('Kuwagata α'), 'Kuwagata α');
  const localCards = [
    { id: 1001, name: 'Oscillo Hero #2' },
    { id: 1002, name: 'Blue Medicine' }
  ];
  const apiCards = [
    { id: 1001, name: 'Oscillo Hero #2' },
    { id: 1002, name: 'Blue Medicine' },
    { id: 1003, name: 'Blue-Eyes White Dragon' },
    { id: 9999, name: 'Beastking of the Swamps' }
  ];
  const candidates = buildTournamentPackCandidates(apiCards, localCards);
  assert.deepEqual(candidates.map(card => [card.id, card.name]), [
    [1002, 'Blue Medicine'],
    [1001, 'Wattkid']
  ].sort((a, b) => TOURNAMENT_PACK_CARD_NAMES.indexOf(a[1]) - TOURNAMENT_PACK_CARD_NAMES.indexOf(b[1])));
  assert.equal(candidates.some(card => card.name === 'Blue-Eyes White Dragon'), false);
  assert.equal(candidates.some(card => card.id === 9999), false, 'ID de API não habilitado não entra no sorteio');
});

test('serviço da loja sempre consulta o catálogo habilitado para completar qualquer resposta parcial do set', () => {
  const service = fs.readFileSync(path.join(root, 'src/services/shop.service.js'), 'utf8');
  assert.match(service, /buildTournamentPackCandidates\(setCards, enabledLocalCards\)/);
  assert.match(service, /SELECT id, name, image_url FROM cards WHERE is_in_game=TRUE ORDER BY id ASC/);
  assert.match(service, /cartas oficiais ainda não habilitadas no catálogo/);
  assert.doesNotMatch(service, /if \(!candidates\.length\)\s*\{\s*const placeholders = TOURNAMENT_PACK_CARD_NAMES/,
    'não pode mais depender de a API retornar zero cartas para usar o catálogo local');
});

test('existe auditoria MySQL para comparar as 30 cartas oficiais com o pool efetivo da loja', { skip: toolingFile('scripts/audit-tournament-pack-membership.js').skip }, () => {
  const auditScript = fs.readFileSync(path.join(root, 'scripts/audit-tournament-pack-membership.js'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts['audit:tournament-pack'], 'node scripts/audit-tournament-pack-membership.js');
  assert.match(auditScript, /SELECT id, name FROM cards WHERE is_in_game=TRUE/);
  assert.match(auditScript, /card_pack_cards/);
  assert.match(auditScript, /missingFromPack/);
  assert.match(auditScript, /officialNotEnabled/);
});

test('TP1 na VPS reconhece Tigre do Machado com o passcode oficial sem habilitar aliases falsos', () => {
  assert.equal(canonicalTournamentPackCardName('Tigre do Machado'), 'Tiger Axe');
  const enabledPortuguese = [{ id: 49791927, name: 'Tigre do Machado' }];
  const localOnly = buildTournamentPackCandidates([], enabledPortuguese);
  assert.deepEqual(localOnly.map(({ id, name, rarity }) => ({ id, name, rarity })), [
    { id: 49791927, name: 'Tiger Axe', rarity: 'rare' }
  ]);
  const withApi = buildTournamentPackCandidates([{ id: 49791927, name: 'Tiger Axe' }], enabledPortuguese);
  assert.equal(withApi.length, 1);
  assert.equal(withApi[0].name, 'Tiger Axe');
  assert.equal(withApi[0].source, 'api');
  assert.equal(buildTournamentPackCandidates([], [{ id: 49791928, name: 'Tigre do Machado' }]).length, 0);
  assert.equal(buildTournamentPackCandidates([{ id: 49791928, name: 'Tigre do Machado' }], [{ id: 49791928, name: 'Tigre do Machado' }]).length, 0);
});
