'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const rules = require('../src/game/card-rarity-editor');
const { isRarityAdmin } = rules;
const source = name => fs.readFileSync(path.join(root,name), 'utf8');

test('edição possui exatamente cinco raridades comerciais e valida entradas', () => {
  assert.deepEqual(rules.RARITIES,['common','rare','super rare','ultra rare','secret rare']);
  assert.equal(rules.isValidRarity('secret rare'),true);
  for (const invalid of [null, 22, 'tournament_exclusive', 'Mythic', 'common; DROP TABLE cards']) assert.equal(rules.isValidRarity(invalid),false);
});

test('boosters em Ouro usam raridades e pesos alterados, mas torneios preservam valores originais', () => {
  const item={card_id:1,rarity:'common',weight:875,override_rarity:'secret rare'};
  assert.deepEqual([rules.resolvePackItem(item,'coins').rarity,rules.resolvePackItem(item,'coins').weight],['secret rare',35]);
  assert.deepEqual([rules.resolvePackItem(item,'tournament_chips').rarity,rules.resolvePackItem(item,'tournament_chips').weight],['common',875]);
  assert.equal(rules.resolvePackItem({...item,override_rarity:null},'coins').rarity,'common');
  assert.equal(rules.resolvePackItem({...item,override_rarity:'invalid'},'coins').weight,875);
});

test('somente ID explicitamente autorizado pode editar; padrão nega todos', () => {
  const prev = process.env.RARITY_ADMIN_USER_ID;
  try {
    delete process.env.RARITY_ADMIN_USER_ID;
    assert.equal(isRarityAdmin(1),false);
    process.env.RARITY_ADMIN_USER_ID='17';
    assert.equal(isRarityAdmin(17),true);
    assert.equal(isRarityAdmin(3),false);
    process.env.RARITY_ADMIN_USER_ID='foo';
    assert.equal(isRarityAdmin(1),false);
  } finally { if (prev === undefined) delete process.env.RARITY_ADMIN_USER_ID; else process.env.RARITY_ADMIN_USER_ID=prev; }
});

test('API protege todas as mutações, confirma carta habilitada, não altera inventário', () => {
  const routes=source('src/routes/rarities.routes.js');
  assert.match(routes,/router\.use\(requireAuth\)/);
  assert.match(routes,/router\.use\(\(req, res, next\)/);
  assert.match(routes,/isRarityAdmin\(req\.user\.id\)/);
  assert.match(routes,/res\.status\(403\)/);
  assert.match(routes,/router\.put\('\/cards\/:id'/);
  assert.match(routes,/router\.delete\('\/cards\/:id'/);
  assert.match(routes,/router\.put\('\/batch'/);
  assert.match(routes,/is_in_game=TRUE/);
  assert.match(routes,/beginTransaction/);
  assert.doesNotMatch(routes,/UPDATE user_cards|DELETE FROM user_cards/);
  assert.match(source('src/routes/shop.routes.js'),/resolvePackItem\(item, priceCurrency\)/);
  assert.match(source('src/services/shop.service.js'),/resolvePackItem\(rawRow, rawRow.price_currency\)/);
});

test('administração persiste raridades em tabela separada, reinicialização não apaga personalizações', () => {
  const service=source('src/services/card-rarity-admin.service.js');
  const shop=source('src/services/shop.service.js');
  assert.match(service,/CREATE TABLE IF NOT EXISTS card_rarity_overrides/);
  assert.doesNotMatch(shop,/DELETE FROM card_rarity_overrides|UPDATE card_rarity_overrides/);
  assert.match(rules.STORE_RARITY_SQL,/SELECT o\.rarity FROM card_rarity_overrides o/);
  assert.match(source('server.js'),/app\.get\('\/raridades'/);
});
