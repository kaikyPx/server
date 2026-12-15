'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect, hasValidatedSummonMechanic } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `srl-remaining-${id}-${opts.ownerId ?? 11}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `srl-remaining-spell-${id}-${ownerId}`, imageUrl: null };
}
function trap(id, name, ownerId = 22) {
  return { id, name, type: 'Trap Card', race: 'Normal', atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `srl-remaining-trap-${id}-${ownerId}`, faceDown: true, setTurn: 1 };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(998000 + i, `Deck Alice ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(999000 + i, `Deck Bruno ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 36100, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
    game.players[id].banished = [];
  }
  return game;
}
function target(ownerId, slot, instanceId, zone = 'monster') {
  return { ownerId: Number(ownerId), zone, slot, instanceId };
}
function activate(game, playerId, card, targetRef = null) {
  game.players[playerId].hand = [card];
  return applyAction(game, playerId, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    ...(targetRef ? { target: targetRef } : {}) });
}
function resolveMulti(game, playerId, candidates = game.pendingChoice?.candidates || []) {
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: candidates.map(item => item.choiceId) });
}
function setFaceUpMonster(game, playerId, slot, card) {
  game.players[playerId].field.monsters[slot] = { ...card, ownerId: playerId, faceDown: false, position: card.position || 'attack' };
}

const FAMILY = [
  { name: 'Jigen Bakudan', key: 'jigen_bakudan', card_type: 'Effect Monster' },
  { name: 'Curse of Fiend', key: 'curse_of_fiend', card_type: 'Spell Card' },
  { name: 'Painful Choice', key: 'painful_choice', card_type: 'Spell Card' },
  { name: 'Final Destiny', key: 'final_destiny', card_type: 'Spell Card' },
  { name: 'Ceremonial Bell', key: 'ceremonial_bell', card_type: 'Effect Monster' },
  { id: 19406822, name: 'Kotodama', key: 'kotodama', card_type: 'Effect Monster' },
  { name: 'Eatgaboon', key: 'eatgaboon', card_type: 'Trap Card' },
  { name: 'House of Adhesive Tape', key: 'house_of_adhesive_tape', card_type: 'Trap Card' },
  { name: 'Snake Fang', key: 'snake_fang', card_type: 'Trap Card' },
  { name: 'The Reliable Guardian', key: 'the_reliable_guardian', card_type: 'Spell Card' },
  { name: 'Magical Labyrinth', key: 'magical_labyrinth', card_type: 'Spell Card' }
];

test('Spell Ruler remaining: as onze cartas estão registradas, implementadas, validadas e pertencem ao pack', () => {
  for (const candidate of FAMILY) {
    const card = { id: candidate.id || 999999, name: candidate.name, type: candidate.card_type, card_type: candidate.card_type, ownerId: 11 };
    assert.equal(getEffectDefinition(card)?.key, candidate.key, `${candidate.name}: registro por nome`);
    assert.equal(hasImplementedEffect(card), true, `${candidate.name}: implementação`);
    assert.equal(hasValidatedEffect(card), true, `${candidate.name}: validação`);
    assert.equal(isApprovedGameCard(card), true, `${candidate.name}: aprovação`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name), `${candidate.name}: nome no pack`);
  }
});

test('Spell Ruler remaining: Jigen Bakudan tributa a si mesmo na Preparação e destrói os outros monstros próprios', () => {
  const game = fixture();
  game.phase = 'STANDBY'; game.standbyWindowOpen = true;
  const jigen = monster(999901, 'Jigen Bakudan', { type: 'Flip Effect Monster', atk: 200, def: 1000, ownerId: 11, instanceId: 'jigen-bakudan-test', jigenBakudanArmed: true });
  const allyA = monster(999902, 'Aliado A', { atk: 1600, ownerId: 11, instanceId: 'jigen-ally-a' });
  const allyB = monster(999903, 'Aliado B', { atk: 1000, ownerId: 11, instanceId: 'jigen-ally-b' });
  const rival = monster(999904, 'Monstro rival', { atk: 1900, ownerId: 22, instanceId: 'jigen-rival' });
  setFaceUpMonster(game, 11, 0, jigen); setFaceUpMonster(game, 11, 1, allyA); setFaceUpMonster(game, 11, 2, allyB); setFaceUpMonster(game, 22, 0, rival);
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'jigen-bakudan-test'));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'jigen-ally-a'));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'jigen-ally-b'));
  assert.equal(game.players[22].field.monsters[0]?.instanceId, 'jigen-rival', 'não destrói monstros do oponente');
  assert.equal(game.players[22].lifePoints, 6700, 'causa metade de 2600 ATK original');
});

test('Spell Ruler remaining: Curse of Fiend troca as posições de todos os monstros face-up na Preparação', () => {
  const game = fixture();
  game.phase = 'STANDBY'; game.standbyWindowOpen = true;
  const own = monster(999911, 'Aliado em Ataque', { ownerId: 11, instanceId: 'curse-own', position: 'attack' });
  const rival = monster(999912, 'Rival em Defesa', { ownerId: 22, instanceId: 'curse-rival', position: 'defense' });
  setFaceUpMonster(game, 11, 0, own); setFaceUpMonster(game, 22, 0, rival);
  game.players[11].hand = [spell(999913, 'Curse of Fiend')];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0].position, 'defense');
  assert.equal(game.players[22].field.monsters[0].position, 'attack');
  assert.equal(game.players[11].field.monsters[0].positionChangedThisTurn, true);
  assert.equal(game.players[22].field.monsters[0].positionChangedThisTurn, true);
});

test('Spell Ruler remaining: Painful Choice deixa o adversário escolher uma das cinco cartas reveladas', () => {
  const game = fixture();
  const chosen = monster(999921, 'Escolhida pelo Bruno', { ownerId: 11, instanceId: 'painful-choice-winner' });
  const other = Array.from({ length: 4 }, (_, i) => monster(999922 + i, `Descartada ${i + 1}`, { ownerId: 11, instanceId: `painful-choice-${i}` }));
  game.players[11].deck = [chosen, ...other, ...game.players[11].deck.slice(5)];
  const result = activate(game, 11, spell(74191942, 'Painful Choice'));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.filterKey, 'painful_choice_select_five');
  assert.equal(game.pendingChoice.playerId, 11);
  const selected = resolveMulti(game, 11, game.pendingChoice.candidates.slice(0, 5));
  assert.equal(selected.ok, true, selected.reason);
  assert.equal(game.pendingChoice?.filterKey, 'painful_choice_choose_one');
  assert.equal(game.pendingChoice.playerId, 22, 'o oponente escolhe a carta que vai para a mão');
  const opponentChoice = game.pendingChoice.candidates.find(item => item.card.instanceId === chosen.instanceId);
  const resultChoice = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [opponentChoice.choiceId] });
  assert.equal(resultChoice.ok, true, resultChoice.reason);
  assert.ok(game.players[22].hand.some(card => card.instanceId === chosen.instanceId));
  for (const card of other) assert.ok(game.players[11].graveyard.some(item => item.instanceId === card.instanceId));
  assert.equal(game.players[11].deck.length, 30);
});

test('Spell Ruler remaining: Final Destiny exige cinco descartes como custo antes de destruir o campo', () => {
  const game = fixture();
  const cost = Array.from({ length: 5 }, (_, i) => monster(999931 + i, `Custo ${i + 1}`, { ownerId: 11, instanceId: `final-destiny-cost-${i}` }));
  const card = spell(18591904, 'Final Destiny');
  game.players[11].hand = [card, ...cost];
  setFaceUpMonster(game, 11, 0, monster(999940, 'Meu monstro', { ownerId: 11, instanceId: 'final-own-monster' }));
  setFaceUpMonster(game, 22, 0, monster(999941, 'Monstro rival', { ownerId: 22, instanceId: 'final-rival-monster' }));
  game.players[22].field.spells[0] = { ...spell(999942, 'Magia colocada', 'Normal', 22), ownerId: 22, faceDown: true, setTurn: 1 };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.filterKey, 'final_destiny_discard');
  assert.equal(game.pendingChoice.candidates.length, 5);
  const paid = resolveMulti(game, 11);
  assert.equal(paid.ok, true, paid.reason);
  assert.equal(game.pendingChoice, null);
  assert.ok(cost.every(card => game.players[11].graveyard.some(item => item.instanceId === card.instanceId)));
  assert.equal(game.players[11].field.monsters.every(card => card === null), true);
  assert.equal(game.players[22].field.monsters.every(card => card === null), true);
  assert.equal(game.players[22].field.spells[0], null);
});

test('Spell Ruler remaining: Ceremonial Bell revela as duas mãos enquanto permanecer face-up', () => {
  const game = fixture();
  setFaceUpMonster(game, 11, 0, monster(999951, 'Ceremonial Bell', { ownerId: 11, instanceId: 'ceremonial-bell-faceup' }));
  game.players[11].hand = [spell(999952, 'Segredo Alice')];
  game.players[22].hand = [spell(999953, 'Segredo Bruno')];
  assert.equal(viewFor(game, 11).players['22'].hand[0].name, 'Segredo Bruno');
  assert.equal(viewFor(game, 22).players['11'].hand[0].name, 'Segredo Alice');
  game.players[22].field.spells[0] = { id: 82732705, name: 'Skill Drain', type: 'Trap Card', race: 'Continuous', ownerId: 22, instanceId: 'bell-skill-drain', faceDown: false, activated: true };
  assert.deepEqual(viewFor(game, 11).players['22'].hand, [], 'Skill Drain nega o efeito de monstro contínuo');
});

test('Spell Ruler remaining: Kotodama destrói todos os monstros face-up com nomes repetidos', () => {
  const game = fixture();
  setFaceUpMonster(game, 11, 0, monster(19406822, 'Kotodama', { ownerId: 11, instanceId: 'kotodama-rule' }));
  setFaceUpMonster(game, 11, 1, monster(999961, 'Monstro repetido', { ownerId: 11, instanceId: 'kotodama-copy-a' }));
  setFaceUpMonster(game, 22, 1, monster(999962, 'Monstro repetido', { ownerId: 22, instanceId: 'kotodama-copy-b' }));
  game.players[11].hand = [monster(999963, 'Gatilho de estabilização', { ownerId: 11, instanceId: 'kotodama-trigger' })];
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(game.players[11].field.monsters[1], null);
  assert.equal(game.players[22].field.monsters[1], null);
  assert.ok(game.players[11].field.monsters[0], 'Kotodama permanece no campo');
});

function verifySummonTrap(name, key, id, thresholdStat) {
  const game = fixture();
  const weak = monster(999970, `Alvo ${name}`, { ownerId: 11, instanceId: `${key}-target`, atk: thresholdStat === 'atk' ? 500 : 1400, def: thresholdStat === 'def' ? 500 : 900 });
  game.players[11].hand = [weak];
  game.players[22].field.spells[0] = trap(id, name, 22);
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(game.chain?.priorityPlayerId, 22, 'abre janela apenas para resposta válida');
  const activated = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.chain, null, 'a corrente resolve sem resposta adicional');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === `${key}-target`));
}

test('Spell Ruler remaining: Eatgaboon destrói apenas Invocação Normal rival que atende ao limite de 500', () => {
  verifySummonTrap('Eatgaboon', 'eatgaboon', 42578427, 'atk');
});

test('Spell Ruler remaining: House of Adhesive Tape destrói apenas Invocação Normal rival que atende ao limite de 500', () => {
  verifySummonTrap('House of Adhesive Tape', 'house_of_adhesive_tape', 15083728, 'def');
});

test('Spell Ruler remaining: Snake Fang reduz DEF em 500 até o fim do turno', () => {
  const game = fixture();
  const targetMonster = monster(999981, 'Alvo Snake Fang', { ownerId: 22, instanceId: 'snake-fang-target', atk: 1500, def: 1200 });
  setFaceUpMonster(game, 22, 0, targetMonster);
  game.players[11].field.spells[0] = { ...trap(596051, 'Snake Fang', 11), ownerId: 11, setTurn: 1 };
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0,
    target: target(22, 0, targetMonster.instanceId) });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(viewFor(game, 22).players['22'].field.monsters[0].def, 700);
});

test('Spell Ruler remaining: The Reliable Guardian concede 700 DEF ao monstro escolhido', () => {
  const game = fixture();
  const targetMonster = monster(999991, 'Alvo Reliable Guardian', { ownerId: 11, instanceId: 'reliable-guardian-target', atk: 1600, def: 800 });
  setFaceUpMonster(game, 11, 0, targetMonster);
  const result = activate(game, 11, spell(16430187, 'The Reliable Guardian', 'Quick-Play'), target(11, 0, targetMonster.instanceId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(viewFor(game, 11).players['11'].field.monsters[0].def, 1500);
});


test('Spell Ruler procedure: Magical Labyrinth só equipa Labyrinth Wall e tributa para Invocar Wall Shadow do Deck', () => {
  const game = fixture();
  const wall = monster(63110001, 'Labyrinth Wall', { atk: 0, def: 3000, ownerId: 11 });
  const magicalLabyrinth = spell(64389297, 'Magical Labyrinth', 'Equip', 11);
  const wallShadow = monster(63162310, 'Wall Shadow', { atk: 1600, def: 3000, ownerId: 11 });
  setFaceUpMonster(game, 11, 0, wall);
  game.players[11].deck[0] = wallShadow;

  const approvedSpell = { id: 64389297, name: 'Magical Labyrinth', card_type: 'Spell Card' };
  const approvedMonster = { id: 63162310, name: 'Wall Shadow', card_type: 'Effect Monster' };
  assert.equal(hasImplementedEffect(approvedSpell), true);
  assert.equal(hasValidatedEffect(approvedSpell), true);
  assert.equal(isApprovedGameCard(approvedSpell), true);
  assert.equal(hasValidatedSummonMechanic(approvedMonster), true);
  assert.equal(isApprovedGameCard(approvedMonster), true);

  const equipResult = activate(game, 11, magicalLabyrinth, target(11, 0, wall.instanceId));
  assert.equal(equipResult.ok, true, equipResult.reason);
  const equipSlot = game.players[11].field.spells.findIndex(item => item?.id === 64389297);
  assert.ok(equipSlot >= 0, 'Magical Labyrinth deve permanecer equipada no campo');
  assert.equal(game.players[11].field.spells[equipSlot].equippedToInstanceId, wall.instanceId);
  assert.equal(game.players[11].field.monsters[0]?.name, 'Labyrinth Wall');

  const summonResult = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: equipSlot });
  assert.equal(summonResult.ok, true, summonResult.reason);
  const summoned = game.players[11].field.monsters.find(item => item?.id === 63162310);
  assert.ok(summoned, 'Wall Shadow deve ser Invocado do Deck');
  assert.equal(summoned.properlySummoned, true);
  assert.equal(summoned.summonMethod, 'special');
  assert.equal(game.players[11].deck.some(item => item?.id === 63162310), false);
  assert.ok(game.players[11].graveyard.some(item => item?.id === 63110001), 'Labyrinth Wall tributada deve ir ao Cemitério');
  assert.ok(game.players[11].graveyard.some(item => item?.id === 64389297), 'Magical Labyrinth vai ao Cemitério quando a carta equipada é tributada');
  assert.equal(game.players[11].normalSummoned, false, 'o procedimento não consome a Invocação Normal');
});

test('Spell Ruler procedure: Wall Shadow não pode ser Invocado Normalmente', () => {
  const game = fixture();
  game.players[11].hand = [monster(63162310, 'Wall Shadow', { atk: 1600, def: 3000, ownerId: 11 })];
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(result.ok, false);
  assert.match(result.reason, /não pode ser Invocada Normalmente/i);
});

function destroyEquipWithMst(game, equipName, equipId) {
  const equip = spell(equipId, equipName, 'Equip');
  const equippedMonster = monster(equipId + 1, `Alvo de ${equipName}`, { ownerId: 11, instanceId: `equip-target-${equipId}` });
  game.players[11].field.monsters[0] = equippedMonster;
  const equipped = activate(game, 11, equip, target(11, 0, equippedMonster.instanceId));
  assert.equal(equipped.ok, true, equipped.reason);
  const slot = game.players[11].field.spells.findIndex(card => card?.name === equipName);
  assert.ok(slot >= 0, `${equipName} deve estar equipada`);
  game.players[11].hand = [spell(equipId + 2, 'Mystical Space Typhoon')];
  const destroyed = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'spell', slot, instanceId: game.players[11].field.spells[slot].instanceId } });
  assert.equal(destroyed.ok, true, destroyed.reason);
  return equip;
}

test('Spell Ruler: Axe of Despair permite tributar um monstro para voltar ao topo do Deck', () => {
  const game = fixture();
  const tribute = monster(999981, 'Tributo escolhido', { ownerId: 11, instanceId: 'axe-tribute' });
  game.players[11].field.monsters[1] = tribute;
  const axe = destroyEquipWithMst(game, 'Axe of Despair', 981001);
  assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_equip_recycle_tribute');
  assert.equal(game.pendingChoice?.canDecline, true);
  const candidate = game.pendingChoice.candidates.find(item => item.ref?.instanceId === tribute.instanceId);
  assert.ok(candidate, 'a escolha deve listar o monstro que pode ser oferecido como Tributo');
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === tribute.instanceId), 'o monstro é oferecido como Tributo, não destruído');
  assert.equal(game.players[11].deck.at(-1).instanceId, axe.instanceId, 'Axe of Despair retorna ao topo do Deck do dono');
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === axe.instanceId), false);
});

test('Spell Ruler: Horn of Light paga 500 LP opcionalmente e retorna ao topo do Deck', () => {
  const game = fixture();
  game.players[11].lifePoints = 6500;
  const horn = destroyEquipWithMst(game, 'Horn of Light', 981003);
  const choice = game.pendingChoice;
  assert.equal(choice?.filterKey, 'spell_ruler_equip_recycle_pay_lp');
  assert.equal(choice?.canDecline, true);
  const result = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [choice.candidates[0].choiceId] });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 6000);
  assert.equal(game.players[11].deck.at(-1).instanceId, horn.instanceId);
  assert.equal(game.players[11].graveyard.some(card => card.instanceId === horn.instanceId), false);
});

test('Spell Ruler: Malevolent Nuzzler permite recusar o custo de 500 LP e permanecer no Cemitério', () => {
  const game = fixture();
  game.players[11].lifePoints = 7200;
  const nuzzler = destroyEquipWithMst(game, 'Malevolent Nuzzler', 981005);
  const choice = game.pendingChoice;
  assert.equal(choice?.filterKey, 'spell_ruler_equip_recycle_pay_lp');
  assert.equal(viewFor(game, 11).pendingChoice.canDecline, true);
  const result = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', decline: true });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7200, 'recusar não cobra LP');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === nuzzler.instanceId));
  assert.equal(game.players[11].deck.some(card => card.instanceId === nuzzler.instanceId), false);
});

test('Spell Ruler: Horn of Light não oferece o pagamento quando o controlador não tem LP suficientes', () => {
  const game = fixture();
  game.players[11].lifePoints = 500;
  const horn = destroyEquipWithMst(game, 'Horn of Light', 981003);
  assert.equal(game.pendingChoice, null);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === horn.instanceId));
  assert.equal(game.players[11].deck.some(card => card.instanceId === horn.instanceId), false);
});
