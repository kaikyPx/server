'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { filterBoosterEligibleCards, isBoosterEligibleCard } = require('../src/game/booster-banlist-policy');
const { replaceAdminBanlistOverrides } = require('../src/game/banlist');
const { resolvePackItem } = require('../src/game/card-rarity-editor');
const { calculateRarityOdds } = require('../src/game/store-product-preview');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const dragon = { card_id: 89631139, name: 'Blue-Eyes White Dragon', rarity: 'ultra rare', weight: 70 };
const greed = { card_id: 55144522, name: 'Pot of Greed', rarity: 'rare', weight: 567 };
const order = { card_id: 61740673, name: 'Imperial Order', rarity: 'super rare', weight: 80 };
const dark = { card_id: 46986414, name: 'Dark Magician', rarity: 'ultra rare', weight: 80 };

// These tests use the same dynamic banlist in-memory map that the admin API refreshes.
test('cartas já proibidas pela banlist original não entram em nenhum sorteio', () => {
  replaceAdminBanlistOverrides([]);
  const cards = filterBoosterEligibleCards([dragon, greed, order, dark]);
  assert.deepEqual(cards.map(item => item.card_id), [89631139, 46986414]);
  assert.equal(isBoosterEligibleCard(greed), false);
  assert.equal(isBoosterEligibleCard(order), false);
  assert.equal(isBoosterEligibleCard(dragon), true);
});

test('proibição e liberação administrativas são aplicadas imediatamente, preservando o pool original', () => {
  replaceAdminBanlistOverrides([]);
  const original = [dragon, dark];
  try {
    assert.equal(filterBoosterEligibleCards(original).length, 2);
    replaceAdminBanlistOverrides([{ card_id: dragon.card_id, name: dragon.name, status: 'forbidden' }]);
    assert.deepEqual(filterBoosterEligibleCards(original), [dark]);
    assert.deepEqual(filterBoosterEligibleCards([{ ...dragon, name: dragon.name + ' (Alternate Art)' }, dark]), [dark]);
    assert.equal(original.length, 2, 'Não deve apagar os dados históricos do pack.');
    replaceAdminBanlistOverrides([{ card_id: dragon.card_id, name: dragon.name, status: 'limited' }]);
    assert.equal(filterBoosterEligibleCards(original).length, 2, 'Limitada não é proibida.');
    replaceAdminBanlistOverrides([]);
    assert.equal(filterBoosterEligibleCards(original).length, 2, 'Restaurar a banlist restaura o sorteio.');
  } finally { replaceAdminBanlistOverrides([]); }
});

test('limpeza não altera peso ou raridade das cartas liberadas nem a chance calculada', () => {
  replaceAdminBanlistOverrides([]);
  const input = [dragon, dark, greed];
  const allowed = filterBoosterEligibleCards(input).map(item => resolvePackItem(item, 'tournament_chips'));
  assert.deepEqual(allowed.map(x => x.weight), [70, 80]);
  assert.deepEqual(allowed.map(x => x.rarity), ['ultra rare', 'ultra rare']);
  assert.equal(calculateRarityOdds(allowed).ultraRare, 100);
  assert.equal(input[2].weight, 567);
});

test('booster vazio continua vazio; cartas com ID e nome são compatíveis com as consultas', () => {
  replaceAdminBanlistOverrides([]);
  assert.deepEqual(filterBoosterEligibleCards(null), []);
  assert.deepEqual(filterBoosterEligibleCards([greed, order]), []);
  assert.deepEqual(filterBoosterEligibleCards([{ id: 55144522, name: 'Pot of Greed' }]), []);
});

test('a vitrine, a abertura e o booster diário compartilham o filtro antes do sorteio', () => {
  const service = read('src/services/shop.service.js');
  const shop = read('src/routes/shop.routes.js');
  const daily = read('src/routes/daily-rewards.routes.js');
  assert.match(service, /for \(const rawRow of filterBoosterEligibleCards\(cardRows\)\)/);
  assert.match(service, /uniqueCards: new Set\(cards\.map\(card => card\.id\)\)\.size/);
  assert.match(service, /filter\(pack => pack\.possibleCardCount > 0\)/);
  assert.match(shop, /const eligibleItems = filterBoosterEligibleCards\(items\);/);
  assert.ok(shop.indexOf('const eligibleItems = filterBoosterEligibleCards(items)') < shop.indexOf('const [debit] = await connection.execute(debitSql'), 'Deve filtrar antes do débito.');
  assert.match(shop, /const prizePool = eligibleItems\.map\(item => resolvePackItem\(item, priceCurrency\)\)/);
  assert.match(daily, /const eligibleItems = filterBoosterEligibleCards\(items\);/);
  assert.match(daily, /const card = weightedPick\(eligibleItems\)/);
  assert.match(shop, /await ensureAdminBanlist\(\)/);
  assert.match(daily, /await ensureAdminBanlist\(\)/);
});

test('cartas proibidas continuam à venda individual e não há mutação das tabelas de pacotes', () => {
  const shop = read('src/routes/shop.routes.js');
  const policy = read('src/game/booster-banlist-policy.js');
  assert.match(shop, /router\.post\('\/cards\/:id\/buy'/);
  assert.match(shop, /router\.get\('\/cards\/:id\/price'/);
  assert.match(shop, /FROM cards c WHERE c\.id=\? AND c\.is_in_game=TRUE LIMIT 1/);
  assert.doesNotMatch(policy, /DELETE\s+FROM\s+card_pack_cards|UPDATE\s+card_pack_cards/i);
  assert.equal(JSON.parse(read('package.json')).version, '0.16.14');
});
