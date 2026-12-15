'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

const FAMILY = [
  { id: 21340051, name: 'Boar Soldier', key: 'boar_soldier' },
  { id: 59784896, name: 'Dark Zebra', key: 'dark_zebra' },
  { id: 96890582, name: 'Flash Assailant', key: 'flash_assailant' },
  { id: 23289281, name: 'Karate Man', key: 'karate_man' }
];

function card(id, name, type = 'Effect Monster', options = {}) {
  return {
    id, name, type, atk: options.atk ?? 1000, def: options.def ?? 1000,
    level: options.level ?? 4, race: options.race ?? 'Warrior', attribute: options.attribute ?? 'EARTH',
    ownerId: options.ownerId ?? 11, instanceId: options.instanceId || `srl-combat-${id}-${options.ownerId ?? 11}`,
    faceDown: Boolean(options.faceDown), position: options.position || 'attack', ...options
  };
}

function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => card(980000 + i, `Deck Alice ${i}`, 'Normal Monster', { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => card(981000 + i, `Deck Bruno ${i}`, 'Normal Monster', { ownerId: 22 }));
  const game = createGame({ duelId: 34190, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    const player = game.players[id];
    player.normalSummoned = false;
    player.hand = [];
    player.graveyard = [];
    player.banished = [];
    player.field.monsters = [null, null, null, null, null];
    player.field.spells = [null, null, null, null, null];
    player.field.fieldSpell = null;
  }
  return game;
}

function activeMonster(game, playerId, item, slot = 0, extras = {}) {
  const summoned = card(item.id, item.name, 'Effect Monster', { ...extras, ownerId: playerId,
    instanceId: extras.instanceId || `srl-combat-active-${item.id}-${playerId}-${slot}`, faceDown: false });
  game.players[playerId].field.monsters[slot] = summoned;
  return summoned;
}

function fieldSpell(id = 82732705) {
  return card(id, 'Skill Drain', 'Continuous Trap', { atk: 0, def: 0, ownerId: 22, faceDown: false, activated: true });
}

function endTurn(game, playerId = 11) {
  game.phase = 'MAIN2';
  game.activePlayerId = playerId;
  return applyAction(game, playerId, { type: 'END_TURN' });
}

test('Spell Ruler combat modifiers: as quatro cartas estão registradas, implementadas, validadas e liberadas', () => {
  for (const entry of FAMILY) {
    const candidate = card(entry.id, entry.name, 'Effect Monster', { first_tcg_date: '2002-09-16' });
    assert.equal(getEffectDefinition(candidate)?.key, entry.key, `${entry.name}: registro pelo ID oficial`);
    assert.equal(hasImplementedEffect(candidate), true, `${entry.name}: implementação no motor`);
    assert.equal(hasValidatedEffect(candidate), true, `${entry.name}: evidência comportamental`);
    assert.equal(isApprovedGameCard(candidate), true, `${entry.name}: catálogo liberado`);
    assert.ok(CURATED_CARD_IDS.includes(entry.id), `${entry.name}: ID curado`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(entry.name), `${entry.name}: pertencente ao Spell Ruler`);
  }
});

test('Spell Ruler combat modifiers: Boar Soldier só é legal por Invocação por Virar; Normal face-up é destruído e Especial é recusada', () => {
  const game = fixture();
  const boar = card(21340051, 'Boar Soldier', 'Effect Monster', { atk: 2000, def: 500, ownerId: 11 });
  game.players[11].hand = [boar];
  const normalSummon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(normalSummon.ok, true, normalSummon.reason);
  assert.equal(normalSummon.destroyedOnSummon, true);
  assert.ok(game.players[11].graveyard.some(item => item.id === 21340051), 'Normal Summon face-up destrói Boar Soldier');
  assert.equal(game.players[11].field.monsters.some(Boolean), false);

  const specialGame = fixture();
  specialGame.players[11].hand = [card(21340051, 'Boar Soldier', 'Effect Monster', { atk: 2000, def: 500 })];
  const special = applyAction(specialGame, 11, { type: 'SPECIAL_SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(special.ok, false);
  assert.match(special.reason, /só pode ser Invocado por Invocação por Virar/);
  assert.equal(specialGame.players[11].hand[0].id, 21340051);

  const setGame = fixture();
  setGame.players[11].hand = [card(21340051, 'Boar Soldier', 'Effect Monster', { atk: 2000, def: 500 })];
  const set = applyAction(setGame, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(set.ok, true, set.reason);
  assert.equal(setGame.players[11].field.monsters[0].faceDown, true, 'baixar em Defesa não conta como Invocação Normal');
  setGame.turn += 1;
  setGame.activePlayerId = 11;
  setGame.phase = 'MAIN1';
  setGame.players[11].field.monsters[0].summonedThisTurn = false;
  setGame.players[11].field.monsters[0].setTurn = setGame.turn - 1;
  const flip = applyAction(setGame, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flip.ok, true, flip.reason);
  assert.equal(setGame.players[11].field.monsters[0].faceDown, false);
  assert.equal(setGame.players[11].field.monsters[0].position, 'attack');
});

test('Spell Ruler combat modifiers: Boar Soldier perde 1000 ATK somente enquanto o oponente controla monstro; Skill Drain nega o contínuo', () => {
  const game = fixture();
  activeMonster(game, 11, FAMILY[0], 0, { atk: 2000, def: 500 });
  activeMonster(game, 22, { id: 980101, name: 'Monstro rival' }, 0);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1000);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].def, 500, 'a penalidade afeta somente ATK');
  game.players[22].field.monsters[0] = null;
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 2000, 'sem monstros rivais, recupera o ATK original');
  game.players[22].field.monsters[0] = card(980101, 'Monstro rival', 'Normal Monster', { ownerId: 22 });
  game.players[22].field.spells[0] = fieldSpell();
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 2000, 'Skill Drain nega a penalidade contínua');
});

test('Spell Ruler combat modifiers: Dark Zebra muda para Defesa na Preparação apenas se for a única carta controlada', () => {
  const game = fixture();
  const zebra = activeMonster(game, 22, FAMILY[1], 2, { atk: 1800, def: 400, position: 'attack' });
  const ended = endTurn(game, 11);
  assert.equal(ended.ok, true, ended.reason);
  assert.equal(game.activePlayerId, 22);
  assert.equal(zebra.position, 'defense');
  assert.equal(zebra.faceDown, false);
  assert.equal(zebra.positionChangedThisTurn, true);
  const blockedChange = applyAction(game, 22, { type: 'SET_POSITION', slot: 2, position: 'attack' });
  assert.equal(blockedChange.ok, false, 'não pode mudar a posição no mesmo turno');

  const crowded = fixture();
  const crowdedZebra = activeMonster(crowded, 22, FAMILY[1], 0, { position: 'attack' });
  crowded.players[22].field.spells[4] = card(980202, 'Magia colocada', 'Spell Card', { ownerId: 22, faceDown: true });
  const passed = endTurn(crowded, 11);
  assert.equal(passed.ok, true, passed.reason);
  assert.equal(crowdedZebra.position, 'attack', 'uma Magia controlada impede a condição de ser a única carta');
  assert.equal(crowdedZebra.positionChangedThisTurn, false);
});

test('Spell Ruler combat modifiers: Dark Zebra respeita Skill Drain durante a Preparação', () => {
  const game = fixture();
  const zebra = activeMonster(game, 22, FAMILY[1], 0, { position: 'attack' });
  game.players[11].field.spells[0] = fieldSpell();
  assert.equal(endTurn(game, 11).ok, true);
  assert.equal(zebra.position, 'attack');
  assert.equal(zebra.positionChangedThisTurn, false);
});

test('Spell Ruler combat modifiers: Flash Assailant perde 400 ATK/DEF por carta na mão de seu controlador', () => {
  const game = fixture();
  const flash = activeMonster(game, 11, FAMILY[2], 0, { atk: 2000, def: 2000 });
  game.players[11].hand = [card(980301, 'Carta A'), card(980302, 'Carta B')];
  let shown = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(shown.atk, 1200);
  assert.equal(shown.def, 1200);
  game.players[11].hand.push(card(980303, 'Carta C'));
  shown = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(shown.atk, 800);
  assert.equal(shown.def, 800);
  game.players[11].field.spells[0] = fieldSpell();
  shown = viewFor(game, 11).players['11'].field.monsters[0];
  assert.equal(shown.atk, 2000, 'Skill Drain nega a redução contínua');
  assert.equal(shown.def, 2000);
  assert.equal(game.players[11].field.monsters[0].instanceId, flash.instanceId, 'a carta permanece estável no campo');
});

test('Spell Ruler combat modifiers: Karate Man dobra o ATK original uma vez por turno e é destruído na Fase Final', () => {
  const game = fixture();
  const karate = activeMonster(game, 11, FAMILY[3], 1, { atk: 1000, def: 1000, temporaryAtkBonus: 250 });
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 1 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[1].atk, 2250,
    'o ATK original dobra e mantém bônus externos de +250');
  assert.equal(karate.karateManDestroyAtTurn, game.turn);
  const repeated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 1 });
  assert.equal(repeated.ok, false, 'não pode ativar duas vezes no mesmo turno');
  const end = endTurn(game, 11);
  assert.equal(end.ok, true, end.reason);
  assert.equal(game.players[11].field.monsters[1], null);
  assert.ok(game.players[11].graveyard.some(item => item.instanceId === karate.instanceId), 'Karate Man vai ao Cemitério na Fase Final');
});
