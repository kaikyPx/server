const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const rules = require('../src/game/shop.rules');
const route = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');
const collectionRoute = fs.readFileSync(path.join(root, 'src/routes/collection.routes.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('preços de compra e revenda são definidos pela raridade e a revenda paga 10%', () => {
  assert.equal(pkg.version, '0.16.14');
  assert.deepEqual(rules.CARD_RARITY_PRICES, {
    common: 3000, rare: 8000, 'super rare': 15000, 'ultra rare': 25000, 'secret rare': 35000
  });
  assert.deepEqual(rules.CARD_RARITY_SELL_PRICES, {
    common: 300, rare: 800, 'super rare': 1500, 'ultra rare': 2500, 'secret rare': 3500
  });
  assert.equal(rules.GOLD_PER_DIAMOND, 100);
  assert.deepEqual(rules.CARD_RARITY_DIAMOND_PRICES, {
    common: 30, rare: 80, 'super rare': 120, 'ultra rare': 180, 'secret rare': 250
  });
  assert.equal(rules.SINGLE_CARD_PRICE, 3000);
  assert.equal(rules.SINGLE_CARD_SELL_PRICE, 300);
  for (const [rarity, price] of Object.entries(rules.CARD_RARITY_PRICES)) {
    assert.equal(rules.getSingleCardPrice(rarity), price);
    assert.equal(rules.getSingleCardSellPrice(price), price * 0.1);
  }
  assert.equal(rules.getSingleCardSellPrice(99), 9);
  assert.throws(() => rules.getSingleCardPrice('mythic'), /Raridade inválida/);
  assert.throws(() => rules.getSingleCardSellPrice(-1), /Preço original inválido/);
});

test('compra avulsa usa raridade canônica do catálogo, sem confiar no navegador', () => {
  const buyStart = route.indexOf("router.post('/cards/:id/buy'");
  const sellStart = route.indexOf("router.post('/cards/:id/sell'");
  const buyRoute = route.slice(buyStart, sellStart);
  assert.ok(buyStart >= 0 && sellStart > buyStart);
  assert.match(route, /STORE_RARITY_SQL: CARD_STORE_RARITY_SQL/);
  assert.match(require('node:fs').readFileSync(path.join(root, 'src/game/card-rarity-editor.js'), 'utf8'), /STORE_RARITY_SQL = `COALESCE\(/);
  assert.match(require('node:fs').readFileSync(path.join(root, 'src/game/card-rarity-editor.js'), 'utf8'), /ORDER BY FIELD\(pc\.rarity, 'secret rare','ultra rare','super rare','rare','common'\)/);
  assert.match(route, /router\.get\('\/cards\/:id\/price'/);
  assert.match(route, /\$\{CARD_STORE_RARITY_SQL\} AS rarity/);
  assert.match(buyRoute, /const rarity = normalizeCardRarity\(cards\[0\]\.rarity \|\| 'common'\)/);
  assert.match(buyRoute, /const originalUnitPrice = getSingleCardPrice\(rarity\)/);
  assert.match(buyRoute, /VALUES \(\?, \?, \?, \?\)[\s\S]*?\[req\.user\.id, cardId, rarity, quantity\]/);
  assert.doesNotMatch(buyRoute, /req\.body\.rarity/);
  assert.match(route, /cardRarityPrices: CARD_RARITY_PRICES/);
});

test('endpoint calcula preço no servidor, confere posse e preserva cópias exigidas pelos decks salvos', () => {
  assert.match(route, /router\.post\('\/cards\/:id\/sell'/);
  assert.match(route, /req\.body\.quantity === undefined \? 1 : Number\(req\.body\.quantity\)/, 'quantidade zero ou inválida não pode virar uma venda de uma cópia');
  assert.match(route, /getSingleCardSellPrice\(originalUnitPrice\)/);
  assert.match(route, /Você recebeu 10% do preço de compra por cópia/);
  assert.match(route, /SELECT rarity, quantity FROM user_cards WHERE user_id=\? AND card_id=\? FOR UPDATE/);
  assert.match(route, /single_card_sale/);
  assert.match(route, /requiredToPreserveDecks/);
  assert.match(route, /Venda bloqueada/);
  assert.match(route, /await connection\.commit\(\)/);
  assert.match(collectionRoute, /requiredCopies/);
  assert.match(collectionRoute, /MAX\(usage_by_deck\.required_qty\)/);
});

test('cartas avulsas aceitam Ouro ou Diamantes com preço canônico calculado no servidor', () => {
  const buyStart = route.indexOf("router.post('/cards/:id/buy'");
  const sellStart = route.indexOf("router.post('/cards/:id/sell'");
  const buyRoute = route.slice(buyStart, sellStart);
  assert.match(route, /getSingleCardDiamondPrice\(rarity\)/);
  assert.match(route, /priceGold: unitPrice, priceDiamonds: diamondUnitPrice/);
  assert.match(buyRoute, /\['gold', 'diamonds'\]/);
  assert.match(buyRoute, /currency === 'diamonds' \? 'diamonds' : 'coins'/);
  assert.match(buyRoute, /diamond_delta/);
});

test('Diamantes não podem ser concedidos por API pública e doações exigem referência única confirmada', () => {
  const migration = fs.readFileSync(path.join(root, 'database/migrations/012_diamonds_donations.sql'), 'utf8');
  assert.match(migration, /UNIQUE KEY uq_diamond_contribution_reference/);
  assert.match(migration, /diamond_delta/);
  assert.doesNotMatch(route, /router\.post\(['"]\/.*diamonds.*grant/i);
  const grantFile = toolingFile('scripts/grant-diamonds.js');
  if (!grantFile.exists) return;
  const grant = grantFile.read();
  assert.match(grant, /if \(!args\.confirmed\)/);
  assert.match(grant, /INSERT INTO diamond_donations/);
  assert.match(grant, /UPDATE users SET diamonds=diamonds\+\?/);
  assert.match(grant, /Doação confirmada manualmente/);
  assert.match(grant, /ER_DUP_ENTRY/);
  assert.doesNotMatch(route, /router\.post\(['"]\/.*diamonds.*grant/i);
});
