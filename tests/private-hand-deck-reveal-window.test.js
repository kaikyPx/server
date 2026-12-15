'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor, PRIVATE_CARD_REVEAL_DURATION_MS } = require('../src/game/duel.engine');

const root = path.join(__dirname, '..');
function card(id, name, type = 'Normal Monster', ownerId = 11) {
  return { id, name, type, atk: 1000, def: 1000, level: 4, race: 'Warrior', attribute: 'EARTH', ownerId, imageUrl: `https://example.test/${id}.jpg` };
}
function spell(id, name, ownerId = 11) {
  return { ...card(id, name, 'Spell Card', ownerId), atk: 0, def: 0, level: 0, race: '' };
}
function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, i) => card(61000 + i, `Deck próprio ${i}`, 'Normal Monster', 11));
  const deck2 = Array.from({ length: 40 }, (_, i) => card(62000 + i, `Deck rival ${i}`, 'Normal Monster', 22));
  const game = createGame({ duelId: 6700, user1: { id: 11, username: 'Duelista A' }, user2: { id: 22, username: 'Duelista B' }, deck1, deck2 });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  return game;
}
function activate(game, sourceCard) {
  game.players[11].hand = [sourceCard];
  return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
}

test('Ancient Telescope abre uma janela de 3 segundos só para quem ativou e mostra as cinco cartas do topo', () => {
  const game = fixture();
  game.players[22].deck = Array.from({ length: 6 }, (_, i) => card(63000 + i, `Topo ${i + 1}`, 'Normal Monster', 22));
  const deckBefore = game.players[22].deck.map(item => item.name);
  const result = activate(game, spell(17092736, 'Ancient Telescope'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(PRIVATE_CARD_REVEAL_DURATION_MS, 3000);

  const ownView = viewFor(game, 11);
  const opponentView = viewFor(game, 22);
  assert.equal(ownView.pendingPrivateCardReveal.durationMs, 3000);
  assert.equal(ownView.pendingPrivateCardReveal.cardName, 'Ancient Telescope');
  assert.deepEqual(ownView.pendingPrivateCardReveal.cards.map(item => item.name), ['Topo 6', 'Topo 5', 'Topo 4', 'Topo 3', 'Topo 2']);
  assert.equal(ownView.pendingPrivateCardReveal.cards[0].zoneLabel, 'Topo do Deck rival');
  assert.equal(opponentView.pendingPrivateCardReveal, null, 'a lista privada não pode ser entregue ao adversário');
  assert.deepEqual(game.players[22].deck.map(item => item.name), deckBefore, 'o efeito não muda a ordem do Deck');
});

test('The Inexperienced Spy abre a mesma janela privada com apenas uma carta aleatória da mão', () => {
  const game = fixture();
  game.players[22].hand = [
    spell(64001, 'Segredo A', 22),
    spell(64002, 'Segredo B', 22),
    card(64003, 'Segredo C', 'Normal Monster', 22)
  ];
  const result = activate(game, spell(81820689, 'The Inexperienced Spy'));
  assert.equal(result.ok, true, result.reason);

  const ownView = viewFor(game, 11);
  const opponentView = viewFor(game, 22);
  assert.equal(ownView.pendingPrivateCardReveal.durationMs, 3000);
  assert.equal(ownView.pendingPrivateCardReveal.cards.length, 1);
  assert.ok(game.players[22].hand.some(item => item.name === ownView.pendingPrivateCardReveal.cards[0].name));
  assert.equal(ownView.pendingPrivateCardReveal.cards[0].zoneLabel, 'Mão rival');
  assert.equal(opponentView.pendingPrivateCardReveal, null, 'o adversário não recebe o conteúdo revelado');
});

test('o motor deixa de enviar a revelação assim que a janela de 3 segundos expira', () => {
  const game = fixture();
  game.players[22].deck = [card(65001, 'Carta do topo', 'Normal Monster', 22)];
  const result = activate(game, spell(17092736, 'Ancient Telescope'));
  assert.equal(result.ok, true, result.reason);
  assert.ok(viewFor(game, 11).pendingPrivateCardReveal);
  game.pendingPrivateCardReveal.expiresAt = Date.now() - 1;
  assert.equal(viewFor(game, 11).pendingPrivateCardReveal, null);
  assert.equal(viewFor(game, 22).pendingPrivateCardReveal, null);
});

test('a janela visual usa o payload privado, mostra arte/nome e conserva a regra de 2 segundos de The Stern Mystic', () => {
  const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
  const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');
  assert.match(socket, /function schedulePrivateCardRevealExpiry\(io, game\)/);
  assert.match(socket, /game\.pendingPrivateCardReveal = null/);
  assert.match(engine, /const PRIVATE_CARD_REVEAL_DURATION_MS = 3000;/);
  assert.match(engine, /const STERN_MYSTIC_REVEAL_DURATION_MS = 2000;/);
  assert.match(engine, /Number\(game\.pendingPrivateCardReveal\.playerId\) === Number\(viewerId\)/);
});
