'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasImplementedEffect, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, opts = {}) {
  return {
    id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? 11, instanceId: opts.instanceId || `srl-recruiter-${id}-${opts.ownerId ?? 11}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts
  };
}

function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(990000 + i, `Deck Alice ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(991000 + i, `Deck Bruno ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 34180, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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

function activeMonster(game, playerId, id, name, slot = 0, opts = {}) {
  const card = monster(id, name, { ...opts, ownerId: playerId, instanceId: opts.instanceId || `srl-recruiter-active-${id}-${playerId}` });
  card.faceDown = false;
  card.position = opts.position || 'attack';
  game.players[playerId].field.monsters[slot] = card;
  return card;
}

function attack(game, playerId = 11, attackerSlot = 0, targetSlot = 0) {
  game.phase = 'BATTLE';
  game.activePlayerId = playerId;
  return applyAction(game, playerId, { type: 'ATTACK', attackerSlot, targetSlot });
}

function resolveMulti(game, playerId, choiceIds = []) {
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceIds });
}

function effectCard(id, name, type = 'Effect Monster', ownerId = 11) {
  return { id, name, type, ownerId, first_tcg_date: '2002-09-16' };
}

const RECRUITERS = [
  { id: 96967123, name: 'Giant Rat', key: 'giant_rat', attribute: 'EARTH' },
  { id: 60806437, name: 'UFO Turtle', key: 'ufo_turtle', attribute: 'FIRE' },
  { id: 57839750, name: 'Mother Grizzly', key: 'mother_grizzly', attribute: 'WATER' },
  { id: 84834865, name: 'Flying Kamakiri #1', key: 'flying_kamakiri_1', attribute: 'WIND' },
  { id: 95956346, name: 'Shining Angel', key: 'shining_angel', attribute: 'LIGHT' },
  { id: 83011277, name: 'Mystic Tomato', key: 'mystic_tomato', attribute: 'DARK' }
];

const SUPPORT = [
  { id: 95178994, name: 'Giant Germ', key: 'giant_germ' },
  { id: 22567609, name: 'Nimble Momonga', key: 'nimble_momonga' },
  { id: 23401839, name: 'Senju of the Thousand Hands', key: 'senju_of_the_thousand_hands' },
  { id: 57617178, name: 'Sonic Bird', key: 'sonic_bird' }
];

test('Spell Ruler deck recruiters: os dez monstros estão registrados, implementados, validados e liberados', () => {
  for (const candidate of [...RECRUITERS, ...SUPPORT]) {
    const card = effectCard(candidate.id, candidate.name);
    assert.equal(getEffectDefinition(card)?.key, candidate.key, `${candidate.name}: registro por ID`);
    assert.equal(hasImplementedEffect(card), true, `${candidate.name}: efeito implementado`);
    assert.equal(hasValidatedEffect(card), true, `${candidate.name}: efeito validado`);
    assert.equal(isApprovedGameCard(card), true, `${candidate.name}: liberada no catálogo`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(candidate.name), `${candidate.name}: pertence ao Spell Ruler`);
  }
});

test('Spell Ruler deck recruiters: cada recrutador busca apenas atributo correspondente e ATK até 1500', async t => {
  for (const candidate of RECRUITERS) {
    await t.test(candidate.name, () => {
      const game = fixture();
      const attacker = activeMonster(game, 11, 995001, 'Atacante de teste', 0, { atk: 2000 });
      const recruiter = activeMonster(game, 22, candidate.id, candidate.name, 0, { atk: 1000, attribute: candidate.attribute });
      const valid = monster(995010 + candidate.id % 100, `${candidate.name} alvo válido`, { ownerId: 22, attribute: candidate.attribute, atk: 1500 });
      const wrongAttribute = monster(995110 + candidate.id % 100, 'Atributo incorreto', { ownerId: 22, attribute: candidate.attribute === 'DARK' ? 'EARTH' : 'DARK', atk: 1000 });
      const tooStrong = monster(995210 + candidate.id % 100, 'ATK acima do limite', { ownerId: 22, attribute: candidate.attribute, atk: 1501 });
      game.players[22].deck = [valid, wrongAttribute, tooStrong];

      const result = attack(game, 11, 0, 0);
      assert.equal(result.ok, true, result.reason);
      assert.ok(game.players[22].graveyard.some(card => card.instanceId === recruiter.instanceId), 'recrutador foi enviado ao Cemitério');
      assert.equal(game.pendingChoice?.type, 'effect_multi_choice', 'abre seleção opcional');
      assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_battle_recruiter_single');
      assert.equal(viewFor(game, 22).pendingChoice.minSelect, 0, 'seleção pode ser recusada');
      assert.deepEqual(game.pendingChoice.candidates.map(item => item.card.instanceId), [valid.instanceId], 'somente o alvo legal aparece');

      const selected = game.pendingChoice.candidates[0];
      const resolved = resolveMulti(game, 22, [selected.choiceId]);
      assert.equal(resolved.ok, true, resolved.reason);
      const summoned = game.players[22].field.monsters.find(card => card?.instanceId === valid.instanceId);
      assert.ok(summoned, 'alvo foi Invocado do Deck');
      assert.equal(summoned.position, 'attack');
      assert.equal(summoned.faceDown, false);
      assert.equal(game.pendingChoice, null, 'janela de escolha é encerrada ao confirmar');
      assert.equal(game.players[22].deck.length, 2);
      assert.equal(attacker.hasAttacked, true);
    });
  }
});

test('Spell Ruler deck recruiters: é possível recusar o efeito opcional do recrutador', () => {
  const game = fixture();
  activeMonster(game, 11, 995301, 'Atacante', 0, { atk: 2000 });
  const recruiter = activeMonster(game, 22, 96967123, 'Giant Rat', 0, { atk: 1000, attribute: 'EARTH' });
  const target = monster(995302, 'Alvo TERRA', { ownerId: 22, attribute: 'EARTH', atk: 800 });
  game.players[22].deck = [target];
  assert.equal(attack(game).ok, true);
  assert.equal(game.pendingChoice?.minSelect, 0);
  const skipped = resolveMulti(game, 22, []);
  assert.equal(skipped.ok, true, skipped.reason);
  assert.equal(game.pendingChoice, null);
  assert.equal(game.players[22].deck[0].instanceId, target.instanceId);
  assert.equal(game.players[22].field.monsters.some(card => card?.instanceId === target.instanceId), false);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === recruiter.instanceId));
});

test('Spell Ruler deck recruiters: Giant Germ causa 500 de dano e pode Invocar vários Giant Germs face-up em Ataque', () => {
  const game = fixture();
  activeMonster(game, 11, 995401, 'Atacante empatado', 0, { atk: 1000 });
  const germ = activeMonster(game, 22, 95178994, 'Giant Germ', 0, { atk: 1000, ownerId: 22 });
  const germA = monster(95178994, 'Giant Germ A', { ownerId: 22, instanceId: 'germ-a' });
  const germB = monster(95178994, 'Giant Germ B', { ownerId: 22, instanceId: 'germ-b' });
  const nonGerm = monster(995404, 'Outro monstro', { ownerId: 22 });
  game.players[22].deck = [germA, nonGerm, germB];
  const initialLp = game.players[11].lifePoints;

  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, initialLp - 500, 'dano do efeito, sem dano de batalha no empate');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === germ.instanceId));
  assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_giant_germ_swarm');
  assert.equal(game.pendingChoice.minSelect, 0);
  assert.deepEqual(game.pendingChoice.candidates.map(item => item.card.instanceId).sort(), [germA.instanceId, germB.instanceId].sort());
  const resolved = resolveMulti(game, 22, game.pendingChoice.candidates.map(item => item.choiceId));
  assert.equal(resolved.ok, true, resolved.reason);
  for (const card of [germA, germB]) {
    const summoned = game.players[22].field.monsters.find(item => item?.instanceId === card.instanceId);
    assert.ok(summoned);
    assert.equal(summoned.position, 'attack');
    assert.equal(summoned.faceDown, false);
  }
  assert.equal(game.players[22].deck.length, 1);
});

test('Spell Ruler deck recruiters: Nimble Momonga recupera 1000 LP e pode Invocar cópias em Defesa face-down', () => {
  const game = fixture();
  activeMonster(game, 11, 995501, 'Atacante empatado', 0, { atk: 1000 });
  const momonga = activeMonster(game, 22, 22567609, 'Nimble Momonga', 0, { atk: 1000, ownerId: 22 });
  const momongaA = monster(22567609, 'Nimble Momonga A', { ownerId: 22, instanceId: 'momonga-a' });
  const momongaB = monster(22567609, 'Nimble Momonga B', { ownerId: 22, instanceId: 'momonga-b' });
  const nonMomonga = monster(995504, 'Outro monstro', { ownerId: 22 });
  game.players[22].deck = [momongaA, nonMomonga, momongaB];
  const initialLp = game.players[22].lifePoints;

  const result = attack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, initialLp + 1000);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === momonga.instanceId));
  assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_nimble_momonga_swarm');
  const resolved = resolveMulti(game, 22, game.pendingChoice.candidates.map(item => item.choiceId));
  assert.equal(resolved.ok, true, resolved.reason);
  for (const card of [momongaA, momongaB]) {
    const summoned = game.players[22].field.monsters.find(item => item?.instanceId === card.instanceId);
    assert.ok(summoned);
    assert.equal(summoned.position, 'defense');
    assert.equal(summoned.faceDown, true);
  }
});

test('Spell Ruler deck recruiters: Senju busca um Monstro de Ritual após Invocação Normal', () => {
  const game = fixture();
  const senju = monster(23401839, 'Senju of the Thousand Hands', { ownerId: 11, attribute: 'LIGHT', race: 'Fairy' });
  const ritual = monster(995601, 'Monstro Ritual de teste', { ownerId: 11, type: 'Ritual Effect Monster', level: 6 });
  const nonRitual = monster(995602, 'Monstro comum', { ownerId: 11, type: 'Effect Monster' });
  game.players[11].hand = [senju];
  game.players[11].deck = [nonRitual, ritual];

  const summoned = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summoned.ok, true, summoned.reason);
  assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_senju_ritual_monster');
  assert.deepEqual(game.pendingChoice.candidates.map(item => item.card.instanceId), [ritual.instanceId]);
  const chosen = resolveMulti(game, 11, [game.pendingChoice.candidates[0].choiceId]);
  assert.equal(chosen.ok, true, chosen.reason);
  assert.ok(game.players[11].hand.some(card => card.instanceId === ritual.instanceId));
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === senju.instanceId));
  assert.equal(game.pendingChoice, null);
});

test('Spell Ruler deck recruiters: Sonic Bird busca uma Magia de Ritual após Invocação por Virar', () => {
  const game = fixture();
  const sonic = monster(57617178, 'Sonic Bird', { ownerId: 11, attribute: 'WIND', race: 'Winged Beast', faceDown: true, position: 'defense' });
  sonic.faceDown = true;
  sonic.position = 'defense';
  sonic.summonedThisTurn = false;
  sonic.setTurn = 1;
  const ritualSpell = { id: 41426869, name: 'Black Illusion Ritual', type: 'Spell Card', race: 'Ritual', ownerId: 11, instanceId: 'black-illusion-ritual-test' };
  const otherSpell = { id: 995701, name: 'Magia comum', type: 'Spell Card', race: 'Normal', ownerId: 11, instanceId: 'ordinary-spell-test' };
  game.players[11].field.monsters[0] = sonic;
  game.players[11].deck = [otherSpell, ritualSpell];

  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.pendingChoice?.filterKey, 'spell_ruler_sonic_bird_ritual_spell');
  assert.deepEqual(game.pendingChoice.candidates.map(item => item.card.instanceId), [ritualSpell.instanceId]);
  const chosen = resolveMulti(game, 11, [game.pendingChoice.candidates[0].choiceId]);
  assert.equal(chosen.ok, true, chosen.reason);
  assert.ok(game.players[11].hand.some(card => card.instanceId === ritualSpell.instanceId));
  assert.equal(game.pendingChoice, null);
});

test('Spell Ruler deck recruiters: Skill Drain nega as buscas de Senju e Sonic Bird face-up no campo', () => {
  for (const [id, name] of [[23401839, 'Senju of the Thousand Hands'], [57617178, 'Sonic Bird']]) {
    const game = fixture();
    const source = monster(id, name, { ownerId: 11, attribute: 'LIGHT', race: 'Fairy' });
    game.players[11].hand = [source];
    game.players[11].deck = [{ id: 995801, name: 'Hungry Burger', type: 'Ritual Effect Monster', level: 6, atk: 2000, def: 1850, ownerId: 11 }];
    const skillDrain = { id: 82732705, name: 'Skill Drain', type: 'Trap Card', race: 'Continuous', ownerId: 22, instanceId: `skill-drain-${id}`, faceDown: false, activated: true };
    game.players[22].field.spells[0] = skillDrain;
    const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.pendingChoice, null, `${name}: Skill Drain impede abrir a busca`);
  }
});

test('Spell Ruler deck recruiters: Banisher of the Light impede o gatilho quando o recrutador é banido', () => {
  const game = fixture();
  activeMonster(game, 11, 995901, 'Atacante', 0, { atk: 2000 });
  const recruiter = activeMonster(game, 22, 96967123, 'Giant Rat', 0, { atk: 1000, attribute: 'EARTH' });
  activeMonster(game, 22, 61528025, 'Banisher of the Light', 1, { atk: 100 });
  const candidate = monster(995902, 'Alvo TERRA', { ownerId: 22, attribute: 'EARTH', atk: 1000 });
  game.players[22].deck = [candidate];

  const result = attack(game, 11, 0, 0);
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[22].banished.some(card => card.instanceId === recruiter.instanceId), 'Giant Rat é banido em vez de ir ao Cemitério');
  assert.equal(game.players[22].graveyard.some(card => card.instanceId === recruiter.instanceId), false);
  assert.equal(game.pendingChoice, null, 'não abre efeito de recrutamento sem envio ao Cemitério');
  assert.equal(game.players[22].deck[0].instanceId, candidate.instanceId);
});

test('Spell Ruler deck recruiters: destruição por efeito não dispara os recrutadores de batalha', () => {
  const game = fixture();
  const recruiter = activeMonster(game, 22, 96967123, 'Giant Rat', 0, { atk: 1000, attribute: 'EARTH' });
  const candidate = monster(995911, 'Alvo TERRA', { ownerId: 22, attribute: 'EARTH', atk: 1000 });
  game.players[22].deck = [candidate];
  game.players[11].hand = [{ id: 53129443, name: 'Dark Hole', type: 'Spell Card', race: 'Normal', ownerId: 11, instanceId: 'dark-hole-non-battle-recruiter' }];

  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === recruiter.instanceId), 'recrutador é destruído por efeito');
  assert.equal(game.pendingChoice, null, 'não abre o efeito reservado à destruição por batalha');
  assert.equal(game.pendingTriggers.some(trigger => trigger.type === 'spell_ruler_battle_recruiter'), false);
  assert.equal(game.players[22].deck[0].instanceId, candidate.instanceId);
});
