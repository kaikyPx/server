'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const janken = require('../src/game/janken');

function harness() {
  const source = fs.readFileSync(path.join(__dirname, '../src/sockets/duel.socket.js'), 'utf8');
  const events = [];
  const completed = [];
  const module = { exports: {} };
  const fakeRequire = id => {
    if (id === '../game/janken') return { ...janken, selectExpiredJankenChoices: (ids, choices) => janken.selectExpiredJankenChoices(ids, choices, () => 'rock') };
    if (id === '../game/competitive-score-floor' || id === '../game/tournament-attribute' || id === '../game/ranked-bot-policy') return require(id.replace('../','../src/'));
    if (id === 'node:crypto') return require(id);
    if (id === '../config/database') return { pool: { execute: async () => [[]] } };
    if (id === '../middleware/auth') return { verifyToken: () => ({ sub: 1, username: 'Alice' }) };
    if (id === '../game/ocgcore.engine') return { createGame: () => ({}), applyAction: () => ({ ok: true }), completePendingActivationReveal: () => {}, viewFor: () => ({}), PHASE_LABELS: {}, ACTIVATION_REVEAL_DELAY_MS: 700 };
    if (id === '../game/match-rewards') return {};
    if (id === '../services/game-catalog.service') return {};
    if (id === '../services/tournament-banlist.service') return {loadTournamentBanlist:async()=>null};
    if (id === '../game/tournament-banlist') return {validateTournamentDeck:()=>({ok:true})};
    if (id === '../game/banlist') return {};
    if (id === './duel-clock') return { syncDuelClock: () => {}, clockExpired: () => false };
    if (id === './socket-auth') return { socketSessionToken: (h) => h?.auth?.token || '' };
    if (id === '../services/tournament.service') return {};
    throw Error(`Módulo não previsto: ${id}`);
  };
  const sandbox = { module, exports: module.exports, require: fakeRequire, setTimeout: (fn, ms) => setTimeout(fn, ms === 1100 ? 0 : ms), clearTimeout, Date, console };
  vm.runInNewContext(`${source}\nstartResolvedMatch = async (_io, pending, winnerId) => { module.exports._completed.push({ id: pending.id, winnerId }); };\nmodule.exports._completed = [];\nmodule.exports._test = { pendingMatches, playerToPendingMatch, startJankenRoundClock, expireJankenRound, handleJankenChoice, handleJankenTurnDecision, expireJankenTurnDecision, clearPendingMatch };`, sandbox);
  const socketA = { id: 'socket-a', data: { userId: 1 }, emit: (event, payload) => events.push({ userId: 1, event, payload }) };
  const socketB = { id: 'socket-b', data: { userId: 2 }, emit: (event, payload) => events.push({ userId: 2, event, payload }) };
  const io = { sockets: { sockets: new Map([['socket-a', socketA], ['socket-b', socketB]]) } };
  const pending = { id: 'round-test', status: 'choosing', round: 1,
    players: [{userId: 1, username: 'Alice', socketId: 'socket-a'}, {userId: 2, username: 'Bob', socketId: 'socket-b'}], choices: {} };
  const t = module.exports._test;
  t.pendingMatches.set(pending.id, pending);
  t.playerToPendingMatch.set(1, pending.id);
  t.playerToPendingMatch.set(2, pending.id);
  t.startJankenRoundClock(io, pending);
  const cleanup = () => t.clearPendingMatch(pending.id);
  return { t, io, pending, events, socketA, socketB, completed: module.exports._completed, cleanup };
}

test('20 segundos por rodada e somente o servidor determina o vencimento', () => {
  assert.equal(janken.JANKEN_CHOICE_DURATION_MS, 20_000);
  const h = harness();
  try {
    assert.ok(h.pending.deadlineAt - Date.now() <= 20_000);
    assert.ok(h.pending.deadlineAt - Date.now() > 19_000);
    assert.equal(h.pending.round, 1);
  } finally { h.cleanup(); }
});

test('escolha automática preserva jogadas enviadas e não aceita jogadas inválidas', () => {
  const auto = janken.selectExpiredJankenChoices([1, 2], { 1: 'paper' }, () => 'rock');
  assert.equal(auto.choices[1], 'paper');
  assert.equal(auto.choices[2], 'rock');
  assert.deepEqual(auto.autoSelectedUserIds, [2]);
  assert.deepEqual(janken.selectExpiredJankenChoices([1, 2], { 1: 'scissors', 2: 'paper' }, () => 'rock').autoSelectedUserIds, []);
  assert.throws(() => janken.selectExpiredJankenChoices([1], {}, () => 'nope'), /inválida/);
});

test('quando apenas um jogador fica sem escolher, encerra a rodada automaticamente e revela as escolhas', async () => {
  const h = harness();
  try {
    h.pending.choices[1] = 'paper';
    h.pending.deadlineAt = Date.now() - 1;
    assert.equal(await h.t.expireJankenRound(h.io, h.pending), true);
    assert.equal(h.pending.status, 'deciding');
    assert.equal(h.pending.choices[1], 'paper');
    assert.equal(h.pending.choices[2], 'rock');
    const outcome = h.events.filter(event => event.event === 'duel:janken:result');
    assert.equal(outcome.length, 2);
    assert.equal(outcome[0].payload.winnerId, 1);
    assert.equal(outcome[0].payload.autoSelectedUserIds[0], 2);
    assert.equal(h.completed.length, 0, 'o vencedor ainda precisa definir a ordem');
    let reply;
    await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'second'},result=>{reply=result;});
    await new Promise(resolve => setTimeout(resolve, 8));
    assert.equal(reply.ok,true);
    assert.equal(h.completed[0].winnerId, 2, 'escolher segundo entrega o primeiro turno ao rival');
  } finally { h.cleanup(); }
});

test('empate renova os 20 segundos da próxima rodada e cancela o timer antigo', async () => {
  const h = harness();
  try {
    h.pending.choices = {1:'rock',2:'rock'};
    h.pending.deadlineAt = Date.now() - 1;
    assert.equal(await h.t.expireJankenRound(h.io, h.pending), true);
    assert.equal(h.pending.round, 2);
    assert.equal(h.pending.status, 'choosing');
    assert.equal(Object.keys(h.pending.choices).length, 0);
    assert.ok(h.pending.deadlineAt - Date.now() > 19_000);
    const results = h.events.filter(event => event.event === 'duel:janken:result');
    assert.equal(results[0].payload.tie, true);
    assert.equal(results[0].payload.deadlineAt, h.pending.deadlineAt);
    assert.equal(await h.t.expireJankenRound(h.io, h.pending), false);
  } finally { h.cleanup(); }
});

test('escolha recebida após o prazo não prorroga relógio, e sai do pareamento ao cancelar', async () => {
  const h = harness();
  try {
    h.pending.choices[1] = 'paper';
    h.pending.deadlineAt = Date.now() - 1;
    let response;
    await h.t.handleJankenChoice(h.io, h.socketB, { matchId: h.pending.id, choice: 'scissors' }, reply => { response = reply; });
    assert.equal(response.ok, false);
    assert.match(response.error, /20 segundos/);
    assert.equal(h.pending.choices[2], 'rock');
    h.cleanup();
    assert.equal(h.t.pendingMatches.has(h.pending.id), false);
    assert.equal(h.t.playerToPendingMatch.has(2), false);
  } finally { h.cleanup(); }
});

test('jogadas atrasadas de uma rodada anterior não alteram a nova rodada', async () => {
  const h = harness();
  try {
    h.pending.round = 2;
    let response;
    await h.t.handleJankenChoice(h.io, h.socketA, { matchId: h.pending.id, choice: 'paper', round: 1 }, reply => { response = reply; });
    assert.equal(response.ok, false);
    assert.match(response.error, /rodada anterior/);
    assert.equal(Object.keys(h.pending.choices).length, 0);
  } finally { h.cleanup(); }
});
