'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { RANK_TIERS, tierForRating, patentForRating } = require('../src/game/rank-tiers');
const rewards = require('../src/game/match-rewards');
// Tabela usada pelo React; o Node 24 carrega o .ts sem build (remoção de tipos).
const frontend = require('../frontend/src/lib/rankTiers.ts');

test('seis emblemas novos WebP estão presentes, otimizados e têm dimensões válidas', () => {
  assert.equal(RANK_TIERS.length, 6);
  assert.deepEqual(RANK_TIERS.map(item => item.name), ['Aprendiz','Duelista','Campeão','Mestre','Lenda','Faraó']);
  for (const item of RANK_TIERS) {
    assert.match(item.image, /^\/assets\/ranks\/[a-z-]+\.webp$/);
    const data = fs.readFileSync(path.join(root, 'frontend/public', item.image.slice(1)));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.ok(data.length > 20000 && data.length < 300000, `${item.name} tamanho inválido`);
  }
});

test('servidor e React usam a mesma tabela e os limites são exatos nas novas patentes', () => {
  assert.deepEqual(
    frontend.RANK_TIERS.map(({ name, min, image }) => ({ name, min, image })),
    RANK_TIERS.map(({ name, min, image }) => ({ name, min, image })),
  );
  const rows = [[-20,'Aprendiz'],[0,'Aprendiz'],[800,'Aprendiz'],[801,'Duelista'],[2000,'Duelista'],[2001,'Campeão'],[3500,'Campeão'],[3501,'Mestre'],[5000,'Mestre'],[5001,'Lenda'],[8000,'Lenda'],[8001,'Faraó'],[9999,'Faraó']];
  for (const [points, expected] of rows) {
    assert.equal(tierForRating(points).name, expected);
    assert.equal(patentForRating(points), expected);
    assert.equal(rewards.patentForRating(points), expected);
    assert.equal(frontend.tierForRating(points).name, expected);
  }
  for (const tier of [tierForRating, frontend.tierForRating]) {
    assert.equal(tier('inválido').name, 'Aprendiz');
    assert.equal(tier(5000).nextName, 'Lenda');
    assert.equal(tier(5001).nextName, 'Faraó');
    assert.equal(tier(8000).remaining, 1);
    assert.equal(tier(8001).progress, 100);
    assert.equal(tier(8001).next, null);
  }
  assert.equal(rewards.rankedPointsForMatch(true), 30);
  assert.equal(rewards.rankedPointsForMatch(false), -20);
});
