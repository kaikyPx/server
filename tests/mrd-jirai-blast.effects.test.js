'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH', ownerId: opts.ownerId ?? null,
    instanceId: opts.instanceId || `mrd-${id}-${name}`, faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(880000 + i, `Deck A ${i}`, { type: 'Normal Monster' }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(881000 + i, `Deck B ${i}`, { type: 'Normal Monster' }));
  const game = createGame({ duelId: 2490, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
function battle(game) {
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
}

function callJirai(game, call, toss) {
  const originalRandom = Math.random;
  Math.random = () => toss === 'heads' ? 0.1 : 0.9;
  try {
    const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
    assert.equal(attack.ok, true, attack.reason);
    assert.equal(game.pendingChoice?.type, 'jirai_gumo_coin_call', 'Jirai Gumo must ask for the coin call before the toss');
    const option = game.pendingChoice.candidates.find(item => item.coinCall === call);
    assert.ok(option, 'the requested call should be offered');
    return applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: option.choiceId });
  } finally {
    Math.random = originalRandom;
  }
}

test('MRD: Jirai Gumo asks the controller to call the coin before tossing and resolves a correct call', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(94773007, 'Jirai Gumo', { ownerId: 11, instanceId: 'jirai-gumo-coin-correct', atk: 2200, def: 100, race: 'Insect' });
  game.players[22].field.monsters[0] = monster(880010, 'Rival weak monster', { ownerId: 22, instanceId: 'jirai-target-correct', atk: 1500, def: 1000 });
  battle(game);

  const resolved = callJirai(game, 'heads', 'heads');
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[11].lifePoints, 8000);
  assert.equal(game.players[22].lifePoints, 7300, '2200 ATK should deal 700 battle damage after a correct coin call');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'jirai-target-correct'));
});

test('MRD: Jirai Gumo halves the current LP when the coin call is wrong, then proceeds with battle', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(94773007, 'Jirai Gumo', { ownerId: 11, instanceId: 'jirai-gumo-coin-wrong', atk: 2200, def: 100, race: 'Insect' });
  game.players[22].field.monsters[0] = monster(880011, 'Rival weak monster', { ownerId: 22, instanceId: 'jirai-target-wrong', atk: 1500, def: 1000 });
  battle(game);

  const resolved = callJirai(game, 'tails', 'heads');
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.players[11].lifePoints, 4000, 'wrong call should remove half of 8000 LP');
  assert.equal(game.players[22].lifePoints, 7300, 'the attack still resolves after the coin effect');
});

test('MRD: Blast Juggler can activate only during its controller\'s Standby Phase', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(70138455, 'Blast Juggler', { ownerId: 11, instanceId: 'blast-juggler-phase', atk: 800, def: 900, race: 'Machine' });
  game.players[11].field.monsters[1] = monster(880020, 'Small own monster', { ownerId: 11, instanceId: 'blast-own-small', atk: 500 });
  game.players[22].field.monsters[0] = monster(880021, 'Small rival monster', { ownerId: 22, instanceId: 'blast-rival-small', atk: 1000 });
  game.phase = 'MAIN1';

  const rejected = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(rejected.ok, false);
  assert.match(rejected.reason, /Fase Principal|Fase de Preparação/);
  assert.ok(game.players[11].field.monsters[0], 'Blast Juggler must not be tributed outside the legal phase');
});

test('MRD: Blast Juggler tributes itself and destroys exactly two selected face-up monsters with ATK up to 1000', () => {
  const game = fixture();
  game.phase = 'STANDBY';
  game.players[11].field.monsters[0] = monster(70138455, 'Blast Juggler', { ownerId: 11, instanceId: 'blast-juggler-resolve', atk: 800, def: 900, race: 'Machine' });
  game.players[11].field.monsters[1] = monster(880030, 'Small own monster', { ownerId: 11, instanceId: 'blast-own-target', atk: 500 });
  game.players[22].field.monsters[0] = monster(880031, 'Small rival monster', { ownerId: 22, instanceId: 'blast-rival-target', atk: 1000 });
  game.players[22].field.monsters[1] = monster(880032, 'Too strong rival', { ownerId: 22, instanceId: 'blast-too-strong', atk: 1001 });
  game.players[22].field.monsters[2] = monster(880033, 'Set rival', { ownerId: 22, instanceId: 'blast-face-down', atk: 300, faceDown: true, position: 'defense' });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.type, 'effect_multi_target');
  assert.equal(game.pendingChoice.effectKey, 'blast_juggler');
  assert.equal(game.pendingChoice.minSelect, 2);
  assert.equal(game.pendingChoice.maxSelect, 2);
  assert.equal(game.pendingChoice.candidates.length, 2, 'only face-up monsters with ATK <= 1000 should be offered');
  const chosen = game.pendingChoice.candidates.map(candidate => candidate.choiceId);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: chosen });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[11].field.monsters[0], null, 'Blast Juggler was offered as activation cost');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'blast-juggler-resolve'));
  assert.equal(game.players[11].field.monsters[1], null);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.ok(game.players[22].field.monsters[1], 'monster with ATK above 1000 must remain');
  assert.ok(game.players[22].field.monsters[2], 'face-down monster must not be a legal target');
});

test('MRD: Blast Juggler rejects target lists containing a face-down monster or a monster above 1000 ATK', () => {
  const game = fixture();
  game.phase = 'STANDBY';
  game.players[11].field.monsters[0] = monster(70138455, 'Blast Juggler', { ownerId: 11, instanceId: 'blast-juggler-invalid-target', atk: 800, def: 900, race: 'Machine' });
  game.players[11].field.monsters[1] = monster(880040, 'Small own monster', { ownerId: 11, instanceId: 'blast-valid-target', atk: 400 });
  game.players[22].field.monsters[0] = monster(880041, 'Too strong rival', { ownerId: 22, instanceId: 'blast-invalid-high-target', atk: 1500 });
  game.players[22].field.monsters[1] = monster(880042, 'Set rival', { ownerId: 22, instanceId: 'blast-invalid-set-target', atk: 200, faceDown: true, position: 'defense' });

  const highTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0, target: { targets: [
    { ownerId: 11, zone: 'monster', slot: 1, instanceId: 'blast-valid-target' },
    { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'blast-invalid-high-target' }
  ] } });
  assert.equal(highTarget.ok, false);
  assert.match(highTarget.reason, /ATK atual de 1000 ou menos/);
  assert.ok(game.players[11].field.monsters[0], 'failed activation must not pay the Tribute');

  const faceDownTarget = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0, target: { targets: [
    { ownerId: 11, zone: 'monster', slot: 1, instanceId: 'blast-valid-target' },
    { ownerId: 22, zone: 'monster', slot: 1, instanceId: 'blast-invalid-set-target' }
  ] } });
  assert.equal(faceDownTarget.ok, false);
  assert.match(faceDownTarget.reason, /face-up/);
});

test('MRD: passar a Fase Final abre a Fase de Preparação quando o próximo jogador controla Blast Juggler face-up', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'MAIN2';
  game.activePlayerId = 11;
  game.players[22].field.monsters[0] = monster(70138455, 'Blast Juggler', { ownerId: 22, instanceId: 'blast-juggler-next-standby', atk: 800, def: 900, race: 'Machine' });

  const end = applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'END' });
  assert.equal(end.ok, true, end.reason);
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.phase, 'STANDBY', 'the Standby Phase should be visible if Blast Juggler is available');
  const pass = applyAction(game, 22, { type: 'SELECT_PHASE', phase: 'MAIN1' });
  assert.equal(pass.ok, true, pass.reason);
  assert.equal(game.phase, 'MAIN1');
});

test('MRD: Jirai Gumo e Blast Juggler são efeitos aprovados no catálogo', () => {
  for (const card of [
    monster(94773007, 'Jirai Gumo', { type: 'Effect Monster', atk: 2200, def: 100 }),
    monster(70138455, 'Blast Juggler', { type: 'Effect Monster', atk: 800, def: 900 })
  ]) {
    assert.equal(hasValidatedEffect(card), true, `${card.name} deve estar registrado no conjunto de efeitos validados`);
    assert.equal(isApprovedGameCard(card), true, `${card.name} deve ser elegível ao catálogo MRD aprovado`);
  }
});
