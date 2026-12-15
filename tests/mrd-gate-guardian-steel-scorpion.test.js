'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { hasValidatedEffect, hasValidatedSummonMechanic, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS, CURATED_PROCEDURE_MONSTER_IDS, CURATED_SUMMON_CARD_IDS } = require('../src/game/card-pool');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1000, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `mrd-final-${id}-${name}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(990000 + i, `Deck A ${i}`, { type: 'Normal Monster', race: 'Warrior' }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(991000 + i, `Deck B ${i}`, { type: 'Normal Monster', race: 'Warrior' }));
  const game = createGame({ duelId: 2630, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    game.players[id].normalSummoned = false;
    game.players[id].hand = [];
    game.players[id].field.monsters = [null, null, null, null, null];
    game.players[id].field.spells = [null, null, null, null, null];
  }
  return game;
}
function battle(game, playerId = 11, turn = 2) {
  game.activePlayerId = playerId;
  game.turn = turn;
  game.phase = 'BATTLE';
  game.players[playerId].normalSummoned = true;
}
function enterEndPhase(game, playerId, turn) {
  game.activePlayerId = playerId;
  game.turn = turn;
  game.phase = 'MAIN2';
  game.finalPhaseWindow = null;
  const result = applyAction(game, playerId, { type: 'SELECT_PHASE', phase: 'END' });
  assert.equal(result.ok, true, result.reason);
}

test('MRD: Gate Guardian só pode entrar pelo procedimento dedicado e tributa Sanga, Kazejin e Suijin face-up', () => {
  const game = fixture();
  const sanga = monster(25955164, 'Sanga of the Thunder', { ownerId: 11, instanceId: 'gg-sanga', race: 'Thunder' });
  const kazejin = monster(62340868, 'Kazejin', { ownerId: 11, instanceId: 'gg-kazejin', race: 'Fiend' });
  const suijin = monster(98434877, 'Suijin', { ownerId: 11, instanceId: 'gg-suijin', race: 'Aqua' });
  const guardian = monster(25833572, 'Gate Guardian', { ownerId: 11, instanceId: 'gate-guardian-hand', atk: 3750, def: 3400, level: 11 });
  game.players[11].field.monsters[0] = sanga;
  game.players[11].field.monsters[2] = kazejin;
  game.players[11].field.monsters[4] = suijin;
  game.players[11].hand = [guardian];

  const normalSummon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [0, 2, 4] });
  assert.equal(normalSummon.ok, false, 'Gate Guardian must not use the generic Normal Summon action');
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'gate-guardian-hand'));

  const wrongGenericSpecial = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(wrongGenericSpecial.ok, false, 'the generic Special Summon route must not bypass the named tribute procedure');

  const result = applyAction(game, 11, { type: 'GATE_GUARDIAN_SUMMON', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].normalSummoned, false, 'special summoning Gate Guardian does not consume the Normal Summon');
  assert.ok(!game.players[11].hand.some(card => card.instanceId === 'gate-guardian-hand'));
  assert.deepEqual([sanga, kazejin, suijin].map(card => game.players[11].graveyard.some(item => item.instanceId === card.instanceId)), [true, true, true]);
  const summoned = game.players[11].field.monsters[result.slot];
  assert.equal(summoned.name, 'Gate Guardian');
  assert.equal(summoned.position, 'attack');
  assert.equal(summoned.faceDown, false, 'the procedure Special Summons Gate Guardian face-up');
  assert.equal(summoned.summonMethod, 'special');
});

test('MRD: Gate Guardian recusa o procedimento se um dos três materiais estiver virado para baixo ou faltar', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(25955164, 'Sanga of the Thunder', { ownerId: 11, instanceId: 'gg-invalid-sanga' });
  game.players[11].field.monsters[1] = monster(62340868, 'Kazejin', { ownerId: 11, instanceId: 'gg-invalid-kazejin', faceDown: true, position: 'defense' });
  game.players[11].field.monsters[2] = monster(98434877, 'Suijin', { ownerId: 11, instanceId: 'gg-invalid-suijin' });
  game.players[11].hand = [monster(25833572, 'Gate Guardian', { ownerId: 11, instanceId: 'gg-invalid-hand', level: 11 })];
  const result = applyAction(game, 11, { type: 'GATE_GUARDIAN_SUMMON', handIndex: 0 });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Sanga of the Thunder.*Kazejin.*Suijin/);
  assert.ok(game.players[11].field.monsters[0]);
  assert.ok(game.players[11].field.monsters[1]);
  assert.ok(game.players[11].field.monsters[2]);
  assert.equal(game.players[11].hand.length, 1);
});

test('MRD: Steel Scorpion marca não-Máquina que o ataca e destrói na Fase Final do segundo turno posterior do atacante', () => {
  const game = fixture();
  const attacker = monster(990101, 'Warrior Attacker', { ownerId: 11, instanceId: 'steel-scorpion-marked-attacker', atk: 800, def: 500, race: 'Warrior' });
  const scorpion = monster(13599884, 'Steel Scorpion', { ownerId: 22, instanceId: 'steel-scorpion-target', atk: 250, def: 300, race: 'Machine', position: 'defense' });
  game.players[11].field.monsters[0] = attacker;
  game.players[22].field.monsters[0] = scorpion;
  battle(game, 11, 2);
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[0], null, 'o alvo pode ser destruído na batalha; a marca atrasada permanece no atacante');
  assert.deepEqual(attacker.steelScorpionMarks, [{ duePlayerId: 11, dueTurn: 6, sourceScorpionInstanceId: 'steel-scorpion-target' }]);

  enterEndPhase(game, 11, 4);
  assert.ok(game.players[11].field.monsters[0], 'não destrói no primeiro turno próprio posterior ao ataque');
  enterEndPhase(game, 11, 6);
  assert.equal(game.players[11].field.monsters[0], null, 'destrói na Fase Final do segundo turno próprio posterior ao ataque');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'steel-scorpion-marked-attacker'));
  assert.match(game.log.map(item => item.message || '').join('\n'), /Steel Scorpion.*foi destruído na Fase Final do segundo turno posterior/);
});

test('MRD: Steel Scorpion não marca Máquinas e também marca atacante quando é revelado de Defesa Baixada', () => {
  const machineGame = fixture();
  const machine = monster(990102, 'Machine Attacker', { ownerId: 11, instanceId: 'steel-scorpion-machine-attacker', atk: 800, race: 'Machine' });
  machineGame.players[11].field.monsters[0] = machine;
  machineGame.players[22].field.monsters[0] = monster(13599884, 'Steel Scorpion', { ownerId: 22, instanceId: 'steel-scorpion-vs-machine', def: 300, race: 'Machine', position: 'defense' });
  battle(machineGame, 11, 2);
  assert.equal(applyAction(machineGame, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 }).ok, true);
  assert.equal(machine.steelScorpionMarks, undefined);

  const setScorpionGame = fixture();
  const nonMachine = monster(990103, 'Set Scorpion Attacker', { ownerId: 11, instanceId: 'steel-scorpion-set-attacker', atk: 800, race: 'Warrior' });
  setScorpionGame.players[11].field.monsters[0] = nonMachine;
  setScorpionGame.players[22].field.monsters[0] = monster(13599884, 'Steel Scorpion', { ownerId: 22, instanceId: 'steel-scorpion-set-target', def: 300, race: 'Machine', position: 'defense', faceDown: true });
  battle(setScorpionGame, 11, 2);
  assert.equal(applyAction(setScorpionGame, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 }).ok, true);
  assert.deepEqual(nonMachine.steelScorpionMarks, [{ duePlayerId: 11, dueTurn: 6, sourceScorpionInstanceId: 'steel-scorpion-set-target' }],
    'Steel Scorpion revelado pelo ataque em Defesa também registra o atacante não-Máquina');
});

test('MRD: Steel Scorpion e Gate Guardian estão no catálogo validado e a UI apresenta o procedimento especial', () => {
  const scorpion = { id: 13599884, name: 'Steel Scorpion', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
  const guardian = { id: 25833572, name: 'Gate Guardian', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
  assert.equal(hasValidatedEffect(scorpion), true);
  assert.equal(isApprovedGameCard(scorpion), true);
  assert.ok(CURATED_CARD_IDS.includes(13599884));
  assert.equal(hasValidatedSummonMechanic(guardian), true);
  assert.equal(isApprovedGameCard(guardian), true);
  assert.ok(CURATED_PROCEDURE_MONSTER_IDS.includes(25833572));
  assert.ok(CURATED_SUMMON_CARD_IDS.includes(25833572));
});
