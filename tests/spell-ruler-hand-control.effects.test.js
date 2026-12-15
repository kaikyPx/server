'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `hand-control-monster-${id}-${opts.ownerId ?? 11}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0, description: '', ownerId,
    instanceId: `hand-control-spell-${id}-${ownerId}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(980000 + i, `Deck Alice ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(981000 + i, `Deck Bruno ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 33150, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
    player.graveyard = [];
  }
  return game;
}
function activate(game, playerId, card, targetRef = null) {
  const player = game.players[playerId];
  player.hand = [card];
  return applyAction(game, playerId, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    ...(targetRef ? { target: targetRef } : {}) });
}
function handRef(playerId, index, card) {
  return { ownerId: Number(playerId), zone: 'hand', index, ...(card?.instanceId ? { instanceId: card.instanceId } : {}) };
}
function activeChainEnergy(ownerId, suffix = 'active') {
  return { ...spell(79323590, 'Chain Energy', 'Continuous', ownerId), instanceId: `chain-energy-${ownerId}-${suffix}`,
    faceDown: false, activated: true, continuous: true };
}

const FAMILY = [
  { id: 17375316, name: 'Confiscation', key: 'confiscation', card_type: 'Spell Card', first_tcg_date: '2002-09-16' },
  { id: 44763025, name: 'Delinquent Duo', key: 'delinquent_duo', card_type: 'Spell Card', first_tcg_date: '2002-09-16' },
  { id: 42829885, name: 'The Forceful Sentry', key: 'the_forceful_sentry', card_type: 'Spell Card', first_tcg_date: '2002-09-16' },
  { id: 79323590, name: 'Chain Energy', key: 'chain_energy', card_type: 'Spell Card', first_tcg_date: '2002-09-16' }
];

test('Spell Ruler hand control: as quatro cartas têm registros de efeito, aprovação e presença no pack', () => {
  for (const candidate of FAMILY) {
    const card = { ...candidate, type: candidate.card_type, ownerId: 11 };
    assert.equal(getEffectDefinition(card)?.key, candidate.key, `${candidate.name}: registro`);
    assert.equal(hasImplementedEffect(candidate), true, `${candidate.name}: handler implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${candidate.name}: teste validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${candidate.name}: liberada no pool`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name), `${candidate.name}: pertence ao pack`);
  }
});

test('Spell Ruler hand control: Confiscation inspeciona a mão do oponente em privado e descarta o alvo escolhido', () => {
  const game = fixture();
  const selected = monster(982001, 'Monstro secreto', { ownerId: 22, instanceId: 'confiscation-picked' });
  const other = spell(982002, 'Magia que permanece', 'Normal', 22);
  game.players[22].hand = [selected, other];
  const card = spell(17375316, 'Confiscation');
  const started = activate(game, 11, card);
  assert.equal(started.ok, true, started.reason);
  assert.equal(game.pendingChoice?.type, 'effect_target');
  assert.equal(game.pendingChoice?.playerId, 11);
  const ownView = viewFor(game, 11);
  const rivalView = viewFor(game, 22);
  assert.deepEqual(ownView.pendingChoice.candidates.map(item => item.card.name).sort(), ['Magia que permanece', 'Monstro secreto']);
  assert.equal(rivalView.pendingChoice.waiting, true);
  assert.equal(JSON.stringify(rivalView.pendingChoice).includes('Monstro secreto'), false, 'a identidade da mão rival nunca vaza');
  const choice = game.pendingChoice.candidates.find(item => item.card.instanceId === selected.instanceId) || game.pendingChoice.candidates[0];
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: choice.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingChoice, null);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === selected.instanceId));
  assert.deepEqual(game.players[22].hand.map(item => item.instanceId), [other.instanceId]);
  assert.equal(game.players[11].lifePoints, 7000);
});

test('Spell Ruler hand control: The Forceful Sentry devolve a carta escolhida da mão ao Deck e embaralha', () => {
  const game = fixture();
  const returned = monster(983001, 'Carta devolvida', { ownerId: 22, instanceId: 'forceful-sentry-picked' });
  const retained = spell(983002, 'Carta mantida', 'Normal', 22);
  game.players[22].hand = [returned, retained];
  const card = spell(42829885, 'The Forceful Sentry');
  const started = activate(game, 11, card);
  assert.equal(started.ok, true, started.reason);
  assert.equal(game.pendingChoice?.playerId, 11);
  assert.equal(viewFor(game, 22).pendingChoice.waiting, true);
  const choice = game.pendingChoice.candidates.find(item => item.card.instanceId === returned.instanceId);
  assert.ok(choice);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: choice.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.ok(game.players[22].deck.some(item => item.instanceId === returned.instanceId));
  assert.equal(game.players[22].graveyard.some(item => item.instanceId === returned.instanceId), false);
  assert.deepEqual(game.players[22].hand.map(item => item.instanceId), [retained.instanceId]);
  assert.equal(game.players[11].lifePoints, 8000);
});

test('Spell Ruler hand control: Delinquent Duo descarta 1 aleatória e depois 1 escolhida pelo oponente', () => {
  const game = fixture();
  const randomCard = monster(984001, 'Descarte aleatório', { ownerId: 22, instanceId: 'duo-random' });
  const choiceA = spell(984002, 'Primeira opção', 'Normal', 22);
  const choiceB = monster(984003, 'Segunda opção', { ownerId: 22, instanceId: 'duo-choice-b' });
  game.players[22].hand = [randomCard, choiceA, choiceB];
  const card = spell(44763025, 'Delinquent Duo');
  const originalRandom = Math.random;
  Math.random = () => 0;
  let started;
  try { started = activate(game, 11, card); } finally { Math.random = originalRandom; }
  assert.equal(started.ok, true, started.reason);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === randomCard.instanceId), 'primeiro descarte aleatório');
  assert.equal(game.pendingChoice?.type, 'effect_multi_choice');
  assert.equal(game.pendingChoice?.filterKey, 'delinquent_duo_discard');
  assert.equal(game.pendingChoice?.playerId, 22);
  const chooserView = viewFor(game, 22);
  const activatorView = viewFor(game, 11);
  assert.deepEqual(chooserView.pendingChoice.candidates.map(item => item.card.name).sort(), ['Primeira opção', 'Segunda opção']);
  assert.equal(activatorView.pendingChoice.waiting, true);
  assert.equal(JSON.stringify(activatorView.pendingChoice).includes('Primeira opção'), false, 'o ativador não vê as identidades restantes');
  const selected = game.pendingChoice.candidates.find(item => item.card.instanceId === choiceB.instanceId);
  const resolved = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [selected.choiceId] });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingChoice, null);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === choiceB.instanceId));
  assert.deepEqual(game.players[22].hand.map(item => item.instanceId), [choiceA.instanceId]);
  assert.equal(game.players[11].lifePoints, 7000);
});

test('Spell Ruler hand control: Delinquent Duo não abre segunda escolha se o oponente só tinha uma carta', () => {
  const game = fixture();
  const onlyCard = monster(984011, 'Única carta', { ownerId: 22, instanceId: 'duo-only-card' });
  game.players[22].hand = [onlyCard];
  const originalRandom = Math.random;
  Math.random = () => 0;
  let result;
  try { result = activate(game, 11, spell(44763025, 'Delinquent Duo')); } finally { Math.random = originalRandom; }
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice, null);
  assert.ok(game.players[22].graveyard.some(item => item.instanceId === onlyCard.instanceId));
});

test('Spell Ruler hand control: Chain Energy cobra cada cópia ativa por Invocação Normal e ativação de Magia da mão', () => {
  const game = fixture();
  game.players[22].field.spells[0] = activeChainEnergy(22, 'opponent');
  game.players[11].hand = [spell(83764718, 'Monster Reborn')];
  const revived = monster(985001, 'Monstro no Cemitério', { ownerId: 11, instanceId: 'chain-reborn-target' });
  game.players[11].graveyard = [revived];
  // Só a ativação de Monster Reborn a partir da mão é tributada; o monstro vem do Cemitério.
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.type, 'effect_target');
  const targetChoice = game.pendingChoice.candidates.find(item => item.card.instanceId === revived.instanceId);
  assert.ok(targetChoice);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: targetChoice.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  resolveSpecialSummonPositions(game, applyAction);
  assert.equal(game.players[11].lifePoints, 7500, 'a Invocação-Especial do Cemitério não é uma carta jogada da mão');
  assert.ok(game.players[11].field.monsters.some(item => item?.instanceId === revived.instanceId));

  // Uma nova cópia de Chain Energy é uma ativação de Magia taxada pela cópia já ativa.
  game.players[11].hand = [spell(79323590, 'Chain Energy', 'Continuous')];
  const secondEnergy = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(secondEnergy.ok, true, secondEnergy.reason);
  assert.equal(game.players[11].lifePoints, 7000);
  assert.equal(game.players[11].field.spells.filter(item => item && !item.faceDown && item.activated && getEffectDefinition(item)?.key === 'chain_energy').length, 1);

  game.players[11].hand = [monster(985010, 'Invocação Normal', { ownerId: 11, instanceId: 'chain-normal-summon' })];
  game.players[11].normalSummoned = false;
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(game.players[11].lifePoints, 6000);
  assert.ok(game.players[11].field.monsters.some(item => item?.instanceId === 'chain-normal-summon'));
});

test('Spell Ruler hand control: Chain Energy cobra por Baixar Magias da mão e recusa ações sem LP suficiente', () => {
  const game = fixture();
  game.players[11].field.spells[0] = activeChainEnergy(11, 'self');
  game.players[22].field.spells[0] = activeChainEnergy(22, 'rival');
  game.players[11].hand = [spell(985020, 'Magia colocada')];
  game.players[11].lifePoints = 1000;
  const blocked = applyAction(game, 11, { type: 'SET', handIndex: 0 });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /Chain Energy/);
  assert.equal(game.players[11].lifePoints, 1000);
  assert.equal(game.players[11].hand.length, 1);
  assert.equal(game.players[11].field.spells[1], null);

  game.players[11].lifePoints = 2500;
  const placed = applyAction(game, 11, { type: 'SET', handIndex: 0 });
  assert.equal(placed.ok, true, placed.reason);
  assert.equal(game.players[11].lifePoints, 1500, 'duas cópias cobram 1000 LP por uma carta Baixada');
  assert.equal(game.players[11].field.spells[1]?.faceDown, true);

  game.players[11].lifePoints = 1000;
  game.players[11].hand = [monster(985021, 'Normal Summon impossível', { ownerId: 11 })];
  game.players[11].normalSummoned = false;
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, false);
  assert.match(summon.reason, /Chain Energy/);
  assert.equal(game.players[11].lifePoints, 1000);
  assert.equal(game.players[11].hand.length, 1);
});

test('Spell Ruler hand control: Chain Energy não cobra Invocação por Virar, pois a carta não veio da mão', () => {
  const game = fixture();
  game.players[11].field.spells[0] = activeChainEnergy(11, 'flip');
  game.players[11].field.monsters[2] = monster(985030, 'Monstro colocado', {
    ownerId: 11, instanceId: 'chain-flip-summon', faceDown: true, position: 'defense', setTurn: 1,
    summonedThisTurn: false, hasAttacked: false, positionChangedThisTurn: false
  });
  const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 2 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 8000);
  assert.equal(game.players[11].field.monsters[2].faceDown, false);
  assert.equal(game.players[11].field.monsters[2].position, 'attack');
});

test('Spell Ruler hand control: Chain Energy cobra só a Magia de Fusão da mão, não o monstro vindo do Extra Deck', () => {
  const game = fixture();
  game.players[22].field.spells[0] = activeChainEnergy(22, 'fusion-tax');
  const fusion = monster(41462083, 'Thousand Dragon', { type: 'Fusion Monster', level: 7, atk: 2400,
    def: 2000, description: '"Time Wizard" + "Baby Dragon"', ownerId: 11 });
  game.players[11].extraDeck = [fusion];
  game.players[11].hand = [spell(24094653, 'Polymerization'), monster(985041, 'Time Wizard'), monster(985042, 'Baby Dragon')];
  const result = applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7500, 'apenas Polymerization foi ativada da mão; Thousand Dragon veio do Extra Deck');
  assert.equal(game.players[11].field.monsters.find(Boolean)?.id, 41462083);
});

test('Spell Ruler hand control: Chain Energy cobra a Magia de Ritual e o Monstro de Ritual, ambos jogados da mão', () => {
  const game = fixture();
  game.players[22].field.spells[0] = activeChainEnergy(22, 'ritual-tax');
  game.players[11].hand = [
    monster(30243636, 'Hungry Burger', { type: 'Ritual Monster', level: 6, atk: 2000, def: 1850, ownerId: 11 }),
    spell(80811661, 'Hamburger Recipe'),
    monster(985040, 'Material nível 6', { type: 'Normal Monster', level: 6, ownerId: 11 })
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7000, '1 cópia ativa cobra 500 pela Magia e 500 pela Invocação-Ritual');
  assert.equal(game.players[11].field.monsters.find(Boolean)?.id, 30243636);
});

test('Spell Ruler hand control: custo de Chain Energy é somado ao custo próprio de Confiscation antes de pagar', () => {
  const game = fixture();
  game.players[22].field.spells[0] = activeChainEnergy(22, 'combined-cost');
  const hidden = monster(985050, 'Carta que não será descartada', { ownerId: 22, instanceId: 'combined-cost-target' });
  game.players[22].hand = [hidden];
  const confiscation = spell(17375316, 'Confiscation');
  game.players[11].hand = [confiscation];
  game.players[11].lifePoints = 1500;
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: handRef(22, 0, hidden) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /Chain Energy/);
  assert.equal(game.players[11].lifePoints, 1500);
  assert.equal(game.players[11].hand[0].instanceId, confiscation.instanceId);
  assert.equal(game.players[22].hand[0].instanceId, hidden.instanceId);
  assert.equal(game.pendingChoice, null);
});
