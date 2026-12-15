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
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `equip-family-monster-${id}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `equip-family-spell-${id}-${ownerId}`, imageUrl: null };
}
function trap(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Trap Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `equip-family-trap-${id}-${ownerId}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(980000 + i, `Deck A ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(981000 + i, `Deck B ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 33160, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
function choice(game, playerId, candidate) {
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}

const FAMILY = [
  { id: 43641473, name: 'Tailor of the Fickle', key: 'tailor_of_the_fickle', card_type: 'Spell Card', first_tcg_date: '2002-09-16' },
  { id: 17653779, name: "Fairy's Hand Mirror", key: 'fairys_hand_mirror', card_type: 'Trap Card', first_tcg_date: '2002-09-16' },
  { id: 95051344, name: 'Eternal Rest', key: 'eternal_rest', card_type: 'Spell Card', first_tcg_date: '2002-09-16' }
];

for (const candidate of FAMILY) {
  test(`Spell Ruler equipment: ${candidate.name} está registrada, implementada, validada e liberada`, () => {
    const card = candidate.card_type === 'Trap Card' ? trap(candidate.id, candidate.name) : spell(candidate.id, candidate.name);
    assert.equal(getEffectDefinition(card)?.key, candidate.key);
    assert.equal(hasImplementedEffect(candidate), true);
    assert.equal(hasValidatedEffect(candidate), true);
    assert.equal(isApprovedGameCard(candidate), true);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name));
  });
}

test('Spell Ruler equipment: Tailor of the Fickle passa pela escolha do Equipamento e do novo alvo compatível', () => {
  const game = fixture();
  const oldTarget = monster(982001, 'Monstro equipado', { ownerId: 11, instanceId: 'tailor-old-target' });
  const newTarget = monster(982002, 'Novo monstro-alvo', { ownerId: 22, instanceId: 'tailor-new-target' });
  game.players[11].field.monsters[0] = oldTarget;
  game.players[22].field.monsters[0] = newTarget;
  const axe = spell(982003, 'Axe of Despair', 'Equip', 11);
  axe.faceDown = false; axe.activated = true; axe.equippedToInstanceId = oldTarget.instanceId;
  game.players[11].field.spells[0] = axe;
  const tailor = spell(FAMILY[0].id, FAMILY[0].name, 'Quick-Play', 11);
  game.players[11].hand = [tailor];

  const started = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(started.ok, true, started.reason);
  assert.equal(game.pendingChoice?.type, 'effect_target');
  const equipCandidate = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === axe.instanceId);
  assert.ok(equipCandidate, 'a primeira janela oferece o Equipamento ativo');
  const firstChoice = choice(game, 11, equipCandidate);
  assert.equal(firstChoice.ok, true, firstChoice.reason);
  assert.equal(game.pendingChoice?.type, 'tailor_equip_target');
  assert.deepEqual(game.pendingChoice.candidates.map(candidate => candidate.card.instanceId), [newTarget.instanceId]);

  const secondChoice = choice(game, 11, game.pendingChoice.candidates[0]);
  assert.equal(secondChoice.ok, true, secondChoice.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(axe.equippedToInstanceId, newTarget.instanceId, 'o Equipamento permanece na zona e muda seu vínculo');
  assert.equal(game.players[11].field.spells[0]?.instanceId, axe.instanceId);
  assert.equal(game.players[11].field.monsters[0]?.instanceId, oldTarget.instanceId);
});

test('Spell Ruler equipment: Tailor of the Fickle move Snatch Steal, devolve o monstro anterior e assume o novo alvo', () => {
  const game = fixture();
  const original = monster(982010, 'Monstro originalmente roubado', { ownerId: 22, instanceId: 'tailor-snatch-old' });
  const next = monster(982011, 'Novo monstro rival', { ownerId: 22, instanceId: 'tailor-snatch-new' });
  game.players[22].field.monsters[0] = original;
  game.players[22].field.monsters[1] = next;
  const snatch = spell(45986603, 'Snatch Steal', 'Equip', 11);
  game.players[11].hand = [snatch];
  const stolen = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, original.instanceId) });
  assert.equal(stolen.ok, true, stolen.reason);
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === original.instanceId));
  const snatchSlot = game.players[11].field.spells.findIndex(card => card?.instanceId === snatch.instanceId);
  const tailor = spell(FAMILY[0].id, FAMILY[0].name, 'Quick-Play', 11);
  game.players[11].hand = [tailor];

  const started = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(started.ok, true, started.reason);
  const equipCandidate = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === snatch.instanceId);
  assert.ok(equipCandidate, 'Snatch Steal deve ser reconhecido como Equipamento ativo');
  assert.equal(choice(game, 11, equipCandidate).ok, true);
  assert.deepEqual(game.pendingChoice?.candidates.map(candidate => candidate.card.instanceId), [next.instanceId]);
  const transferred = choice(game, 11, game.pendingChoice.candidates[0]);
  assert.equal(transferred.ok, true, transferred.reason);
  assert.equal(game.players[22].field.monsters[0]?.instanceId, original.instanceId, 'o monstro anterior retorna ao dono');
  const newStolen = game.players[11].field.monsters.find(card => card?.instanceId === next.instanceId);
  assert.ok(newStolen, 'o novo alvo passa ao controle do jogador que controla Snatch Steal');
  const activeSnatch = game.players[11].field.spells[snatchSlot];
  assert.equal(activeSnatch?.equippedToInstanceId, next.instanceId);
  assert.equal(activeSnatch?.snatchStealOriginalControllerId, 22);
  assert.equal(activeSnatch?.instanceId, snatch.instanceId);
});

test("Spell Ruler equipment: Fairy's Hand Mirror redireciona uma Magia adversária de um monstro para outro alvo legal", () => {
  const game = fixture();
  game.activePlayerId = 22;
  const original = monster(982020, 'Monstro originalmente escolhido', { ownerId: 22, instanceId: 'fairy-original' });
  const alternate = monster(982021, 'Monstro alternativo', { ownerId: 22, instanceId: 'fairy-alternate' });
  game.players[22].field.monsters[0] = original;
  game.players[22].field.monsters[1] = alternate;
  const mirror = trap(FAMILY[1].id, FAMILY[1].name, 'Normal', 11);
  mirror.faceDown = true; mirror.setTurn = 1;
  game.players[11].field.spells[4] = mirror;
  const rush = spell(982022, 'Rush Recklessly', 'Quick-Play', 22);
  game.players[22].hand = [rush];

  const originalActivation = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, original.instanceId) });
  assert.equal(originalActivation.ok, true, originalActivation.reason);
  assert.ok(game.chain, 'Fairy Hand Mirror deve abrir janela de resposta');
  assert.equal(game.chain.priorityPlayerId, 11);
  const publicChain = viewFor(game, 11).chain;
  assert.equal(publicChain.links[0].target.instanceId, original.instanceId, 'o alvo público da Magia está disponível para a verificação da resposta');

  const response = applyAction(game, 11, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 4,
    target: target(22, 1, alternate.instanceId) });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.chain, null, 'a corrente resolve quando o oponente não possui outra resposta');
  const viewer = viewFor(game, 22);
  assert.equal(viewer.players['22'].field.monsters[0].atk, original.atk, 'o alvo original não recebe o bônus');
  assert.equal(viewer.players['22'].field.monsters[1].atk, alternate.atk + 700, 'a Magia original resolve no novo alvo');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === mirror.instanceId));
});

test("Spell Ruler equipment: Fairy's Hand Mirror não responde quando não existe segundo monstro válido ou quando a Magia escolhe uma Magia/Armadilha", () => {
  const noAlternate = fixture();
  noAlternate.activePlayerId = 22;
  const onlyMonster = monster(982030, 'Único monstro', { ownerId: 22, instanceId: 'fairy-only-target' });
  noAlternate.players[22].field.monsters[0] = onlyMonster;
  const mirrorA = trap(FAMILY[1].id, FAMILY[1].name, 'Normal', 11);
  mirrorA.faceDown = true; mirrorA.setTurn = 1;
  noAlternate.players[11].field.spells[4] = mirrorA;
  const rush = spell(982031, 'Rush Recklessly', 'Quick-Play', 22);
  noAlternate.players[22].hand = [rush];
  const rushed = applyAction(noAlternate, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, onlyMonster.instanceId) });
  assert.equal(rushed.ok, true, rushed.reason);
  assert.equal(noAlternate.chain, null, 'não abre resposta sem outro alvo correto');
  assert.equal(noAlternate.players[11].field.spells[4]?.faceDown, true);

  const nonMonsterTarget = fixture();
  nonMonsterTarget.activePlayerId = 22;
  const fieldSpell = spell(982032, 'Yami', 'Field', 22);
  fieldSpell.faceDown = false; fieldSpell.activated = true;
  nonMonsterTarget.players[22].field.spells[0] = fieldSpell;
  const mirrorB = trap(FAMILY[1].id, FAMILY[1].name, 'Normal', 11);
  mirrorB.faceDown = true; mirrorB.setTurn = 1;
  nonMonsterTarget.players[11].field.spells[4] = mirrorB;
  const deSpell = spell(19159413, 'De-Spell', 'Normal', 22);
  nonMonsterTarget.players[22].hand = [deSpell];
  const destroyed = applyAction(nonMonsterTarget, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(22, 0, fieldSpell.instanceId, 'spell') });
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.equal(nonMonsterTarget.chain, null, 'Fairy’s Hand Mirror não responde à Magia que escolhe uma Magia');
  assert.equal(nonMonsterTarget.players[11].field.spells[4]?.faceDown, true);
  assert.ok(nonMonsterTarget.players[22].graveyard.some(card => card.instanceId === fieldSpell.instanceId));
});

test('Spell Ruler equipment: Eternal Rest destrói todos os monstros equipados nos dois campos e preserva os não equipados', () => {
  const game = fixture();
  const equippedOwn = monster(982040, 'Monstro próprio equipado', { ownerId: 11, instanceId: 'eternal-own-equipped' });
  const equippedRival = monster(982041, 'Monstro rival equipado', { ownerId: 22, instanceId: 'eternal-rival-equipped' });
  const relinquishedMonster = monster(64631466, 'Relinquished', { ownerId: 22, instanceId: 'eternal-relinquished-monster' });
  const safeMonster = monster(982043, 'Monstro sem Equipamento', { ownerId: 22, instanceId: 'eternal-safe-monster' });
  game.players[11].field.monsters[0] = equippedOwn;
  game.players[22].field.monsters[0] = equippedRival;
  game.players[22].field.monsters[1] = relinquishedMonster;
  game.players[22].field.monsters[2] = safeMonster;

  const axe = spell(982044, 'Axe of Despair', 'Equip', 11);
  axe.faceDown = false; axe.activated = true; axe.equippedToInstanceId = equippedOwn.instanceId;
  game.players[11].field.spells[0] = axe;
  const pendant = spell(982045, 'Black Pendant', 'Equip', 22);
  pendant.faceDown = false; pendant.activated = true; pendant.equippedToInstanceId = equippedRival.instanceId;
  game.players[22].field.spells[0] = pendant;
  const absorbed = { ...monster(982046, 'Carta absorvida por Relinquished', { ownerId: 22, instanceId: 'eternal-relinquished-card' }),
    type: 'Effect Monster', faceDown: false, activated: true, relinquishedEquip: true,
    isEquipSpell: true, equippedToInstanceId: relinquishedMonster.instanceId };
  game.players[22].field.spells[1] = absorbed;
  const circle = trap(982047, 'Spellbinding Circle', 'Continuous', 11);
  circle.faceDown = false; circle.activated = true; circle.linkedMonsterInstanceId = safeMonster.instanceId;
  game.players[11].field.spells[1] = circle;

  const eternal = spell(FAMILY[2].id, FAMILY[2].name, 'Normal', 11);
  game.players[11].hand = [eternal];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.chain, null);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.equal(game.players[22].field.monsters[1], null, 'Relinquished é destruído por estar equipado com a carta-monstro tratada como Equipamento');
  assert.equal(game.players[22].field.monsters[2]?.instanceId, safeMonster.instanceId, 'monstro sem Equipamento não é destruído');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === equippedOwn.instanceId));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === equippedRival.instanceId));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === relinquishedMonster.instanceId));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === absorbed.instanceId), 'a carta-monstro equipada acompanha Relinquished ao Cemitério');
  assert.ok(game.players[11].field.spells.some(card => card?.instanceId === circle.instanceId), 'Armadilha Contínua não é Equipamento e permanece no campo');
});
