'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1400, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `control-monster-${id}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `control-spell-${id}-${ownerId}`, imageUrl: null };
}
function trap(id, name, race = 'Continuous', ownerId = 11) {
  return { id, name, type: 'Trap Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `control-trap-${id}-${ownerId}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(970000 + i, `Deck A ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(971000 + i, `Deck B ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 33140, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    game.players[id].normalSummoned = false;
    game.players[id].hand = [];
    game.players[id].field.monsters = [null, null, null, null, null];
    game.players[id].field.spells = [null, null, null, null, null];
    game.players[id].field.fieldSpell = null;
    game.players[id].graveyard = [];
  }
  return game;
}
function target(ownerId, slot, instanceId, zone = 'monster') {
  return { ownerId, zone, slot, instanceId };
}
function activate(game, playerId, card, targetRef = null) {
  const player = game.players[playerId];
  player.hand = [card];
  return applyAction(game, playerId, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    ...(targetRef ? { target: targetRef } : {}) });
}

const FAMILY = [
  { id: 45986603, name: 'Snatch Steal', key: 'snatch_steal', card_type: 'Spell Card', first_tcg_date: '2002-09-16' },
  { id: 18807108, name: 'Spellbinding Circle', key: 'spellbinding_circle', card_type: 'Trap Card', first_tcg_date: '2002-09-16' },
  { id: 80168720, name: 'Darkness Approaches', key: 'darkness_approaches', card_type: 'Spell Card', first_tcg_date: '2002-09-16' }
];

test('Spell Ruler control: Snatch Steal assume o controle de um monstro face-up e o devolve quando a Magia deixa o campo', () => {
  const candidate = FAMILY[0];
  const game = fixture();
  const targetId = 'snatch-target';
  game.players[22].field.monsters[2] = monster(972001, 'Monstro do Bruno', { ownerId: 22, instanceId: targetId, atk: 1800 });
  const card = spell(candidate.id, candidate.name, 'Equip', 11);
  assert.equal(getEffectDefinition(card)?.key, candidate.key);
  assert.equal(hasImplementedEffect(candidate), true);
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name));

  const result = activate(game, 11, card, target(22, 2, targetId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.monsters[2], null, 'a zona original é liberada');
  const stolen = game.players[11].field.monsters.find(item => item?.instanceId === targetId);
  assert.ok(stolen, 'o monstro passa ao campo do ativador');
  assert.equal(stolen.snatchStealOriginalControllerId, 22);
  const equipped = game.players[11].field.spells.find(item => item?.instanceId === card.instanceId);
  assert.equal(equipped?.equippedToInstanceId, targetId);

  // O efeito contínuo só concede LP durante a Fase de Preparação do oponente.
  const before = game.players[22].lifePoints;
  game.phase = 'END';
  assert.equal(applyAction(game, 11, { type: 'END_TURN' }).ok, true);
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.players[22].lifePoints, before + 1000);
  assert.equal(game.players[11].lifePoints, 8000);

  // O oponente destrói Snatch Steal na sua Fase Principal; o monstro retorna ao seu campo.
  game.phase = 'MAIN1';
  const mst = spell(5318639, 'Mystical Space Typhoon', 'Quick-Play', 22);
  game.players[22].hand = [mst];
  const equipSlot = game.players[11].field.spells.findIndex(item => item?.instanceId === card.instanceId);
  const destroy = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(11, equipSlot, card.instanceId, 'spell') });
  assert.equal(destroy.ok, true, destroy.reason);
  assert.equal(game.players[11].field.monsters.some(item => item?.instanceId === targetId), false);
  assert.equal(game.players[22].field.monsters[2]?.instanceId, targetId, 'retorna à zona original se estiver livre');
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === card.instanceId), 'Snatch Steal vai ao Cemitério do dono');
});

test('Spell Ruler control: Snatch Steal destrói o monstro equipado se o controlador anterior não tiver zona livre ao devolver', () => {
  const game = fixture();
  const targetId = 'snatch-full-board-target';
  game.players[22].field.monsters[0] = monster(972010, 'Monstro tomado', { ownerId: 22, instanceId: targetId });
  const card = spell(45986603, 'Snatch Steal', 'Equip', 11);
  assert.equal(activate(game, 11, card, target(22, 0, targetId)).ok, true);
  for (let slot = 0; slot < 5; slot++) {
    game.players[22].field.monsters[slot] = monster(972020 + slot, `Bloqueio ${slot}`, { ownerId: 22 });
  }
  const mst = spell(5318639, 'Mystical Space Typhoon', 'Quick-Play', 22);
  game.players[22].hand = [mst];
  game.phase = 'MAIN1'; game.activePlayerId = 22;
  const equipSlot = game.players[11].field.spells.findIndex(item => item?.instanceId === card.instanceId);
  const result = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(11, equipSlot, card.instanceId, 'spell') });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters.some(item => item?.instanceId === targetId), false);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === targetId), 'sem zona livre, o monstro é destruído');
});

test('Spell Ruler control: Snatch Steal limpa seus marcadores se o monstro sair do controle do equipamento antes dele sair do campo', () => {
  const game = fixture();
  const targetId = 'snatch-control-changed';
  game.players[22].field.monsters[0] = monster(972005, 'Monstro com controle alterado', { ownerId: 22, instanceId: targetId });
  const card = spell(45986603, 'Snatch Steal', 'Equip', 11);
  assert.equal(activate(game, 11, card, target(22, 0, targetId)).ok, true);
  const currentSlot = game.players[11].field.monsters.findIndex(item => item?.instanceId === targetId);
  const moved = game.players[11].field.monsters[currentSlot];
  game.players[11].field.monsters[currentSlot] = null;
  game.players[22].field.monsters[0] = moved;
  game.phase = 'MAIN1'; game.activePlayerId = 22;
  const mst = spell(5318639, 'Mystical Space Typhoon', 'Quick-Play', 22);
  game.players[22].hand = [mst];
  const equipSlot = game.players[11].field.spells.findIndex(item => item?.instanceId === card.instanceId);
  const result = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(11, equipSlot, card.instanceId, 'spell') });
  assert.equal(result.ok, true, result.reason);
  const remains = game.players[22].field.monsters[0];
  assert.equal(remains?.instanceId, targetId);
  assert.equal(remains?.snatchStealOriginalControllerId, undefined);
  assert.equal(remains?.snatchStealEquipInstanceId, undefined);
});

test('Spell Ruler control: Spellbinding Circle bloqueia ataques e mudanças de posição e é destruída com o monstro preso', () => {
  const candidate = FAMILY[1];
  const game = fixture();
  const targetId = 'circle-target';
  game.players[22].field.monsters[1] = monster(972101, 'Monstro preso', { ownerId: 22, instanceId: targetId });
  const circle = trap(candidate.id, candidate.name, 'Continuous', 11);
  circle.faceDown = true; circle.setTurn = 1;
  game.players[11].field.spells[3] = circle;
  assert.equal(getEffectDefinition(circle)?.key, candidate.key);
  assert.equal(hasImplementedEffect(candidate), true);
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name));

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 3,
    target: target(22, 1, targetId) });
  assert.equal(activated.ok, true, activated.reason);
  const activeCircle = game.players[11].field.spells[3];
  assert.equal(activeCircle.faceDown, false);
  assert.equal(activeCircle.linkedMonsterInstanceId, targetId);

  game.phase = 'BATTLE'; game.activePlayerId = 22;
  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 1, targetSlot: null });
  assert.equal(attack.ok, false);
  assert.match(attack.reason, /Spellbinding Circle/);
  game.phase = 'MAIN1';
  const position = applyAction(game, 22, { type: 'SET_POSITION', slot: 1, position: 'defense' });
  assert.equal(position.ok, false);
  assert.match(position.reason, /Spellbinding Circle/);

  // Destruir o monstro preso também envia Spellbinding Circle ao Cemitério.
  game.activePlayerId = 11;
  const raigeki = spell(12580477, 'Raigeki', 'Normal', 11);
  game.players[11].hand = [raigeki];
  const wipe = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(wipe.ok, true, wipe.reason);
  assert.equal(game.players[11].field.spells[3], null);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === circle.instanceId));
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === targetId));
});

test('Spell Ruler control: Darkness Approaches descarta duas cartas escolhidas e coloca monstro face-up em Defesa face-down', () => {
  const candidate = FAMILY[2];
  const game = fixture();
  const targetId = 'darkness-target';
  game.players[22].field.monsters[0] = monster(972201, 'Monstro que será virado', { ownerId: 22, instanceId: targetId });
  const darkness = spell(candidate.id, candidate.name, 'Normal', 11);
  const discardA = monster(972202, 'Carta descartada A', { ownerId: 11 });
  const discardB = spell(972203, 'Carta descartada B', 'Normal', 11);
  game.players[11].hand = [darkness, discardA, discardB];
  assert.equal(getEffectDefinition(darkness)?.key, candidate.key);
  assert.equal(hasImplementedEffect(candidate), true);
  assert.equal(hasValidatedEffect(candidate), true);
  assert.equal(isApprovedGameCard(candidate), true);
  assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name));

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, targetId) });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.filterKey, 'darkness_approaches_discard');
  assert.equal(game.pendingChoice.minSelect, 2);
  assert.equal(game.pendingChoice.maxSelect, 2);
  assert.equal(game.players[11].hand.length, 3, 'custos ainda não são pagos antes da escolha');
  const choiceIds = game.pendingChoice.candidates.map(item => item.choiceId);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[11].hand.length, 0);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === discardA.instanceId));
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === discardB.instanceId));
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === darkness.instanceId));
  assert.equal(game.players[22].field.monsters[0].faceDown, true);
  assert.equal(game.players[22].field.monsters[0].position, 'defense');
  const shown = viewFor(game, 11).players['22'].field.monsters[0];
  assert.equal(shown.hidden, true, 'o monstro fica oculto para o adversário após ser colocado face-down');
});

test('Spell Ruler control: Darkness Approaches não é ativada sem duas cartas adicionais para descartar', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = monster(972211, 'Alvo elegível', { ownerId: 22 });
  const darkness = spell(80168720, 'Darkness Approaches', 'Normal', 11);
  game.players[11].hand = [darkness, spell(972212, 'Única carta extra')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, game.players[22].field.monsters[0].instanceId) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /descartar 2/);
  assert.equal(game.players[11].hand.length, 2);
  assert.equal(game.players[11].graveyard.length, 0);
  assert.equal(game.chain, null);
});

test('Spell Ruler control: Darkness Approaches não pode alterar monstro preso por Spellbinding Circle', () => {
  const game = fixture();
  const targetCard = monster(972221, 'Monstro protegido', { ownerId: 22, instanceId: 'locked-by-circle' });
  game.players[22].field.monsters[0] = targetCard;
  game.players[11].field.spells[0] = { ...trap(18807108, 'Spellbinding Circle'), faceDown: false,
    activated: true, linkedMonsterInstanceId: targetCard.instanceId };
  const darkness = spell(80168720, 'Darkness Approaches', 'Normal', 11);
  game.players[11].hand = [darkness, spell(972222, 'Custo A'), spell(972223, 'Custo B')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, targetCard.instanceId) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Spellbinding Circle/);
  assert.equal(game.players[11].hand.length, 3);
  assert.equal(game.pendingChoice, null);
});
