'use strict';

// Contrato da arena React para Invocações-Especiais da mão, procedimentos próprios
// (Gate Guardian, Evolução de Petit Moth, Espíritos LON, Toon com tributos) e efeitos
// ativáveis de monstros na mão (Thunder Dragon, Cocoon of Evolution).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const make = (id, name, extra = {}) => ({
  id,
  name,
  type: 'Normal Monster',
  atk: 1200,
  def: 1000,
  level: 4,
  ...extra,
});
const inst = (card, instanceId, ownerId = 11) => ({ ...card, instanceId, ownerId });

const GATE_GUARDIAN = make(25833572, 'Gate Guardian', { type: 'Effect Monster', atk: 3750, def: 3400, level: 11 });
const SANGA = make(25955164, 'Sanga of the Thunder', { type: 'Effect Monster', atk: 2600, def: 2200, level: 7 });
const KAZEJIN = make(62340868, 'Kazejin', { type: 'Effect Monster', atk: 2400, def: 2200, level: 7 });
const SUIJIN = make(98434877, 'Suijin', { type: 'Effect Monster', atk: 2500, def: 2400, level: 7 });

const PETIT_MOTH = make(58192742, 'Petit Moth', { atk: 300, def: 200, level: 1, race: 'Insect' });
const COCOON = make(40240595, 'Cocoon of Evolution', { type: 'Effect Monster', atk: 0, def: 2000, level: 3, race: 'Insect' });
const LARVAE_MOTH = make(87756343, 'Larvae Moth', { type: 'Effect Monster', atk: 500, def: 400, level: 2, race: 'Insect' });
const GREAT_MOTH = make(14141448, 'Great Moth', { type: 'Effect Monster', atk: 2600, def: 2500, level: 8, race: 'Insect' });

const AQUA_SPIRIT = make(40916023, 'Aqua Spirit', { type: 'Effect Monster', atk: 1600, def: 1200, level: 4, attribute: 'WATER', race: 'Aqua' });
const DARK_NECROFEAR = make(31829185, 'Dark Necrofear', { type: 'Effect Monster', atk: 2200, def: 2800, level: 8, attribute: 'DARK', race: 'Fiend' });
const WATER_MON = make(990001, 'Monstro Agua', { attribute: 'WATER', race: 'Aqua' });
const FIEND_MON = make(990002, 'Monstro Demonio', { attribute: 'DARK', race: 'Fiend' });

const GILASAURUS = make(45894482, 'Gilasaurus', { type: 'Effect Monster', atk: 1400, def: 400, level: 3, race: 'Dinosaur' });
const MEGACYBER = make(66362965, 'The Fiend Megacyber', { type: 'Effect Monster', atk: 2200, def: 1200, level: 6, race: 'Warrior' });

const TOON_WORLD = { id: 15259703, name: 'Toon World', type: 'Spell Card', race: 'Continuous' };
const TOON_MERMAID = make(65458948, 'Toon Mermaid', { type: 'Toon Monster', atk: 1400, def: 1500, level: 4 });
const TOON_SKULL = make(91842653, 'Toon Summoned Skull', { type: 'Toon Monster', atk: 2500, def: 1200, level: 6 });
const BLUE_EYES_TOON = make(23995346, 'Blue-Eyes Toon Dragon', { type: 'Toon Monster', atk: 3000, def: 2500, level: 8 });

const THUNDER_DRAGON = make(31786629, 'Thunder Dragon', { type: 'Effect Monster', atk: 1600, def: 1500, level: 5, race: 'Thunder' });

function fixture() {
  const deck = (base) => Array.from({ length: 40 }, (_, i) => make(base + i, `Carta ${base + i}`));
  const game = createGame({
    duelId: 7003,
    user1: { id: 11, username: 'Alice' },
    user2: { id: 22, username: 'Bob' },
    deck1: deck(900000),
    deck2: deck(910000),
  });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  return game;
}

const ok = (result) => assert.equal(result.ok, true, result.reason || result.error);

test('GATE_GUARDIAN_SUMMON expõe dica em summonHints.gateGuardianHand e invoca tributando Sanga, Kazejin e Suijin', () => {
  const game = fixture();
  game.players[11].hand = [inst(GATE_GUARDIAN, 'gg')];
  game.players[11].field.monsters[0] = { ...inst(SANGA, 's1'), faceDown: false, position: 'attack' };
  game.players[11].field.monsters[1] = { ...inst(KAZEJIN, 'k1'), faceDown: false, position: 'attack' };
  assert.deepEqual(viewFor(game, 11).summonHints.gateGuardianHand, []);

  game.players[11].field.monsters[2] = { ...inst(SUIJIN, 'su1'), faceDown: false, position: 'defense' };
  assert.deepEqual(viewFor(game, 11).summonHints.gateGuardianHand, [0]);
  assert.deepEqual(viewFor(game, 22).summonHints.gateGuardianHand, []);

  ok(applyAction(game, 11, { type: 'GATE_GUARDIAN_SUMMON', handIndex: 0 }));
  const monsters = game.players[11].field.monsters.filter(Boolean);
  assert.equal(monsters.length, 1);
  assert.equal(monsters[0].name, 'Gate Guardian');
});

test('Cocoon of Evolution ativa da mão e MOTH_EVOLUTION_SUMMON usa summonHints.mothEvolutionHand no turno exato', () => {
  const game = fixture();
  game.turn = 2;
  game.players[11].field.monsters[0] = { ...inst(PETIT_MOTH, 'pm1'), faceDown: false, position: 'defense' };
  game.players[11].hand = [inst(COCOON, 'coc1'), inst(LARVAE_MOTH, 'lm1'), inst(GREAT_MOTH, 'gm1')];

  assert.deepEqual(viewFor(game, 11).summonHints.handEffectMonsters, { 0: 'cocoon_of_evolution' });
  ok(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }));
  if (game.pendingChoice) {
    const choiceId = game.pendingChoice.candidates[0].choiceId;
    ok(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId }));
  }
  for (let i = 0; i < 4 && game.chain; i += 1) {
    ok(applyAction(game, Number(game.chain.priorityPlayerId), { type: 'CHAIN_PASS' }));
  }
  assert.ok(game.players[11].field.spells.some((s) => s?.name === 'Cocoon of Evolution'));

  // Turno 2 (0 turnos próprios decorridos): nem Larvae nem Great Moth podem evoluir
  assert.deepEqual(viewFor(game, 11).summonHints.mothEvolutionHand, []);

  // Turno 6 (2 turnos próprios após turno 2): Larvae Moth (handIndex 0) liberada
  game.turn = 6;
  assert.deepEqual(viewFor(game, 11).summonHints.mothEvolutionHand, [0]);

  // Turno 10 (4 turnos próprios após turno 2): Great Moth (handIndex 1) liberada
  game.turn = 10;
  assert.deepEqual(viewFor(game, 11).summonHints.mothEvolutionHand, [1]);
  ok(applyAction(game, 11, { type: 'MOTH_EVOLUTION_SUMMON', handIndex: 1, position: 'attack' }));
  assert.equal(game.players[11].field.monsters[0]?.name, 'Great Moth');
});

test('LON_SPIRIT_SUMMON expõe candidatos em summonHints.lonSpiritHand (Cemitério e Spirit Elimination no campo)', () => {
  const game = fixture();
  game.players[11].hand = [inst(AQUA_SPIRIT, 'aq1'), inst(DARK_NECROFEAR, 'dn1')];
  game.players[11].graveyard = [
    inst(WATER_MON, 'w1'),
    inst(FIEND_MON, 'f1'),
    inst(FIEND_MON, 'f2'),
    inst(FIEND_MON, 'f3'),
  ];

  const hints = viewFor(game, 11).summonHints.lonSpiritHand;
  assert.deepEqual(hints[0], {
    count: 1,
    fromField: false,
    attribute: 'water',
    race: null,
    candidates: [{ index: 0, name: 'Monstro Agua' }],
  });
  assert.equal(hints[1].count, 3);
  assert.equal(hints[1].candidates.length, 3);

  ok(applyAction(game, 11, { type: 'LON_SPIRIT_SUMMON', handIndex: 0, position: 'attack', banishGraveIndices: [0] }));
  assert.ok(game.players[11].field.monsters.some((m) => m?.name === 'Aqua Spirit'));

  // Com Spirit Elimination ativo no turno, os candidatos vêm do campo
  game.players[11].lonSpiritEliminationTurn = game.turn;
  game.players[11].field.monsters[1] = { ...inst(FIEND_MON, 'ff1'), faceDown: false, position: 'attack' };
  game.players[11].field.monsters[2] = { ...inst(FIEND_MON, 'ff2'), faceDown: false, position: 'attack' };
  game.players[11].field.monsters[3] = { ...inst(FIEND_MON, 'ff3'), faceDown: false, position: 'attack' };
  const fieldHints = viewFor(game, 11).summonHints.lonSpiritHand[0];
  assert.equal(fieldHints.fromField, true);
  assert.deepEqual(fieldHints.candidates.map((c) => c.index), [1, 2, 3]);
  ok(applyAction(game, 11, { type: 'LON_SPIRIT_SUMMON', handIndex: 0, position: 'defense', banishFieldSlots: [1, 2, 3] }));
  assert.ok(game.players[11].field.monsters.some((m) => m?.name === 'Dark Necrofear'));
});

test('SPECIAL_SUMMON da mão expõe índices elegíveis em summonHints.selfSpecialSummonHand', () => {
  const game = fixture();
  game.players[11].hand = [inst(GILASAURUS, 'g1'), inst(MEGACYBER, 'mc1')];
  // Oponente sem monstros: só Gilasaurus pode se auto-invocar
  assert.deepEqual(viewFor(game, 11).summonHints.selfSpecialSummonHand, [0]);

  game.players[22].field.monsters[0] = { ...inst(WATER_MON, 'opp1', 22), faceDown: false, position: 'attack' };
  game.players[22].field.monsters[1] = { ...inst(WATER_MON, 'opp2', 22), faceDown: false, position: 'attack' };
  assert.deepEqual(viewFor(game, 11).summonHints.selfSpecialSummonHand, [0, 1]);

  ok(applyAction(game, 11, { type: 'SPECIAL_SUMMON', handIndex: 1, position: 'attack' }));
  assert.ok(game.players[11].field.monsters.some((m) => m?.name === 'The Fiend Megacyber'));
});

test('TOON_SUMMON exige Toon World ativo, respeita tributos (0, 1, 2) e não consome Normal Summon', () => {
  const game = fixture();
  game.players[11].hand = [inst(TOON_MERMAID, 'tm'), inst(TOON_SKULL, 'ts'), inst(BLUE_EYES_TOON, 'bet')];
  assert.deepEqual(viewFor(game, 11).summonHints.toonSummonHand, {});

  game.players[11].field.spells[0] = { ...inst(TOON_WORLD, 'tw'), faceDown: false, activated: true };
  // Sem monstros no campo, só Toon Mermaid (0 tributos) está elegível
  assert.deepEqual(viewFor(game, 11).summonHints.toonSummonHand, { 0: 0 });

  ok(applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, position: 'attack', tributeSlots: [] }));
  assert.equal(game.players[11].normalSummoned, false, 'Invocação Toon não gasta a Normal Summon');

  // Com 1 monstro no campo (Toon Mermaid no slot 0), Toon Summoned Skull (handIndex 0, 1 tributo) fica elegível
  assert.deepEqual(viewFor(game, 11).summonHints.toonSummonHand, { 0: 1 });
  ok(applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, position: 'defense', tributeSlots: [0] }));
  const skull = game.players[11].field.monsters.find(Boolean);
  assert.equal(skull.name, 'Toon Summoned Skull');
  assert.equal(skull.faceDown, false, 'Invocação Toon em Defesa entra com a face para cima');
});

test('Thunder Dragon na mão aparece em summonHints.handEffectMonsters e ativa com ACTIVATE_EFFECT source hand', () => {
  const game = fixture();
  game.players[11].hand = [inst(THUNDER_DRAGON, 'td0')];
  game.players[11].deck.push(inst(THUNDER_DRAGON, 'td1'), inst(THUNDER_DRAGON, 'td2'));
  assert.deepEqual(viewFor(game, 11).summonHints.handEffectMonsters, { 0: 'thunder_dragon' });

  ok(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }));
  for (let i = 0; i < 4 && game.chain; i += 1) {
    ok(applyAction(game, Number(game.chain.priorityPlayerId), { type: 'CHAIN_PASS' }));
  }
  assert.ok(game.players[11].graveyard.some((c) => c.name === 'Thunder Dragon'));
});
