"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { CURATED_PROCEDURE_MONSTER_IDS } = require('../src/game/card-pool');
const { METAL_RAIDERS_VALIDATED_EFFECT_NAMES } = require('../src/game/metal-raiders-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1000, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Winged Beast', attribute: opts.attribute || 'WIND',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `mrd-harpie-${id}`, faceDown: Boolean(opts.faceDown), ...opts };
}
function spell(id, name, opts = {}) {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: '', ownerId: 11,
    instanceId: opts.instanceId || `mrd-harpie-spell-${id}`, ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(80000 + i, `Deck MRD ${i}`, { type: 'Normal Monster' }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(81000 + i, `Deck rival ${i}`, { ownerId: 22, type: 'Normal Monster' }));
  const game = createGame({ duelId: 8722, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2; game.phase = 'MAIN1'; game.activePlayerId = 11;
  game.players[11].normalSummoned = false; game.players[22].normalSummoned = false;
  return game;
}

test('MRD: Harpie Lady Sisters é elegível pelo procedimento validado mesmo sem data no registro local', () => {
  const sisters = { id: 12206212, name: 'Harpie Lady Sisters', card_type: 'Effect Monster', atk: 1950, def: 2100 };
  assert.ok(CURATED_PROCEDURE_MONSTER_IDS.includes(12206212));
  assert.equal(isApprovedGameCard(sisters), true);
  assert.equal(hasValidatedEffect(sisters), false, 'a liberação é por procedimento, não por efeito próprio');
});

test('MRD: Harpie Lady Sisters não pode ser Invocada Normalmente, Baixada nem usar Invocação-Especial genérica', () => {
  const sisters = monster(12206212, 'Harpie Lady Sisters', { instanceId: 'sisters-in-hand', atk: 1950, def: 2100 });
  const normalGame = fixture(); normalGame.players[11].hand = [sisters];
  const normal = applyAction(normalGame, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(normal.ok, false);
  assert.match(normal.reason, /não pode ser Invocada Normalmente/i);

  const setGame = fixture(); setGame.players[11].hand = [sisters];
  const set = applyAction(setGame, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(set.ok, false, 'não pode ser colocada face-down');

  const specialGame = fixture(); specialGame.players[11].hand = [sisters];
  const special = applyAction(specialGame, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(special.ok, false, 'não pode contornar Elegant Egotist por comando genérico');
  assert.match(special.reason, /Elegant Egotist/i);
});

test('MRD: Sangan e Witch of the Black Forest constam no manifesto MRD de efeitos validados', () => {
  assert.ok(METAL_RAIDERS_VALIDATED_EFFECT_NAMES.includes('Sangan'));
  assert.ok(METAL_RAIDERS_VALIDATED_EFFECT_NAMES.includes('Witch of the Black Forest'));
  assert.ok(METAL_RAIDERS_VALIDATED_EFFECT_NAMES.includes('Bruxa da Floresta Negra'));
});
