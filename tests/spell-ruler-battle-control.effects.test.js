'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `battle-control-monster-${id}-${opts.ownerId ?? 11}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
let spellInstanceSequence = 0;
function spell(id, name, race = 'Continuous', ownerId = 11) {
  spellInstanceSequence += 1;
  return { id, name, type: 'Spell Card', race, atk: 0, def: 0, level: 0,
    description: '', ownerId, instanceId: `battle-control-spell-${id}-${ownerId}-${spellInstanceSequence}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(990000 + i, `Deck Alice ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(991000 + i, `Deck Bruno ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 33170, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
function activeSpell(game, playerId, id, name, slot = 0) {
  const card = spell(id, name, 'Continuous', playerId);
  card.faceDown = false;
  card.activated = true;
  card.continuous = true;
  game.players[playerId].field.spells[slot] = card;
  return card;
}
function activeMonster(game, playerId, id, name, slot = 0, opts = {}) {
  const card = monster(id, name, { ...opts, ownerId: playerId, instanceId: opts.instanceId || `battle-control-active-${id}-${playerId}` });
  card.faceDown = false;
  card.position = 'attack';
  game.players[playerId].field.monsters[slot] = card;
  return card;
}
function attack(game, playerId = 11, attackerSlot = 0, targetSlot = null) {
  game.phase = 'BATTLE';
  game.activePlayerId = playerId;
  return applyAction(game, playerId, { type: 'ATTACK', attackerSlot, targetSlot });
}
function choice(game, playerId, candidate) {
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}

const FAMILY = [
  { id: 16762937, name: "Gravekeeper's Servant", key: 'gravekeepers_servant', card_type: 'Spell Card' },
  { id: 82003859, name: 'Toll', key: 'toll', card_type: 'Spell Card' },
  { id: 44656491, name: 'Messenger of Peace', key: 'messenger_of_peace', card_type: 'Spell Card' },
  { id: 61528025, name: 'Banisher of the Light', key: 'banisher_of_the_light', card_type: 'Effect Monster' }
];

test('Spell Ruler battle control: as quatro cartas estão no set, registradas, implementadas, validadas e liberadas', () => {
  for (const candidate of FAMILY) {
    const card = { ...candidate, type: candidate.card_type, ownerId: 11, first_tcg_date: '2002-09-16' };
    assert.equal(getEffectDefinition(card)?.key, candidate.key, `${candidate.name}: registro`);
    assert.equal(hasImplementedEffect(card), true, `${candidate.name}: handler implementado`);
    assert.equal(hasValidatedEffect(card), true, `${candidate.name}: comportamento testado`);
    assert.equal(isApprovedGameCard(card), true, `${candidate.name}: liberada no pool`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name), `${candidate.name}: pertence ao pack`);
  }
  const upstart = { id: 70368879, name: 'Upstart Goblin', type: 'Spell Card', ownerId: 11, first_tcg_date: '2002-09-16' };
  assert.equal(getEffectDefinition(upstart)?.key, 'upstart_goblin', 'Upstart Goblin segue reutilizando seu efeito existente');
  assert.equal(isApprovedGameCard(upstart), true);
});

test("Spell Ruler battle control: Gravekeeper's Servant envia a carta do topo do Deck antes do ataque", () => {
  const game = fixture();
  const attacker = activeMonster(game, 11, 992001, 'Monstro atacante');
  activeSpell(game, 22, 16762937, "Gravekeeper's Servant");
  const topCard = monster(992002, 'Carta do topo do Deck', { ownerId: 11 });
  game.players[11].deck = [topCard];

  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].deck.length, 0);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === topCard.instanceId));
  assert.equal(attacker.hasAttacked, true);
});

test("Spell Ruler battle control: cópias adicionais de Gravekeeper's Servant exigem um envio por cópia", () => {
  const game = fixture();
  activeMonster(game, 11, 992011, 'Atacante');
  activeSpell(game, 22, 16762937, "Gravekeeper's Servant", 0);
  activeSpell(game, 22, 16762937, "Gravekeeper's Servant", 1);
  const topA = monster(992012, 'Topo A', { ownerId: 11 });
  const topB = monster(992013, 'Topo B', { ownerId: 11 });
  game.players[11].deck = [topA, topB];
  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].deck.length, 0);
  assert.deepEqual(game.players[11].graveyard.map(card => card.name), ['Topo B', 'Topo A']);
});

test("Spell Ruler battle control: Gravekeeper's Servant bloqueia ataque se não há cartas no Deck", () => {
  const game = fixture();
  const attacker = activeMonster(game, 11, 992021, 'Atacante');
  activeSpell(game, 22, 16762937, "Gravekeeper's Servant");
  game.players[11].deck = [];
  const result = attack(game);
  assert.equal(result.ok, false);
  assert.match(result.reason, /não há cartas suficientes no Deck/);
  assert.equal(attacker.hasAttacked, undefined);
});

test("Spell Ruler battle control: Gravekeeper's Servant não permite atacar quando Banisher impede o envio ao Cemitério", () => {
  const game = fixture();
  const attacker = activeMonster(game, 11, 992031, 'Atacante');
  activeMonster(game, 11, 61528025, 'Banisher of the Light', 1);
  activeSpell(game, 22, 16762937, "Gravekeeper's Servant");
  const top = monster(992032, 'Não deve sair do Deck', { ownerId: 11 });
  game.players[11].deck = [top];
  const result = attack(game);
  assert.equal(result.ok, false);
  assert.match(result.reason, /Banisher of the Light/);
  assert.equal(game.players[11].deck.length, 1);
  assert.equal(game.players[11].graveyard.length, 0);
  assert.equal(attacker.hasAttacked, undefined);
});

test('Spell Ruler battle control: Toll acumula cada cópia ativa e cobra 500 LP por ataque', () => {
  const game = fixture();
  activeMonster(game, 11, 992041, 'Atacante');
  activeSpell(game, 11, 82003859, 'Toll', 0);
  activeSpell(game, 22, 82003859, 'Toll', 0);
  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7000);
});

test('Spell Ruler battle control: Toll não consome LP nem declara o ataque quando não há LP para pagar o custo', () => {
  const game = fixture();
  const attacker = activeMonster(game, 11, 992051, 'Atacante');
  activeSpell(game, 22, 82003859, 'Toll');
  game.players[11].lifePoints = 500;
  const result = attack(game);
  assert.equal(result.ok, false);
  assert.match(result.reason, /Toll/);
  assert.equal(game.players[11].lifePoints, 500);
  assert.equal(attacker.hasAttacked, undefined);
});

test('Spell Ruler battle control: Messenger of Peace impede ataque com ATK atual igual ou superior a 1500', () => {
  const game = fixture();
  activeMonster(game, 11, 992061, 'Atacante com 1500', 0, { atk: 1500 });
  activeSpell(game, 22, 44656491, 'Messenger of Peace');
  const result = attack(game);
  assert.equal(result.ok, false);
  assert.match(result.reason, /Messenger of Peace/);
});

test('Spell Ruler battle control: Messenger of Peace permite ataque de monstro com menos de 1500 ATK', () => {
  const game = fixture();
  const attacker = activeMonster(game, 11, 992071, 'Atacante com 1499', 0, { atk: 1499 });
  activeSpell(game, 22, 44656491, 'Messenger of Peace');
  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(attacker.hasAttacked, true);
});

test('Spell Ruler battle control: manutenção de Messenger of Peace oferece pagamento ou destruição na Fase de Preparação', () => {
  const game = fixture();
  const messenger = activeSpell(game, 22, 44656491, 'Messenger of Peace');
  game.activePlayerId = 11;
  game.turn = 2;
  game.phase = 'END';
  game.finalPhaseWindow = null;
  const ended = applyAction(game, 11, { type: 'END_TURN' });
  assert.equal(ended.ok, true, ended.reason);
  assert.equal(game.activePlayerId, 22);
  assert.equal(game.phase, 'STANDBY');
  assert.equal(game.pendingChoice?.type, 'messenger_of_peace_upkeep');
  assert.equal(viewFor(game, 22).pendingChoice.candidates.length, 2);
  assert.equal(viewFor(game, 11).pendingChoice.waiting, true);

  const pay = game.pendingChoice.candidates.find(candidate => candidate.option === 'pay');
  const paid = choice(game, 22, pay);
  assert.equal(paid.ok, true, paid.reason);
  assert.equal(game.players[22].lifePoints, 7900);
  assert.equal(game.players[22].field.spells[0]?.instanceId, messenger.instanceId);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.phase, 'MAIN1');
});

test('Spell Ruler battle control: o controlador pode destruir Messenger of Peace em vez de pagar a manutenção', () => {
  const game = fixture();
  const messenger = activeSpell(game, 22, 44656491, 'Messenger of Peace');
  game.activePlayerId = 11;
  game.phase = 'END';
  game.finalPhaseWindow = null;
  applyAction(game, 11, { type: 'END_TURN' });
  const destroy = game.pendingChoice.candidates.find(candidate => candidate.option === 'destroy');
  const result = choice(game, 22, destroy);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].field.spells[0], null);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === messenger.instanceId));
  assert.equal(game.pendingChoice, null);
  assert.equal(game.phase, 'MAIN1');
});

test('Spell Ruler battle control: Messenger of Peace é destruído automaticamente se o controlador não pode pagar 100 LP', () => {
  const game = fixture();
  const messenger = activeSpell(game, 22, 44656491, 'Messenger of Peace');
  game.players[22].lifePoints = 100;
  game.activePlayerId = 11;
  game.phase = 'END';
  game.finalPhaseWindow = null;
  const result = applyAction(game, 11, { type: 'END_TURN' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[22].field.spells[0], null);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === messenger.instanceId));
  assert.equal(game.phase, 'MAIN1');
});

test('Spell Ruler battle control: Banisher of the Light baneia monstros e Magias enviados ao Cemitério', () => {
  const game = fixture();
  activeMonster(game, 11, 61528025, 'Banisher of the Light', 0);
  const victim = activeMonster(game, 22, 992081, 'Sangan', 0, { id: 26202165 });
  const raigeki = spell(12580477, 'Raigeki', 'Normal', 11);
  game.players[11].hand = [raigeki];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[22].banished.some(card => card.instanceId === victim.instanceId));
  assert.equal(game.players[22].graveyard.some(card => card.instanceId === victim.instanceId), false);
  assert.equal(game.pendingChoice, null, 'Sangan não ativa porque não chegou ao Cemitério');
  assert.ok(game.players[11].banished.some(card => card.instanceId === raigeki.instanceId), 'a Magia também é banida ao sair da corrente');
});

test('Spell Ruler battle control: Banisher é removido junto com os monstros por Dark Hole e não aplica a substituição', () => {
  const game = fixture();
  const banisher = activeMonster(game, 11, 61528025, 'Banisher of the Light', 0);
  const rival = activeMonster(game, 22, 992091, 'Monstro rival');
  const ally = activeMonster(game, 11, 992092, 'Monstro aliado', 1);
  const darkHole = spell(53129443, 'Dark Hole', 'Normal', 11);
  game.players[11].hand = [darkHole];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === banisher.instanceId), 'Banisher vai ao Cemitério quando destruído simultaneamente');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === rival.instanceId));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === ally.instanceId));
  assert.equal(game.players[22].banished.some(card => card.instanceId === rival.instanceId), false);
});

test('Spell Ruler battle control: Skill Drain nega Banisher of the Light e restaura o envio normal ao Cemitério', () => {
  const game = fixture();
  activeMonster(game, 11, 61528025, 'Banisher of the Light', 0);
  activeSpell(game, 22, 82732705, 'Skill Drain');
  const victim = activeMonster(game, 22, 992101, 'Monstro que vai ao Cemitério', 0);
  const raigeki = spell(12580477, 'Raigeki', 'Normal', 11);
  game.players[11].hand = [raigeki];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === victim.instanceId));
  assert.equal(game.players[22].banished.some(card => card.instanceId === victim.instanceId), false);
});
