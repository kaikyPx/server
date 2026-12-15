const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateElo } = require('../src/game/rating');

test('Elo em ratings iguais muda 16 pontos com K=32 para vencedor e perdedor', () => {
  const result = calculateElo(1000, 1000, 1, 32);
  assert.equal(result.change1, 16);
  assert.equal(result.change2, -16);
  assert.equal(result.change1 + result.change2, 0);
});

test('Elo recompensa mais uma vitória contra rating maior', () => {
  const underdog = calculateElo(800, 1200, 1, 32);
  const favorite = calculateElo(1200, 800, 1, 32);
  assert.ok(underdog.change1 > favorite.change1);
  assert.equal(underdog.change1 + underdog.change2, 0);
});

test('Elo limita resultado de entrada e não produz NaN', () => {
  const result = calculateElo('invalid', null, 99);
  assert.ok(Number.isFinite(result.change1));
  assert.ok(Number.isFinite(result.change2));
  assert.equal(result.change1 + result.change2, 0);
});
