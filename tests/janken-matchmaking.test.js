'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { isJankenChoice, resolveJanken } = require('../src/game/janken');
const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');

test('jokenpô valida apenas pedra, papel e tesoura', () => {
  assert.equal(isJankenChoice('rock'), true);
  assert.equal(isJankenChoice('paper'), true);
  assert.equal(isJankenChoice('scissors'), true);
  assert.equal(isJankenChoice('lizard'), false);
  assert.equal(isJankenChoice('ROCK'), false);
});

test('jokenpô resolve as três vitórias possíveis e empates', () => {
  assert.equal(resolveJanken('rock', 'scissors'), 1);
  assert.equal(resolveJanken('paper', 'rock'), 1);
  assert.equal(resolveJanken('scissors', 'paper'), 1);
  assert.equal(resolveJanken('scissors', 'rock'), 2);
  assert.equal(resolveJanken('rock', 'paper'), 2);
  assert.equal(resolveJanken('paper', 'scissors'), 2);
  assert.equal(resolveJanken('rock', 'rock'), 0);
  assert.equal(resolveJanken('paper', 'paper'), 0);
  assert.equal(resolveJanken('scissors', 'scissors'), 0);
  assert.equal(resolveJanken('bad', 'rock'), null);
});

test('pareamento abre seleção de jokenpô antes de criar e enviar o estado do duelo', () => {
  assert.match(socket, /playerSocket\.emit\('match:ready'/);
  assert.match(socket, /socket\.on\('duel:janken:choose'/);
  assert.match(socket, /pending\.status !== 'choosing'/);
  assert.match(socket, /pending\.players\.some\(candidate => !pending\.choices\[candidate\.userId\]\)/);
  assert.match(socket, /resolveJanken\(firstChoice, secondChoice\)/);
  assert.match(socket, /pending\.status = 'deciding'/);
  assert.match(socket, /pending\.status = 'resolved'/);
  assert.match(socket, /startJankenTurnDecisionClock\(io, pending\)/);
  assert.match(socket, /await startResolvedMatch\(io, pending, firstPlayerId\)/);
  assert.match(socket, /firstPlayerMethod: 'janken'/);
});

test('perfis de ambos os duelistas expõem a foto ao estado seguro que renderiza a arena', () => {
  assert.match(socket, /SELECT id, username, avatar_url, rating FROM users WHERE id IN/);
  assert.match(socket, /avatarUrl: entry\.avatarUrl/);
  assert.match(engine, /avatarUrl: user\.avatarUrl \|\| null/);
  assert.match(engine, /avatarUrl: p\.avatarUrl \|\| null/);
});
