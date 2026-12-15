'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');

function monster(id, name, atk = 1000, extras = {}) {
  return { id, name, type: 'Effect Monster', level: 4, atk, def: 700,
    description: '', race: 'Spellcaster', ...extras };
}
function setup() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(900000 + i, `Deck Alice ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(901000 + i, `Deck Bruno ${i}`));
  const game = createGame({ duelId: 165, user1: { id: 11, username: 'Alice' },
    user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.activePlayerId = 11;
  game.phase = 'MAIN1';
  game.players[11].field.monsters[0] = monster(71625222, 'Time Wizard', 500,
    { ownerId: 11, instanceId: 'wizard', faceDown: false });
  return game;
}
function toss(game, value) {
  const original = Math.random;
  try {
    Math.random = () => value;
    return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  } finally { Math.random = original; }
}

test('0.16.165: cara destrói todos os monstros adversários, mas não desconta LP de ninguém', () => {
  const game = setup();
  game.players[22].field.monsters[1] = monster(991, 'Adversário forte', 3000,
    { ownerId: 22, instanceId: 'rival1', faceDown: false });
  game.players[22].field.monsters[2] = monster(992, 'Adversário oculto', 2000,
    { ownerId: 22, instanceId: 'rival2', faceDown: true, position: 'defense' });
  const result = toss(game, 0.1);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[1], null);
  assert.equal(game.players[22].field.monsters[2], null);
  assert.equal(game.players[22].graveyard.filter(x => [991, 992].includes(x.id)).length, 2);
  assert.equal(game.players[22].lifePoints, 8000);
  assert.equal(game.players[11].lifePoints, 8000);
  assert.equal(game.players[11].field.monsters[0]?.id, 71625222);
  const log = game.log.findLast(entry => entry.chanceRoll?.cardId === 71625222);
  assert.match(log.message, /sem causar dano/);
  assert.deepEqual(log.chanceRoll.outcomes, ['heads']);
});

test('0.16.165: coroa destrói monstros próprios e pune apenas o controlador (metade do ATK)', () => {
  const game = setup();
  game.players[11].field.monsters[1] = monster(993, 'Aliado A', 1400,
    { ownerId: 11, instanceId: 'own1', faceDown: false });
  game.players[11].field.monsters[2] = monster(994, 'Aliado B', 1000,
    { ownerId: 11, instanceId: 'own2', faceDown: false });
  game.players[22].field.monsters[0] = monster(995, 'Monstro rival', 1800,
    { ownerId: 22, instanceId: 'rival3', faceDown: false });
  const result = toss(game, 0.9);
  assert.equal(result.ok, true, result.reason);
  assert.deepEqual(game.players[11].field.monsters.slice(0, 3), [null, null, null]);
  assert.equal(game.players[11].lifePoints, 8000 - Math.floor((500 + 1400 + 1000) / 2));
  assert.equal(game.players[22].lifePoints, 8000);
  assert.equal(game.players[22].field.monsters[0].name, 'Monstro rival');
  const log = game.log.findLast(entry => entry.chanceRoll?.cardId === 71625222);
  assert.match(log.message, /dano ao controlador/);
  assert.deepEqual(log.chanceRoll.outcomes, ['tails']);
});

test('0.16.165: coroa não soma o ATK de monstros virados para baixo', () => {
  const game = setup();
  game.players[11].field.monsters[1] = monster(996, 'Aliado oculto', 3000,
    { ownerId: 11, instanceId: 'hidden1', faceDown: true, position: 'defense' });
  assert.equal(toss(game, 0.9).ok, true);
  assert.equal(game.players[11].lifePoints, 7750, 'apenas 500 de ATK do Mago do Tempo entram na metade');
  assert.equal(game.players[11].field.monsters[1], null);
});

test('0.16.165: a regra de cara não possui dano nem casos duplicados no motor', () => {
  const engine = fs.readFileSync(path.resolve(__dirname, '../src/game/duel.engine.js'), 'utf8');
  assert.equal((engine.match(/case 'time_wizard':/g) || []).length, 1);
  assert.equal((engine.match(/case 'tremendous_fire':/g) || []).length, 1);
  assert.match(getEffectDefinition({ id: 71625222, name: 'Time Wizard', type: 'Effect Monster' }).description,
    /sem causar dano/);
});
