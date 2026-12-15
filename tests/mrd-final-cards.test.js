'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');
const { getEffectDefinition } = require('../src/game/effects.registry');

function monster(id, name, opts = {}) {
  return {
    id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1000, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `mrd-final-cards-${id}-${name}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts
  };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(993000 + i, `Deck A ${i}`, { type: 'Normal Monster' }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(994000 + i, `Deck B ${i}`, { type: 'Normal Monster' }));
  const game = createGame({ duelId: 2655, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    const player = game.players[id];
    player.normalSummoned = false;
    player.hand = [];
    player.field.monsters = [null, null, null, null, null];
    player.field.spells = [null, null, null, null, null];
    player.field.fieldSpell = null;
  }
  return game;
}
function enterBattle(game, activePlayerId = 11, turn = 2) {
  game.activePlayerId = activePlayerId;
  game.turn = turn;
  game.phase = 'BATTLE';
}
test('MRD: Insect Soldiers of the Sky gains 1000 ATK only while attacking a WIND monster during damage calculation', () => {
  const game = fixture();
  const insect = monster(7019529, 'Insect Soldiers of the Sky', { ownerId: 11, instanceId: 'insect-soldiers-wind', atk: 1000, def: 800, attribute: 'WIND', race: 'Insect' });
  const windTarget = monster(993100, 'WIND target', { ownerId: 22, instanceId: 'wind-target', atk: 1800, def: 1200, attribute: 'WIND', race: 'Winged Beast' });
  game.players[11].field.monsters[0] = insect;
  game.players[22].field.monsters[0] = windTarget;
  enterBattle(game);

  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, 7800, 'ATK is 2000 for this calculation: destroy an 1800 ATK WIND monster and inflict 200 damage');
  assert.equal(game.players[22].field.monsters[0], null);
  assert.equal(game.players[11].field.monsters[0].atk, 1000, 'the 1000-point increase must not become a permanent ATK modifier');
  assert.match(game.log.map(item => item.message || '').join('\n'), /Insect Soldiers of the Sky: ganhou 1000 ATK apenas durante este cálculo de dano/);
});

test('MRD: Insect Soldiers of the Sky gets no attack bonus against non-WIND monsters', () => {
  const game = fixture();
  const insect = monster(7019529, 'Insect Soldiers of the Sky', { ownerId: 11, instanceId: 'insect-soldiers-fire', atk: 1000, def: 800, attribute: 'WIND', race: 'Insect' });
  const fireTarget = monster(993101, 'FIRE target', { ownerId: 22, instanceId: 'fire-target', atk: 1800, def: 1200, attribute: 'FIRE', race: 'Pyro' });
  game.players[11].field.monsters[0] = insect;
  game.players[22].field.monsters[0] = fireTarget;
  enterBattle(game);

  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7200, 'base 1000 ATK loses against the 1800 ATK FIRE monster');
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[22].field.monsters[0].instanceId, 'fire-target');
  assert.doesNotMatch(game.log.map(item => item.message || '').join('\n'), /Insect Soldiers of the Sky: ganhou 1000 ATK/);
});

test('MRD: Mushroom Man #2 removes 300 LP from its face-up controller at the beginning of that player\'s turn', () => {
  const game = fixture();
  game.activePlayerId = 22;
  game.phase = 'END';
  game.players[11].field.monsters[0] = monster(93900406, 'Mushroom Man #2', { ownerId: 11, instanceId: 'mushroom-face-up', atk: 1250, def: 800, faceDown: false });
  const result = applyAction(game, 22, { type: 'END_TURN' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.activePlayerId, 11);
  assert.equal(game.turn, 3);
  assert.equal(game.players[11].lifePoints, 7700);
  assert.match(game.log.map(item => item.message || '').join('\n'), /Mushroom Man #2: Alice perdeu 300 LP na Fase de Preparação/);
});

test('MRD: Mushroom Man #2 does not drain LP while face-down', () => {
  const game = fixture();
  game.activePlayerId = 22;
  game.phase = 'END';
  game.players[11].field.monsters[0] = monster(93900406, 'Mushroom Man #2', { ownerId: 11, instanceId: 'mushroom-set', faceDown: true, position: 'defense' });
  const result = applyAction(game, 22, { type: 'END_TURN' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 8000);
});

test("MRD: Mushroom Man #2 pays 500 LP at its controller's own End Phase and permanently transfers control", () => {
  const game = fixture();
  const mushroom = monster(93900406, 'Mushroom Man #2', { ownerId: 11, instanceId: 'mushroom-transfer', atk: 1250, def: 800 });
  game.players[11].field.monsters[0] = mushroom;
  const end = applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'END' });
  assert.equal(end.ok, true, end.reason);
  assert.equal(game.phase, 'END');
  assert.equal(game.finalPhaseWindow?.playerId, 11, 'the card makes an optional End Phase activation available to its own controller');

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.players[11].lifePoints, 7500, 'pay 500 LP as an activation cost');
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[22].field.monsters.some(card => card?.instanceId === 'mushroom-transfer'), true);
  assert.equal(game.players[22].field.monsters.find(card => card?.instanceId === 'mushroom-transfer').ownerId, 11,
    'owner remains Alice even while Bruno controls the card');
  assert.equal(game.players[22].lifePoints, 7700, 'after the End Phase, the next controller loses 300 LP in their own Standby Phase');
});

test('MRD: Mushroom Man #2 cannot offer the control transfer if its controller cannot pay or the opponent field is full', () => {
  const noLP = fixture();
  noLP.players[11].lifePoints = 500;
  noLP.players[11].field.monsters[0] = monster(93900406, 'Mushroom Man #2', { ownerId: 11, instanceId: 'mushroom-no-lp' });
  const noLpEnd = applyAction(noLP, 11, { type: 'SELECT_PHASE', phase: 'END' });
  assert.equal(noLpEnd.ok, true, noLpEnd.reason);
  assert.notEqual(noLP.finalPhaseWindow?.playerId, 11, 'an unaffordable effect does not reserve the End Phase priority');
  assert.equal(noLP.players[11].lifePoints, 500);

  const fullField = fixture();
  fullField.players[11].field.monsters[0] = monster(93900406, 'Mushroom Man #2', { ownerId: 11, instanceId: 'mushroom-no-zone' });
  fullField.players[22].field.monsters = Array.from({ length: 5 }, (_, i) => monster(994200 + i, `Occupied ${i}`, { ownerId: 22 }));
  const fullEnd = applyAction(fullField, 11, { type: 'SELECT_PHASE', phase: 'END' });
  assert.equal(fullEnd.ok, true, fullEnd.reason);
  assert.notEqual(fullField.finalPhaseWindow?.playerId, 11, 'no legal activation when the opponent has no free monster zone');
  assert.equal(fullField.players[11].lifePoints, 8000);
  assert.equal(fullField.players[11].field.monsters[0].instanceId, 'mushroom-no-zone');
});

test('MRD: Insect Soldiers of the Sky and Mushroom Man #2 are in the validated effect catalogue', () => {
  for (const [id, name] of [[7019529, 'Insect Soldiers of the Sky'], [93900406, 'Mushroom Man #2']]) {
    const card = { id, name, card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
    assert.equal(getEffectDefinition(card)?.key, name === 'Insect Soldiers of the Sky' ? 'insect_soldiers_of_the_sky' : 'mushroom_man_2');
    assert.equal(hasValidatedEffect(card), true, `${name} must have validated effect support`);
    assert.equal(isApprovedGameCard(card), true, `${name} must be eligible for the MRD pool`);
    assert.ok(CURATED_CARD_IDS.includes(id), `${name} must be in the curated import whitelist`);
  }
});
