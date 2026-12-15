'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');

const root = path.resolve(__dirname, '..');
function card(id, name, type = 'Effect Monster', extra = {}) {
  return { id, name, type, atk: 1200, def: 900, level: 4, race: 'Warrior', imageUrl: null,
    description: '', ownerId: null, instanceId: `normal-spell-${id}`, ...extra };
}
function fixture() {
  const deckA = Array.from({ length: 12 }, (_, i) => card(7000 + i, `Monstro A ${i}`));
  const deckB = Array.from({ length: 12 }, (_, i) => card(8000 + i, `Monstro B ${i}`));
  const game = createGame({ duelId: 1490, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 1;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].hand = [];
  game.players[22].hand = [];
  return game;
}

test('Magia Normal baixada pode ser ativada no mesmo turno e resolver normalmente', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [card(55144522, 'Pot of Greed', 'Spell Card', { race: 'Normal', ownerId: 11, instanceId: 'pot-normal-set-turn' })];
  player.deck = [card(1001, 'Compra A'), card(1002, 'Compra B'), card(1003, 'Compra C')];

  const set = applyAction(game, 11, { type: 'SET', handIndex: 0 });
  assert.equal(set.ok, true, set.reason);
  assert.equal(player.field.spells[set.slot].faceDown, true);
  assert.equal(player.field.spells[set.slot].setTurn, game.turn);

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: set.slot });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(activation.chainResolved, true);
  assert.equal(player.hand.length, 2, 'Pot of Greed compra duas cartas após a ativação');
  assert.equal(player.field.spells[set.slot], null, 'a Magia Normal vai ao Cemitério após resolver');
  assert.ok(player.graveyard.some(item => item.instanceId === 'pot-normal-set-turn'));
});

test('Magia Rápida baixada continua bloqueada para ativação no mesmo turno', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [card(5318639, 'Mystical Space Typhoon', 'Spell Card', { race: 'Quick-Play', ownerId: 11, instanceId: 'mst-set-turn' })];

  const set = applyAction(game, 11, { type: 'SET', handIndex: 0 });
  assert.equal(set.ok, true, set.reason);
  player.field.spells[1] = card(90001, 'Armadilha alvo', 'Trap Card', { ownerId: 22, faceDown: true, setTurn: 0 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: set.slot });
  assert.equal(activation.ok, false);
  assert.match(activation.reason, /Magia Normal/);
  assert.equal(player.field.spells[set.slot].faceDown, true, 'a carta permanece baixada após a tentativa inválida');
});
