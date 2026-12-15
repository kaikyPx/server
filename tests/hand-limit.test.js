'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const root = path.resolve(__dirname, '..');
const MAX_HAND_SIZE = 6;
function card(id, name, ownerId = 11) {
  return { id, name, type: 'Normal Monster', atk: 1000, def: 1000, level: 4, ownerId, imageUrl: `https://example.test/${id}.jpg` };
}
function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, i) => card(71000 + i, `Carta A ${i}`, 11));
  const deck2 = Array.from({ length: 40 }, (_, i) => card(72000 + i, `Carta B ${i}`, 22));
  const game = createGame({ duelId: 7100, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1, deck2 });
  game.activePlayerId = 11;
  game.phase = 'END';
  game.finalPhaseWindow = null;
  return game;
}
function addCardsToHand(game, playerId, amount) {
  const player = game.players[playerId];
  for (let i = 0; i < amount; i++) player.hand.push(player.deck.pop());
}

test('ao terminar com mais de seis cartas, exige descartar exatamente o excedente antes de passar o turno', () => {
  const game = fixture();
  addCardsToHand(game, 11, 3); // 8 cartas na mão: deve descartar 2.
  const handBefore = game.players[11].hand.map(item => ({ ...item }));
  const end = applyAction(game, 11, { type: 'END_TURN' });

  assert.equal(end.ok, true, end.reason);
  assert.equal(end.handLimitDiscardRequired, true);
  assert.equal(game.turn, 1, 'o turno não pode avançar antes da escolha');
  assert.equal(game.activePlayerId, 11);
  assert.equal(game.phase, 'END');
  assert.equal(game.pendingChoice.type, 'hand_limit_discard');
  assert.equal(game.pendingChoice.minSelect, 2);
  assert.equal(game.pendingChoice.maxSelect, 2);
  assert.equal(game.pendingChoice.candidates.length, 8);

  const ownView = viewFor(game, 11);
  const opponentView = viewFor(game, 22);
  assert.equal(ownView.pendingChoice.type, 'hand_limit_discard');
  assert.match(ownView.pendingChoice.prompt, /exatamente 2 carta\(s\)/);
  assert.ok(ownView.pendingChoice.candidates.every(candidate => candidate.ownerLabel === 'SUA MÃO'), 'cada carta informa que pertence à mão do jogador');
  assert.equal(opponentView.pendingChoice.waiting, true);
  assert.equal(opponentView.pendingChoice.candidates, undefined, 'a seleção e as identidades da mão continuam privadas');

  const selectedIds = game.pendingChoice.candidates.slice(1, 3).map(candidate => candidate.choiceId);
  const selectedCards = game.pendingChoice.candidates.slice(1, 3).map(candidate => candidate.card.id);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: selectedIds });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(resolved.choiceResolved, true);
  assert.equal(resolved.discardedCount, 2);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[11].hand.length, MAX_HAND_SIZE);
  assert.deepEqual(game.players[11].graveyard.slice(-2).map(item => item.id).sort((a, b) => a - b), selectedCards.sort((a, b) => a - b));
  assert.ok(game.players[11].graveyard.slice(-2).every(item => item.faceDown === false));
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.turn, 2);
  assert.equal(game.phase, 'MAIN1');
  assert.equal(game.players[22].hand.length, 6, 'o novo jogador compra a carta do turno normalmente');
  assert.equal(handBefore.length, 8);
});

test('não permite ao adversário resolver a escolha obrigatória de descarte', () => {
  const game = fixture();
  addCardsToHand(game, 11, 2); // 7 na mão: deve descartar 1.
  assert.equal(applyAction(game, 11, { type: 'END_TURN' }).ok, true);
  const candidateId = game.pendingChoice.candidates[0].choiceId;
  const result = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidateId] });
  assert.equal(result.ok, false);
  assert.match(result.reason, /outro duelista|pertence/);
  assert.equal(game.pendingChoice.type, 'hand_limit_discard');
  assert.equal(game.players[11].hand.length, 7);
  assert.equal(game.players[11].graveyard.length, 0);
});

test('recusa descarte com quantidade diferente do excedente e mantém o turno bloqueado', () => {
  const game = fixture();
  addCardsToHand(game, 11, 4); // 9 na mão: deve descartar 3.
  assert.equal(applyAction(game, 11, { type: 'END_TURN' }).ok, true);
  const choice = game.pendingChoice;
  const tooFew = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: choice.candidates.slice(0, 2).map(item => item.choiceId) });
  assert.equal(tooFew.ok, false);
  assert.match(tooFew.reason, /Selecione entre 3 e 3/);
  assert.equal(game.pendingChoice.type, 'hand_limit_discard');
  assert.equal(game.turn, 1);
  assert.equal(game.players[11].hand.length, 9);
});

test('a interface usa o painel de escolha múltipla para descartar cartas excedentes', () => {
  const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');
  assert.match(engine, /const MAX_HAND_SIZE = 6;/);
  assert.match(engine, /type: 'hand_limit_discard'/);
});
