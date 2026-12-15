'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { rankedPointsForMatch, RANKED_POINT_CHANGES } = require('../src/game/match-rewards');
const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
const route = fs.readFileSync(path.join(root, 'src/routes/ranking.routes.js'), 'utf8');

test('mudanças nominais: vitória +30 e derrota -20', () => {
  assert.deepEqual(RANKED_POINT_CHANGES, { win: 30, loss: -20 });
  assert.equal(rankedPointsForMatch(true), 30);
  assert.equal(rankedPointsForMatch(false), -20);
});

test('resultado aplica pontuação fixa aos dois participantes com piso zero', () => {
  assert.match(socket, /rankedPointsForMatch\(winnerId === p1\)/);
  assert.match(socket, /rankedPointsForMatch\(winnerId === p2\)/);
  assert.doesNotMatch(socket, /calculateElo|Math\.max\(100, r[12]/);
  assert.match(socket,/applyScoreDelta\(r1, rankedPointsForMatch/);
  assert.match(socket,/applyScoreDelta\(r2, rankedPointsForMatch/);
  assert.match(socket, /if \(Number\(duel\.result_applied\)\)/);
});

test('partidas casuais não alteram pontos e API publica a regra fixa', () => {
  assert.match(socket, /ranked \? applyScoreDelta/);
  assert.match(route, /pointsPerWin: 30/);
  assert.match(route, /pointsPerLoss: -20/);
  assert.match(route, /casualAffectsRating: false/);
});
