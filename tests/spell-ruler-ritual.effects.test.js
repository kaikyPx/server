'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS, CURATED_RITUAL_MONSTER_IDS, CURATED_RITUAL_SPELL_IDS } = require('../src/game/card-pool');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');
const { validateRitualSpell } = require('../src/game/summon.rules');

function card(id, name, type = 'Normal Monster', options = {}) {
  return {
    id, name, type, atk: options.atk ?? 1000, def: options.def ?? 1000,
    level: options.level ?? 4, race: options.race ?? 'Warrior', attribute: options.attribute ?? 'LIGHT',
    description: options.description ?? '', ownerId: options.ownerId ?? 11,
    instanceId: options.instanceId || `ritual-test-${id}-${options.ownerId ?? 11}`,
    faceDown: Boolean(options.faceDown), position: options.position || 'attack', ...options
  };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => card(970000 + i, `Deck Alice ${i}`, 'Normal Monster', { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => card(971000 + i, `Deck Bruno ${i}`, 'Normal Monster', { ownerId: 22 }));
  const game = createGame({ duelId: 49130, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
function relinquished(instanceId = 'relinquished-11') {
  return card(64631466, 'Relinquished', 'Ritual Effect Monster', {
    level: 1, atk: 0, def: 0, race: 'Spellcaster', attribute: 'DARK', ownerId: 11,
    instanceId, summonMethod: 'ritual', properlySummoned: true
  });
}
function chooseEffectTarget(game, playerId = 11) {
  assert.equal(game.pendingChoice?.type, 'effect_target', 'Relinquished deve abrir a escolha de alvo');
  const candidate = game.pendingChoice.candidates[0];
  assert.ok(candidate, 'um monstro rival elegível deve aparecer como opção');
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}
function activateRelinquished(game) {
  const started = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(started.ok, true, started.reason);
  return chooseEffectTarget(game);
}

const RITUAL_FAMILY = [
  { monsterId: 30243636, monsterName: 'Hungry Burger', monsterType: 'Ritual Monster', level: 6,
    spellId: 80811661, spellName: 'Hamburger Recipe', materialLevel: 6 },
  { monsterId: 64631466, monsterName: 'Relinquished', monsterType: 'Ritual Effect Monster', level: 1,
    spellId: 41426869, spellName: 'Black Illusion Ritual', materialLevel: 1 }
];

test('Spell Ruler Ritual: Hungry Burger e Relinquished e suas Magias específicas estão registrados e aprovados', () => {
  for (const item of RITUAL_FAMILY) {
    const ritualMonster = card(item.monsterId, item.monsterName, item.monsterType, { level: item.level, first_tcg_date: '2002-09-16' });
    const ritualSpell = card(item.spellId, item.spellName, 'Spell Card', { first_tcg_date: '2002-09-16' });
    assert.ok(SPELL_RULER_CARD_NAMES.includes(item.monsterName));
    assert.ok(SPELL_RULER_CARD_NAMES.includes(item.spellName));
    assert.equal(validateRitualSpell(ritualSpell, ritualMonster).ok, true, `${item.spellName} deve aceitar ${item.monsterName}`);
    assert.equal(isApprovedGameCard(ritualMonster), true, `${item.monsterName} deve estar liberado`);
    assert.equal(isApprovedGameCard(ritualSpell), true, `${item.spellName} deve estar liberada`);
  }
  const relinquishedCard = { id: 64631466, name: 'Relinquished', card_type: 'Ritual Effect Monster', first_tcg_date: '2002-09-16' };
  assert.equal(getEffectDefinition(relinquishedCard)?.key, 'relinquished');
  assert.equal(hasImplementedEffect(relinquishedCard), true);
  assert.equal(hasValidatedEffect(relinquishedCard), true);
  assert.ok(CURATED_CARD_IDS.includes(64631466));
  assert.deepEqual(CURATED_RITUAL_MONSTER_IDS, [49064413, 91782219, 4849037, 3627449, 99721536, 30243636]);
  assert.deepEqual(CURATED_RITUAL_SPELL_IDS, [94377247, 76806714, 43417563, 80811661, 43694075, 31066283, 41426869]);
});

test('Spell Ruler Ritual: Hamburger Recipe Invoca Hungry Burger com materiais de Nível 6 ou mais', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [
    card(30243636, 'Hungry Burger', 'Ritual Monster', { level: 6, atk: 2000, def: 1850 }),
    card(80811661, 'Hamburger Recipe', 'Spell Card', { atk: 0, def: 0, level: 0 }),
    card(970100, 'Material de Nível 6', 'Normal Monster', { level: 6 })
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(player.field.monsters.find(Boolean)?.id, 30243636);
  assert.equal(player.field.monsters.find(Boolean)?.summonMethod, 'ritual');
  assert.ok(player.graveyard.some(item => item.id === 80811661));
  assert.ok(player.graveyard.some(item => item.id === 970100));
});

test('Spell Ruler Ritual: Black Illusion Ritual Invoca Relinquished com pelo menos 1 Nível de Tributo', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [
    card(64631466, 'Relinquished', 'Ritual Effect Monster', { level: 1, atk: 0, def: 0 }),
    card(41426869, 'Black Illusion Ritual', 'Spell Card', { atk: 0, def: 0, level: 0 }),
    card(970101, 'Material de Nível 1', 'Normal Monster', { level: 1 })
  ];
  const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  const summoned = player.field.monsters.find(Boolean);
  assert.equal(summoned?.id, 64631466);
  assert.equal(summoned?.summonMethod, 'ritual');
  assert.ok(player.graveyard.some(item => item.id === 41426869));
  assert.ok(player.graveyard.some(item => item.id === 970101));
});

test('Relinquished: absorve um monstro rival como Equipamento e copia ATK/DEF originais', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.field.monsters[0] = relinquished();
  const target = card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', {
    atk: 3000, def: 2500, level: 8, ownerId: 22, instanceId: 'blue-eyes-target', race: 'Dragon', attribute: 'LIGHT'
  });
  rival.field.monsters[0] = target;

  const result = activateRelinquished(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(rival.field.monsters[0], null, 'o monstro absorvido deixa a Zona de Monstros rival');
  const equip = player.field.spells.find(item => item?.relinquishedEquip === true);
  assert.ok(equip, 'a carta absorvida deve ficar na Zona S/T do controlador de Relinquished');
  assert.equal(equip.id, 89631139);
  assert.equal(equip.ownerId, 22, 'a propriedade original da carta deve ser preservada');
  assert.equal(equip.isEquipSpell, true);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 3000);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].def, 2500);
  const repeated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(repeated.ok, false, 'uma segunda ativação não deve passar neste turno e sem segundo slot de equipamento');
});

test('Relinquished: não ativa sem Zona S/T livre e não consome a ativação ilegal', () => {
  const game = fixture();
  const player = game.players[11];
  player.field.monsters[0] = relinquished();
  game.players[22].field.monsters[0] = card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', { atk: 3000, def: 2500, ownerId: 22 });
  player.field.spells = Array.from({ length: 5 }, (_, index) => card(980100 + index, `Spell ${index}`, 'Spell Card'));
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(result.ok, false);
  assert.equal(player.field.monsters[0].effectUsedTurn, undefined);
  assert.equal(game.pendingChoice, null);
});

test('Relinquished: o monstro absorvido pode ser destruído por Mystical Space Typhoon e os atributos retornam a 0/0', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.field.monsters[0] = relinquished('relinquished-mst');
  rival.field.monsters[0] = card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', {
    atk: 3000, def: 2500, ownerId: 22, instanceId: 'blue-eyes-mst'
  });
  assert.equal(activateRelinquished(game).ok, true);
  const equipSlot = player.field.spells.findIndex(item => item?.relinquishedEquip === true);
  assert.ok(equipSlot >= 0);
  game.activePlayerId = 22;
  rival.hand = [card(5318639, 'Mystical Space Typhoon', 'Spell Card', { atk: 0, def: 0, level: 0, ownerId: 22 })];
  const mst = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'spell', slot: equipSlot, instanceId: player.field.spells[equipSlot].instanceId } });
  assert.equal(mst.ok, true, mst.reason);
  assert.equal(player.field.spells[equipSlot], null);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 0);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].def, 0);
  const returnedToOwner = rival.graveyard.find(item => item.id === 89631139);
  assert.ok(returnedToOwner, 'a carta-monstro equipada deve ir ao Cemitério de seu dono quando o Equipamento é destruído');
  assert.equal(returnedToOwner.isEquipSpell, undefined, 'a carta deixa de ser tratada como Magia de Equipamento no Cemitério');
  assert.equal(returnedToOwner.relinquishedEquip, undefined);
});

test('Relinquished: se seria destruído em batalha, o monstro equipado é destruído em seu lugar e só o rival sofre dano', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.field.monsters[0] = relinquished('relinquished-battle');
  rival.field.monsters[0] = card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', {
    atk: 3000, def: 2500, ownerId: 22, instanceId: 'blue-eyes-battle'
  });
  assert.equal(activateRelinquished(game).ok, true);
  rival.field.monsters[0] = card(999001, 'Monstro de 3500 ATK', 'Normal Monster', {
    atk: 3500, def: 3000, ownerId: 22, instanceId: 'attacker-battle'
  });
  game.turn = 3;
  game.phase = 'BATTLE';
  game.activePlayerId = 22;
  const lpBeforePlayer = player.lifePoints;
  const lpBeforeRival = rival.lifePoints;
  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attack.ok, true, attack.reason);
  assert.ok(player.field.monsters[0], 'Relinquished sobrevive à batalha');
  assert.equal(player.field.spells.every(item => item === null), true, 'o equipamento foi destruído em substituição');
  assert.equal(player.lifePoints, lpBeforePlayer, 'com Equipamento, o controlador não recebe dano de batalha');
  assert.equal(rival.lifePoints, lpBeforeRival - 500, 'apenas o adversário recebe dano de batalha redirecionado');
  assert.ok(rival.graveyard.some(item => item.id === 89631139), 'o monstro equipado vai ao Cemitério de seu dono');
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 0);
});

test('Relinquished: Waboku impede o dano e a substituição de destruição em batalha', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.field.monsters[0] = relinquished('relinquished-waboku');
  rival.field.monsters[0] = card(89631139, 'Blue-Eyes White Dragon', 'Normal Monster', {
    atk: 3000, def: 2500, ownerId: 22, instanceId: 'blue-eyes-waboku'
  });
  assert.equal(activateRelinquished(game).ok, true);
  rival.field.monsters[0] = card(999002, 'Monstro de 3500 ATK', 'Normal Monster', {
    atk: 3500, def: 3000, ownerId: 22, instanceId: 'attacker-waboku'
  });
  game.turn = 3;
  game.phase = 'BATTLE';
  game.activePlayerId = 22;
  player.wabokuUntilTurn = game.turn;
  const lpBeforePlayer = player.lifePoints;
  const lpBeforeRival = rival.lifePoints;
  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attack.ok, true, attack.reason);
  assert.ok(player.field.monsters[0]);
  assert.ok(player.field.spells.some(item => item?.relinquishedEquip), 'o equipamento não deve ser consumido por uma destruição impedida por Waboku');
  assert.equal(player.lifePoints, lpBeforePlayer);
  assert.equal(rival.lifePoints, lpBeforeRival);
});
