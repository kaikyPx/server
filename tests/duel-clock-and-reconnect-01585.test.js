'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { syncDuelClock, clockExpired, opponentResponsePlayer, TURN_DURATION_MS, RESPONSE_DURATION_MS } = require('../src/sockets/duel-clock');
const root = path.join(__dirname, '..');
const socketCode = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
function game() { return { status: 'active', turn: 1, activePlayerId: 1, playerOrder: [1,2], players: { 1: { id: 1 }, 2: { id: 2 } }, chain: null, finalPhaseWindow: null }; }

test('cada turno começa com 120 segundos contados pelo servidor', () => {
  const g=game();
  let clock=syncDuelClock(g, 1000);
  assert.equal(clock.playerId, 1);
  assert.equal(clock.deadlineAt, 1000 + TURN_DURATION_MS);
  assert.equal(clockExpired(g, 121000), true);
  assert.equal(clockExpired(g, 120999), false);
  syncDuelClock(g, 31000);
  assert.equal(clock.turnRemainingMs, 90000);
  g.activePlayerId=2;g.turn=2;
  clock=syncDuelClock(g, 60000);
  assert.equal(clock.deadlineAt, 60000 + TURN_DURATION_MS);
  assert.equal(clock.playerId, 2);
});

test('janela adversária tem 30 segundos e preserva o tempo restante do turno', () => {
  const g=game();
  syncDuelClock(g,1000);
  g.chain={priorityPlayerId:2};
  const response=syncDuelClock(g,21000);
  assert.equal(response.mode,'response');
  assert.equal(response.playerId,2);
  assert.equal(response.turnRemainingMs,100000);
  assert.equal(response.deadlineAt,21000+RESPONSE_DURATION_MS);
  assert.deepEqual(opponentResponsePlayer(g), {playerId:2,action:'CHAIN_PASS'});
  // Respostas adicionais não renovam o relógio original.
  assert.equal(syncDuelClock(g,41000).deadlineAt,51000);
  g.chain=null;
  const resumed=syncDuelClock(g,41000);
  assert.equal(resumed.mode,'turn');
  assert.equal(resumed.deadlineAt,141000);
  assert.equal(resumed.turnRemainingMs,100000);
});

test('janela da fase final do adversário ativa 30 segundos e auto-passe', () => {
  const g=game();
  syncDuelClock(g,2000);
  g.finalPhaseWindow={playerId:2,turnPlayerId:1};
  const c=syncDuelClock(g,12000);
  assert.equal(c.mode,'response');
  assert.equal(c.responseAction,'FINAL_PHASE_PASS');
  assert.equal(c.deadlineAt,42000);
  g.status='finished';
  syncDuelClock(g,14000);
  assert.equal(g.duelClock.deadlineAt,null);
});

test('queda de conexão não marca duelo como abandonado, reentrada continua autenticada', () => {
  const disconnection = socketCode.split("socket.on('disconnect', () => {")[1];
  assert.ok(disconnection);
  assert.doesNotMatch(disconnection, /status\s*=\s*'finished'/);
  assert.doesNotMatch(disconnection, /status='abandoned'/);
  assert.match(socketCode, /socket\.on\('duel:resume'/);
  assert.match(socketCode, /playerToDuel\.get\(userId\)/);
  assert.match(socketCode, /participant\.socketId !== socket\.id/);
  assert.match(socketCode, /TURN_TIMEOUT/);
  assert.match(socketCode, /RESPONSE_TIMEOUT/);
});
