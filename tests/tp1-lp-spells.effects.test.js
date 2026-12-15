'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasImplementedEffect, hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');

function monster(id, name) {
  return { id, name, type: 'Normal Monster', atk: 1000, def: 1000, level: 4, race: 'Warrior', description: '', imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(930000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(940000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 30631, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    game.players[id].normalSummoned = false;
    game.players[id].hand = [];
  }
  return game;
}
function activateSpell(game, id, name) {
  game.players[11].hand = [{ id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: '', description: '', imageUrl: null, ownerId: 11, instanceId: `tp1-lp-${id}` }];
  return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
}

const FAMILY = [
  { id: 20871001, name: 'Blue Medicine', key: 'blue_medicine' },
  { id: 56260110, name: 'Raimei', key: 'raimei' }
];

test('TP1: Blue Medicine e Raimei têm handlers, testes e IDs aprovados no catálogo', () => {
  for (const item of FAMILY) {
    const candidate = { id: item.id, name: item.name, card_type: 'Spell Card', first_tcg_date: '2002-09-01' };
    assert.equal(getEffectDefinition(candidate)?.key, item.key, `${item.name}: registro de efeito`);
    assert.equal(hasImplementedEffect(candidate), true, `${item.name}: handler implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${item.name}: efeito validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${item.name}: aprovada para o catálogo`);
    assert.ok(CURATED_CARD_IDS.includes(item.id), `${item.name}: ID na whitelist`);
  }
});

test('TP1: Blue Medicine recupera exatamente 400 LP do controlador e vai ao Cemitério', () => {
  const game = fixture();
  game.players[11].lifePoints = 7600;
  game.players[22].lifePoints = 6200;
  const result = activateSpell(game, 20871001, 'Blue Medicine');
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 8000);
  assert.equal(game.players[22].lifePoints, 6200, 'não altera os LP do oponente');
  assert.ok(game.players[11].graveyard.some(card => card.id === 20871001 || card.name === 'Blue Medicine'));
  assert.equal(viewFor(game, 11).players['11'].lifePoints, 8000);
});

test('TP1: Raimei causa exatamente 300 LP de dano ao oponente sem alterar os LP do controlador', () => {
  const game = fixture();
  game.players[11].lifePoints = 5400;
  game.players[22].lifePoints = 8000;
  const result = activateSpell(game, 56260110, 'Raimei');
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 5400, 'não causa dano ao controlador');
  assert.equal(game.players[22].lifePoints, 7700);
  assert.ok(game.players[11].graveyard.some(card => card.id === 56260110 || card.name === 'Raimei'));
  assert.equal(viewFor(game, 22).players['22'].lifePoints, 7700);
});
