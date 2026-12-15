'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1000, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Aqua', attribute: opts.attribute || 'WATER',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `srl-reactive-${id}-${opts.ownerId ?? 11}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, race = 'Normal', ownerId = 11) {
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `srl-reactive-spell-${id}-${ownerId}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(996000 + i, `Deck Alice ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(997000 + i, `Deck Bruno ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 35190, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
    player.banished = [];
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
function activeContinuousMonster(id, name, ownerId, instanceId = `reactive-active-${id}-${ownerId}`) {
  return { ...monster(id, name, { ownerId, instanceId }), faceDown: false, position: 'attack' };
}
function activeContinuousSpell(id, name, ownerId, instanceId = `reactive-cont-${id}-${ownerId}`) {
  return { ...spell(id, name, 'Continuous', ownerId), instanceId, faceDown: false, activated: true, continuous: true };
}
function candidateByInstance(game, instanceId) {
  return game.pendingChoice?.candidates?.find(candidate => candidate.card?.instanceId === instanceId);
}

const FAMILY = [
  { id: 95174353, name: 'Ameba', key: 'ameba', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' },
  { id: 95744531, name: 'Griggle', key: 'griggle', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' },
  { id: 11324436, name: 'Electric Snake', key: 'electric_snake', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' },
  { id: 32539892, name: 'Minar', key: 'minar', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' },
  { id: 36039163, name: 'Penguin Knight', key: 'penguin_knight', card_type: 'Effect Monster', first_tcg_date: '2002-09-16' }
];

test('Spell Ruler reactive effects: as cinco cartas estão registradas, implementadas, validadas e liberadas', () => {
  for (const candidate of FAMILY) {
    const card = { ...candidate, type: candidate.card_type, ownerId: 11 };
    assert.equal(getEffectDefinition(card)?.key, candidate.key, `${candidate.name}: registro por ID`);
    assert.equal(hasImplementedEffect(candidate), true, `${candidate.name}: handler implementado`);
    assert.equal(hasValidatedEffect(candidate), true, `${candidate.name}: teste validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${candidate.name}: liberada no catálogo`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name), `${candidate.name}: pertence ao Spell Ruler`);
  }
});

test('Spell Ruler reactive effects: Ameba causa 2000 de dano ao adversário quando Snatch Steal muda seu controle', () => {
  const game = fixture();
  const ameba = activeContinuousMonster(95174353, 'Ameba', 22, 'reactive-ameba-control');
  game.players[22].field.monsters[2] = ameba;
  const snatch = spell(45986603, 'Snatch Steal', 'Equip', 11);
  const result = activate(game, 11, snatch, target(22, 2, ameba.instanceId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 6000, 'o novo controlador recebe 2000 de dano');
  assert.equal(game.players[22].lifePoints, 8000);
  const moved = game.players[11].field.monsters.find(card => card?.instanceId === ameba.instanceId);
  assert.ok(moved);
  assert.equal(moved.spellRulerControlShiftEffectUsed, true);
  assert.equal(viewFor(game, 11).players[11].lifePoints, 6000);
});

test('Spell Ruler reactive effects: Ameba só usa seu efeito uma vez enquanto permanece face-up, inclusive no retorno de Snatch Steal', () => {
  const game = fixture();
  const ameba = activeContinuousMonster(95174353, 'Ameba', 22, 'reactive-ameba-once');
  game.players[22].field.monsters[0] = ameba;
  const snatch = spell(45986603, 'Snatch Steal', 'Equip', 11);
  assert.equal(activate(game, 11, snatch, target(22, 0, ameba.instanceId)).ok, true);
  assert.equal(game.players[11].lifePoints, 6000);

  game.phase = 'MAIN1'; game.activePlayerId = 22;
  const mst = spell(5318639, 'Mystical Space Typhoon', 'Quick-Play', 22);
  game.players[22].hand = [mst];
  const equipSlot = game.players[11].field.spells.findIndex(card => card?.instanceId === snatch.instanceId);
  const destroyed = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: target(11, equipSlot, snatch.instanceId, 'spell') });
  assert.equal(destroyed.ok, true, destroyed.reason);
  assert.equal(game.players[22].field.monsters[0]?.instanceId, ameba.instanceId, 'Ameba retorna ao controlador anterior');
  assert.equal(game.players[22].lifePoints, 8000, 'o retorno não repete o efeito no mesmo período face-up');
});


test('Spell Ruler reactive effects: Skill Drain nega Ameba quando a mudança de controle resolve', () => {
  const game = fixture();
  const ameba = activeContinuousMonster(95174353, 'Ameba', 22, 'reactive-ameba-skill-drain');
  game.players[22].field.monsters[0] = ameba;
  game.players[22].field.spells[0] = activeContinuousSpell(82732705, 'Skill Drain', 22, 'reactive-skill-drain');
  const result = activate(game, 11, spell(45986603, 'Snatch Steal', 'Equip', 11), target(22, 0, ameba.instanceId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 8000, 'Skill Drain impede o dano de Ameba');
  assert.equal(game.players[22].lifePoints, 8000);
  assert.equal(game.players[11].field.monsters.some(card => card?.instanceId === ameba.instanceId), true);
});

test('Spell Ruler reactive effects: Griggle recupera 3000 LP do controlador anterior quando é transferido ao rival', () => {
  const game = fixture();
  const griggle = activeContinuousMonster(95744531, 'Griggle', 22, 'reactive-griggle-control');
  game.players[22].field.monsters[1] = griggle;
  const result = activate(game, 11, spell(45986603, 'Snatch Steal', 'Equip', 11), target(22, 1, griggle.instanceId));
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, 11000, 'o controlador anterior ganha 3000 LP');
  assert.equal(game.players[11].lifePoints, 8000);
});

test('Spell Ruler reactive effects: virar Ameba para baixo e depois para cima restaura seu uso único', () => {
  const game = fixture();
  const ameba = activeContinuousMonster(95174353, 'Ameba', 22, 'reactive-ameba-reset');
  game.players[22].field.monsters[0] = ameba;
  assert.equal(activate(game, 11, spell(4031928, 'Change of Heart', 'Normal', 11), target(22, 0, ameba.instanceId)).ok, true);
  assert.equal(game.players[11].lifePoints, 6000);
  const currentSlot = game.players[11].field.monsters.findIndex(card => card?.instanceId === ameba.instanceId);
  const moved = game.players[11].field.monsters[currentSlot];
  moved.faceDown = true;
  moved.position = 'defense';
  moved.summonedThisTurn = false;
  moved.hasAttacked = false;
  moved.positionChangedThisTurn = false;
  moved.setTurn = Number(game.turn) - 1;
  game.phase = 'MAIN1'; game.activePlayerId = 11; game.turn += 1;
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: currentSlot });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(moved.spellRulerControlShiftEffectUsed, undefined, 'a virada para cima reinicia o limite');

  game.phase = 'MAIN1'; game.activePlayerId = 22;
  const reControl = activate(game, 22, spell(4031928, 'Change of Heart', 'Normal', 22), target(11, currentSlot, ameba.instanceId));
  assert.equal(reControl.ok, true, reControl.reason);
  assert.equal(game.players[22].lifePoints, 6000, 'o segundo controle transferido causa novamente 2000 de dano');
});

test('Spell Ruler reactive effects: Electric Snake compra 2 quando Confiscation a descarta da mão rival', () => {
  const game = fixture();
  const snake = monster(11324436, 'Electric Snake', { ownerId: 22, instanceId: 'reactive-electric-snake' });
  game.players[22].hand = [snake];
  const deckBefore = game.players[22].deck.length;
  const started = activate(game, 11, spell(17375316, 'Confiscation', 'Normal', 11));
  assert.equal(started.ok, true, started.reason);
  const selected = candidateByInstance(game, snake.instanceId);
  assert.ok(selected, 'a carta está disponível apenas para quem inspeciona a mão');
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: selected.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === snake.instanceId));
  assert.equal(game.players[22].hand.length, 2);
  assert.equal(game.players[22].deck.length, deckBefore - 2);
});


test('Spell Ruler reactive effects: Electric Snake faz perder se não houver duas cartas para a compra obrigatória', () => {
  const game = fixture();
  const snake = monster(11324436, 'Electric Snake', { ownerId: 22, instanceId: 'reactive-electric-snake-deckout' });
  const finalCard = monster(998401, 'Última carta do Deck', { ownerId: 22 });
  game.players[22].hand = [snake];
  game.players[22].deck = [finalCard];
  assert.equal(activate(game, 11, spell(17375316, 'Confiscation', 'Normal', 11)).ok, true);
  const selected = candidateByInstance(game, snake.instanceId);
  assert.ok(selected);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: selected.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.players[22].hand.length, 1, 'compra a única carta restante antes de falhar a segunda compra');
  assert.equal(game.players[22].deck.length, 0);
  assert.equal(game.status, 'finished');
  assert.equal(game.winnerId, 11);
  assert.match(game.finishReason, /não havia cartas suficientes.*Electric Snake/);
});

test('Spell Ruler reactive effects: Minar causa 1000 de dano quando é descartado por Delinquent Duo', () => {
  const game = fixture();
  const minar = monster(32539892, 'Minar', { ownerId: 22, instanceId: 'reactive-minar' });
  const otherA = spell(998001, 'Carta para segundo descarte', 'Normal', 22);
  const otherB = monster(998002, 'Outra carta', { ownerId: 22 });
  game.players[22].hand = [minar, otherA, otherB];
  const random = Math.random;
  Math.random = () => 0;
  let started;
  try { started = activate(game, 11, spell(44763025, 'Delinquent Duo', 'Normal', 11)); }
  finally { Math.random = random; }
  assert.equal(started.ok, true, started.reason);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === minar.instanceId), 'Minar foi o descarte aleatório');
  assert.equal(game.pendingChoice?.playerId, 22, 'o adversário escolhe o segundo descarte');
  const second = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === otherA.instanceId);
  assert.ok(second);
  const resolved = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [second.choiceId] });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.players[11].lifePoints, 6000, 'paga 1000 LP para ativar e recebe mais 1000 de dano de Minar');
});

test('Spell Ruler reactive effects: Penguin Knight recicla o Cemitério ao ser enviado do Deck por Gravekeeper\'s Servant', () => {
  const game = fixture();
  const attacker = monster(998101, 'Atacante de teste', { ownerId: 11, atk: 1200, instanceId: 'reactive-penguin-attacker' });
  const penguin = monster(36039163, 'Penguin Knight', { ownerId: 11, instanceId: 'reactive-penguin-knight' });
  const other = monster(998102, 'Carta que já estava no Cemitério', { ownerId: 11 });
  game.players[11].field.monsters[0] = attacker;
  game.players[11].deck = [other, penguin]; // deck.pop() envia Penguin Knight diretamente do topo.
  game.players[11].graveyard = [monster(998103, 'Carta antiga no Cemitério', { ownerId: 11 })];
  game.players[22].field.spells[0] = activeContinuousSpell(16762937, "Gravekeeper's Servant", 22);
  game.phase = 'BATTLE'; game.activePlayerId = 11;
  const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[11].graveyard.length, 0, 'todo o Cemitério retorna ao Deck');
  assert.ok(game.players[11].deck.some(card => card.instanceId === penguin.instanceId));
  assert.ok(game.players[11].deck.some(card => card.name === 'Carta antiga no Cemitério'));
});

test('Spell Ruler reactive effects: Banisher of the Light impede os gatilhos que exigem chegar ao Cemitério', () => {
  const game = fixture();
  const snake = monster(11324436, 'Electric Snake', { ownerId: 22, instanceId: 'reactive-electric-banished' });
  game.players[22].hand = [snake];
  game.players[22].field.monsters[0] = activeContinuousMonster(61528025, 'Banisher of the Light', 22, 'reactive-banisher');
  const deckBefore = game.players[22].deck.length;
  assert.equal(activate(game, 11, spell(17375316, 'Confiscation', 'Normal', 11)).ok, true);
  const selected = candidateByInstance(game, snake.instanceId);
  assert.ok(selected);
  const resolved = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: selected.choiceId });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.ok(game.players[22].banished.some(card => card.instanceId === snake.instanceId));
  assert.equal(game.players[22].graveyard.some(card => card.instanceId === snake.instanceId), false);
  assert.equal(game.players[22].hand.length, 0, 'Electric Snake não compra porque não chegou ao Cemitério');
  assert.equal(game.players[22].deck.length, deckBefore);
});
