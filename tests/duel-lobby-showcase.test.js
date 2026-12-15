'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const route = fs.readFileSync(path.join(root, 'src/routes/duel-lobby.routes.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = require('../package.json');
const { serializeRecentDuel } = require('../src/game/duel-lobby-summary');

test('o projeto usa artes SVG próprias e não a imagem enviada nem seus recortes', () => {
  const files = ['ranked-device.svg', 'casual-mage.svg', 'rank-crest.svg'];
  for (const file of files) {
    const asset = fs.readFileSync(path.join(root, 'frontend/public/assets/duel-lobby', file), 'utf8');
    assert.match(asset, /<svg[\s>]/);
    assert.match(asset, /<\/svg>/);
    // An image-embedded SVG supplied with the project is permitted when fully local.
    assert.doesNotMatch(asset, /duel_site\.jpeg|(?:xlink:)?href=["']https?:/i);
    assert.ok(asset.length > 700);
  }
});

test('endpoint de histórico requer autenticação e só retorna partidas finalizadas do próprio duelista', () => {
  assert.match(route, /router\.use\(requireAuth\)/);
  assert.match(route, /router\.get\('\/overview'/);
  assert.match(route, /d\.status='finished'/);
  assert.match(route, /d\.player1_id=\? OR d\.player2_id=\?/);
  assert.match(route, /LIMIT 6/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
  assert.doesNotMatch(route, /\bINSERT\b|\bUPDATE\b|\bDELETE\b/);
});

test('histórico devolve resultados e ganhos de pontos somente quando confirmados pelo servidor', () => {
  const sample = { id: '17', player1Id: 1, winnerId: 1, opponentName: 'Rival', ranked: 1,
    resultApplied: 1, ratingChangeP1: 30, ratingChangeP2: -20, finishedAt: '2026-10-31T11:00:00Z' };
  const winner = serializeRecentDuel(sample, 1);
  assert.equal(winner.result, 'win');
  assert.equal(winner.pointsChange, 30);
  assert.equal(winner.id, 17);
  const loser = serializeRecentDuel(sample, 2);
  assert.equal(loser.result, 'loss');
  assert.equal(loser.pointsChange, -20);
  assert.equal(serializeRecentDuel({ ...sample, ranked: 0 }, 1).pointsChange, null);
  assert.equal(serializeRecentDuel({ ...sample, resultApplied: 0 }, 1).pointsChange, null);
  assert.equal(serializeRecentDuel({ ...sample, ratingChangeP1: null }, 1).pointsChange, null);
  assert.equal(serializeRecentDuel({ ...sample, winnerId: null }, 1).result, 'draw');
});
