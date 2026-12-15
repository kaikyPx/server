'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const daily = require('../src/game/daily-login-rewards');
const tiers = require('../src/game/diamond-tiers');
const shop = require('../src/game/shop.rules');
const matches = require('../src/game/match-rewards');

test('economia fixa de Ouro e Diamantes por raridade, sem alterar pontos de ranking', () => {
  assert.equal(shop.PACK_PRICE, 2500);
  assert.equal(shop.GOLD_PER_DIAMOND, 100);
  assert.deepEqual(shop.CARD_RARITY_PRICES, { common: 3000, rare: 8000, 'super rare': 15000, 'ultra rare': 25000, 'secret rare': 35000 });
  assert.deepEqual(shop.CARD_RARITY_DIAMOND_PRICES, { common: 30, rare: 80, 'super rare': 120, 'ultra rare': 180, 'secret rare': 250 });
  assert.equal(matches.coinsForMatch(true, true), 500);
  assert.equal(matches.coinsForMatch(true, false), 200);
  assert.equal(matches.coinsForMatch(false, true), 25);
  assert.equal(matches.coinsForMatch(false, false), 10);
  assert.deepEqual(matches.RANKED_POINT_CHANGES, { win: 30, loss: -20 });
});

test('preços dos cinco pacotes de Diamantes são canônicos', () => {
  assert.deepEqual(tiers.DIAMOND_PACKAGES, [
    { diamonds: 100, priceBrl: 5 }, { diamonds: 200, priceBrl: 10 },
    { diamonds: 500, priceBrl: 20 }, { diamonds: 1200, priceBrl: 50 },
    { diamonds: 2500, priceBrl: 100 }
  ]);
  for (const tier of tiers.DIAMOND_PACKAGES) assert.equal(tiers.validDiamondPurchase(tier.diamonds, tier.priceBrl), true);
  assert.equal(tiers.validDiamondPurchase(500, 5), false);
  const grant = toolingFile('scripts/grant-diamonds.js');
  if (grant.exists) assert.match(grant.read(), /validDiamondPurchase\(diamonds, donationBrl\)/);
});

test('calendário de trinta dias só paga Ouro nos dias sem booster', () => {
  const calendar = daily.rewardCalendar();
  assert.equal(calendar.length, 30);
  assert.deepEqual(calendar.map(reward => reward.day), Array.from({ length: 30 }, (_, index) => index + 1));
  assert.equal(calendar.every(reward => reward.coins === (reward.packSlug ? 0 : 3000)), true);
  assert.equal(daily.rewardForDay(1).packSlug, 'legend-of-blue-eyes');
  assert.equal(daily.rewardForDay(6).packSlug, 'metal-raiders');
  for (const day of [7, 14, 21, 28]) assert.equal(daily.rewardForDay(day).diamonds, 20);
  for (const day of [6, 13, 20, 27]) assert.equal(Boolean(daily.rewardForDay(day).packSlug), true);
  assert.equal(daily.rewardForDay(30).packSlug, 'tournament-pack-1st-season');
  assert.equal(daily.rewardForDay(30).coins, 0);
  assert.equal(daily.rewardForDay(30).extraGold, 0);
  assert.equal(daily.nextRewardDay(29), 30);
  assert.equal(daily.nextRewardDay(30), 1);
  assert.equal(daily.nextRewardDay(0), 1);
  assert.throws(() => daily.rewardForDay(31), RangeError);
});

test('data de resgate considera o dia civil em Fortaleza, evitando reset por UTC', () => {
  assert.equal(daily.dayKey(new Date('2026-11-02T01:30:00Z')), '2026-11-01');
  assert.equal(daily.dayKey(new Date('2026-11-02T03:00:00Z')), '2026-11-02');
});

test('servidor concede a recompensa em transação, serializa conta e persiste auditoria diária', () => {
  const route = read('src/routes/daily-rewards.routes.js');
  const migration = read('database/migrations/014_daily_login_economy.sql');
  const schema = read('database/schema.sql');
  const server = read('server.js');
  const auth = read('src/routes/auth.routes.js');
  assert.match(migration, /MODIFY COLUMN coins BIGINT UNSIGNED NOT NULL DEFAULT 15000/);
  assert.match(schema, /coins BIGINT UNSIGNED NOT NULL DEFAULT 15000/);
  assert.match(auth, /INSERT INTO users \(username, email, password_hash, coins, diamonds, tournament_chips, rating\) VALUES \(\?, \?, \?, \?, \?, \?, COALESCE/);
  assert.match(auth, /\[username, email, passwordHash, initial\.coins, initial\.diamonds, initial\.chips\]/);
  assert.match(route, /router\.get\('\/status'/);
  assert.match(route, /router\.post\('\/claim'/);
  assert.match(route, /FOR UPDATE/);
  assert.match(route, /progress\?\.lastClaimDate === today/);
  assert.match(route, /user_daily_login_claims/);
  assert.match(route, /user_daily_login_progress/);
  assert.match(route, /daily_login/);
  assert.match(route, /ON DUPLICATE KEY UPDATE quantity=quantity\+1/);
  assert.match(route, /await connection\.commit\(\)/);
  assert.match(route, /await connection\.rollback\(\)/);
  assert.match(migration, /PRIMARY KEY \(user_id, claim_date\)/);
  assert.match(server, /app\.use\('\/api\/daily-rewards', dailyRewardsRouter\)/);
});
