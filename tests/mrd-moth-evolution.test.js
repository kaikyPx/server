"use strict";

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Normal Monster', atk: opts.atk ?? 300, def: opts.def ?? 200,
    level: opts.level ?? 1, race: opts.race || 'Insect', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `moth-${id}`, faceDown: Boolean(opts.faceDown),
    position: opts.position || 'attack', ...opts };
}
function cocoon(instanceId = 'cocoon-hand') {
  return { id: 40240595, name: 'Cocoon of Evolution', type: 'Effect Monster', atk: 0, def: 2000, level: 3,
    race: 'Insect', attribute: 'EARTH', ownerId: 11, instanceId };
}
function larvae(instanceId = 'larvae-hand') {
  return { id: 87756343, name: 'Larvae Moth', type: 'Effect Monster', atk: 500, def: 400, level: 2,
    race: 'Insect', attribute: 'EARTH', ownerId: 11, instanceId };
}
function greatMoth(instanceId = 'great-moth-hand') {
  return { id: 14141448, name: 'Great Moth', type: 'Effect Monster', atk: 2600, def: 2500, level: 8,
    race: 'Insect', attribute: 'EARTH', ownerId: 11, instanceId };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(91000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(92000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 2477, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  game.players[11].hand = [cocoon(), larvae(), greatMoth()];
  game.players[11].field.monsters[0] = monster(91050, 'Petit Moth', { ownerId: 11, instanceId: 'petit-faceup', atk: 300, def: 200, level: 1, faceDown: false });
  return game;
}
function choosePendingTarget(game, playerId, instanceId) {
  const choice = game.pendingChoice;
  assert.ok(choice, 'a ativação deve abrir escolha de alvo');
  const candidate = choice.candidates.find(item => item.card.instanceId === instanceId);
  assert.ok(candidate, `alvo ${instanceId} deveria ser oferecido`);
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}
function equipCocoon(game) {
  game.players[11].field.monsters[1] = monster(91051, 'Petit Moth', { ownerId: 11, instanceId: 'petit-facedown', atk: 300, def: 200, faceDown: true, position: 'defense' });
  game.players[11].field.monsters[2] = monster(91052, 'Outro Inseto', { ownerId: 11, instanceId: 'not-petit', atk: 100, def: 100 });
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.effectKey, 'cocoon_of_evolution');
  assert.deepEqual(game.pendingChoice.candidates.map(candidate => candidate.card.instanceId), ['petit-faceup'], 'Cocoon deve listar apenas Petit Moth próprio face-up');
  const chosen = choosePendingTarget(game, 11, 'petit-faceup');
  assert.equal(chosen.ok, true, chosen.reason);
  const equipped = game.players[11].field.spells.find(item => item?.equippedToInstanceId === 'petit-faceup');
  assert.ok(equipped, 'Cocoon deve permanecer equipado no campo');
  assert.equal(equipped.cocoonEquippedTurn, 2);
  return equipped;
}
function endTurn(game) {
  game.phase = 'END';
  const playerId = game.activePlayerId;
  let result = applyAction(game, playerId, { type: 'END_TURN' });
  if (result.handLimitDiscardRequired && game.pendingChoice?.type === 'hand_limit_discard') {
    const candidate = game.pendingChoice.candidates[0];
    result = applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] });
  }
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice, null, 'a fixture não deve deixar escolhas pendentes após encerrar o turno');
}
function advanceToTurn(game, turn) {
  while (game.turn < turn) endTurn(game);
  assert.equal(game.turn, turn);
  assert.equal(game.activePlayerId, 11);
  assert.equal(game.phase, 'MAIN1');
}

test('MRD: família Cocoon/Petit Moth valida equipagem, estatísticas e turnos exatos de evolução', () => {
  const game = fixture();
  equipCocoon(game);
  const petit = game.players[11].field.monsters[0];
  const view = viewFor(game, 11);
  assert.deepEqual([petit.atk, petit.def], [300, 200], 'a equipagem preserva os dados impressos do monstro');
  assert.deepEqual([view.players[11].field.monsters[0].atk, view.players[11].field.monsters[0].def], [0, 2000], 'os atributos efetivos passam a 0/2000');
  assert.equal(hasValidatedEffect({ id: 40240595, name: 'Cocoon of Evolution', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
  assert.equal(hasValidatedEffect({ id: 87756343, name: 'Larvae Moth', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
  assert.equal(hasValidatedEffect({ id: 14141448, name: 'Great Moth', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
  assert.equal(isApprovedGameCard({ id: 40240595, name: 'Cocoon of Evolution', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
  assert.equal(isApprovedGameCard({ id: 87756343, name: 'Larvae Moth', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
  assert.equal(isApprovedGameCard({ id: 14141448, name: 'Great Moth', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
});

test('MRD: Larvae Moth não pode ser Invocado Normalmente nem usar Invocação-Especial genérica e evolui no 2º turno próprio', () => {
  const game = fixture();
  equipCocoon(game);
  const normal = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(normal.ok, false, 'Larvae Moth não aceita Invocação Normal');
  const genericSpecial = applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(genericSpecial.ok, false, 'Larvae Moth não pode contornar seu procedimento específico');
  assert.equal(applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 0, position: 'attack' }).ok, false, 'turno de equipagem é cedo demais');
  advanceToTurn(game, 4);
  assert.equal(applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 0, position: 'attack' }).ok, false, 'primeiro turno próprio após equipar ainda é cedo');
  advanceToTurn(game, 6);
  const result = applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(result.ok, true, result.reason);
  const summoned = game.players[11].field.monsters[0];
  assert.equal(summoned.name, 'Larvae Moth');
  assert.equal(summoned.faceDown, false, 'Invocação-Especial em Defesa deve ficar face-up');
  assert.equal(summoned.position, 'defense');
  assert.equal(summoned.properlySummoned, true);
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === 'petit-faceup'), true, 'Petit Moth é oferecido como Tributo');
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === 'cocoon-hand'), true, 'Cocoon vai ao Cemitério quando seu monstro sai do campo');
  assert.equal(game.players[11].normalSummoned, false, 'a evolução não consome a Invocação Normal');
});

test('MRD: Great Moth exige o 4º turno próprio após Cocoon e recusa a evolução no 3º', () => {
  const game = fixture();
  equipCocoon(game);
  advanceToTurn(game, 8);
  assert.equal(applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 1, position: 'attack' }).ok, false, 'terceiro turno próprio ainda é cedo');
  advanceToTurn(game, 10);
  const result = applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 1, position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0]?.name, 'Great Moth');
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === 'petit-faceup'), true);
});

test('MRD: evolução falha se o Cocoon é removido ou pertence a outro duelista', () => {
  const game = fixture();
  equipCocoon(game);
  const cocoonSlot = game.players[11].field.spells.findIndex(item => item?.equippedToInstanceId === 'petit-faceup');
  game.players[11].field.spells[cocoonSlot] = null;
  advanceToTurn(game, 6);
  assert.equal(applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 0, position: 'attack' }).ok, false);
});
