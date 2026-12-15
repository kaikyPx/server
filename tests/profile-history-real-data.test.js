'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const { serializeRecentDuel } = require('../src/game/duel-lobby-summary');

test('histórico detalhado é privado e limitado a partidas finalizadas da própria conta', () => {
  const route = read('src/routes/duel-lobby.routes.js');
  assert.match(route, /router\.use\(requireAuth\)/);
  assert.match(route, /router\.get\('\/history'/);
  assert.match(route, /d\.player1_id=\? OR d\.player2_id=\?/);
  assert.match(route, /d\.status='finished'/);
  assert.match(route, /ORDER BY d\.finished_at DESC, d\.id DESC LIMIT 100/);
  assert.match(route, /rival\.avatar_url AS opponentAvatarUrl/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.doesNotMatch(route, /\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
});

test('resultado serializado acrescenta adversário visitável sem divulgar dados privados', () => {
  const result = serializeRecentDuel({
    id: 31, player1Id: 7, winnerId: 7, ranked: 1, resultApplied: 1,
    ratingChangeP1: 30, ratingChangeP2: -20, opponentId: 19,
    opponentName: 'Kaiba', opponentAvatarUrl: '/uploads/avatars/abc123.png'
  }, 7);
  assert.equal(result.opponentId, 19);
  assert.equal(result.opponentName, 'Kaiba');
  assert.equal(result.opponentAvatarUrl, '/uploads/avatars/abc123.png');
  assert.equal(result.pointsChange, 30);
  assert.equal(serializeRecentDuel({ ...result, ratingChangeP1: null, opponentId: null }, 7).pointsChange, null);
  assert.ok(!Object.hasOwn(result, 'email'));
});
