'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const root = path.resolve(__dirname, '..');
function card(id, name) {
  return { id, name, type: 'Normal Monster', atk: 1000, def: 1000, level: 4, race: 'Warrior', description: '' };
}
function makeGame() {
  const deckA = Array.from({ length: 40 }, (_, i) => card(1000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => card(2000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 7788, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].hand = [{ id: 72302403, name: 'Swords of Revealing Light', type: 'Spell Card', race: 'Continuous', atk: 0, def: 0, level: 0, ownerId: 11, instanceId: 'swords-counter-test' }];
  game.players[22].hand = [];
  return game;
}
function endActiveTurn(game) {
  const playerId = Number(game.activePlayerId);
  game.phase = 'END';
  game.finalPhaseWindow = null;
  const result = applyAction(game, playerId, { type: 'END_TURN' });
  assert.equal(result.ok, true, result.reason);
  return playerId;
}
function activeSwords(game) {
  return game.players[11].field.spells.find(item => item?.id === 72302403) || null;
}

test('Espadas da Luz Reveladora inicia em 3 e reduz somente ao encerrar turnos do oponente', () => {
  const game = makeGame();
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 3);

  endActiveTurn(game); // turno de quem controla as Espadas: não reduz
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 3);
  endActiveTurn(game); // primeiro turno adversário concluído
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 2);
  endActiveTurn(game); // turno do controlador
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 2);
  endActiveTurn(game); // segundo turno adversário concluído
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 1);
  endActiveTurn(game); // turno do controlador
  assert.equal(activeSwords(game)?.swordsTurnsRemaining, 1);
  endActiveTurn(game); // terceiro turno adversário concluído: destrói a magia
  assert.equal(activeSwords(game), null);
  const inGraveyard = game.players[11].graveyard.find(item => item.id === 72302403);
  assert.ok(inGraveyard, 'Espadas deve ir ao Cemitério após o terceiro turno adversário');
  assert.equal(inGraveyard.swordsTurnsRemaining, 0);
  assert.match(game.log.map(entry => entry.message).join('\n'), /completou os três turnos do oponente/);
});
