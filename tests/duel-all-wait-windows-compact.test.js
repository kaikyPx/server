'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, viewFor } = require('../src/game/duel.engine');

const root = path.resolve(__dirname, '..');

function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, index) => ({
    id: 1000 + index, name: `Carta Alice ${index}`, type: 'Normal Monster', atk: 1000, def: 1000, level: 4
  }));
  const deck2 = Array.from({ length: 40 }, (_, index) => ({
    id: 2000 + index, name: `Carta Bruno ${index}`, type: 'Normal Monster', atk: 1000, def: 1000, level: 4
  }));
  return createGame({
    duelId: 150300,
    user1: { id: 11, username: 'Alice' },
    user2: { id: 22, username: 'Bruno' },
    deck1,
    deck2
  });
}

test('todos os tipos de escolhas privadas projetam apenas estado de espera para o adversário', () => {
  const types = [
    'effect_cost_choice', 'effect_target', 'effect_multi_target', 'effect_multi_choice',
    'deck_search', 'flip_target', 'position_effect_target', 'hand_limit_discard', 'jirai_gumo_coin_call'
  ];

  for (const type of types) {
    const game = fixture();
    game.pendingChoice = {
      id: `private-${type}`,
      type,
      playerId: 11,
      prompt: 'Informação privada que o adversário não deve receber.',
      sourceCard: { id: 777, name: 'Carta secreta', type: 'Spell Card', imageUrl: null },
      candidates: [{
        choiceId: 'private-candidate',
        ownerId: 11,
        card: { id: 888, name: 'Candidata secreta', type: 'Normal Monster', atk: 1000, def: 1000 },
        ref: { ownerId: 11, zone: 'hand', index: 0 }
      }]
    };

    const chooserView = viewFor(game, 11);
    const waitingView = viewFor(game, 22);
    assert.equal(chooserView.pendingChoice.waiting, false, `${type}: o responsável deve manter sua seleção`);
    assert.equal(chooserView.pendingChoice.candidates.length, 1, `${type}: o responsável recebe as opções`);
    assert.equal(waitingView.pendingChoice.waiting, true, `${type}: o adversário recebe o estado de espera`);
    assert.equal(waitingView.pendingChoice.playerId, 11, `${type}: o jogador que escolhe é identificado`);
    assert.equal(waitingView.pendingChoice.playerName, 'Alice', `${type}: o nome do jogador é público`);
    assert.equal(waitingView.pendingChoice.candidates, undefined, `${type}: as opções permanecem privadas`);
    assert.equal(waitingView.pendingChoice.sourceCard, undefined, `${type}: a carta de origem não é exposta`);
    assert.doesNotMatch(waitingView.pendingChoice.prompt, /Informação privada/);
  }
});
