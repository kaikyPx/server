'use strict';

// Contrato da arena React para Invocação-Fusão e Invocação-Ritual: as dicas vêm de
// viewFor().summonHints (só para o próprio jogador) e os payloads são os do legado.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const normal = (id, name, extra = {}) => ({ id, name, type: 'Normal Monster', atk: 1000, def: 1000, level: 4, ...extra });
const POLY = { id: 24094653, name: 'Polymerization', type: 'Spell Card', race: 'Normal', description: 'Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material.' };
const FLAME_SWORDSMAN = { id: 45231177, name: 'Flame Swordsman', type: 'Fusion Monster', atk: 1800, def: 1600, level: 5, description: '"Flame Manipulator" + "Masaki the Legendary Swordsman"' };
const MANIPULATOR = normal(34460851, 'Flame Manipulator', { atk: 900 });
const MASAKI = normal(44287299, 'Masaki the Legendary Swordsman', { atk: 1100 });
const TURTLE_OATH = { id: 76806714, name: 'Turtle Oath', type: 'Spell Card', race: 'Ritual', description: 'This card is used to Ritual Summon "Crab Turtle".' };
const CRAB_TURTLE = { id: 91782219, name: 'Crab Turtle', type: 'Ritual Monster', atk: 2550, def: 2500, level: 8 };

function fixture() {
  const deck = (base) => Array.from({ length: 40 }, (_, i) => normal(base + i, `Carta ${base + i}`));
  const game = createGame({ duelId: 7002, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bob' },
    deck1: deck(900000), deck2: deck(910000), extraDeck1: [FLAME_SWORDSMAN] });
  game.turn = 2; game.phase = 'MAIN1'; game.activePlayerId = 11;
  return game;
}
const ok = (result) => assert.equal(result.ok, true, result.reason || result.error);
const inst = (card, id) => ({ ...card, instanceId: id, ownerId: 11 });

test('summonHints identifica Magia de Fusão e quantidade de materiais do Extra Deck', () => {
  const game = fixture();
  game.players[11].hand = [inst(POLY, 'p'), inst(MANIPULATOR, 'm1'), inst(MASAKI, 'm2')];
  const hints = viewFor(game, 11).summonHints;
  assert.deepEqual(hints.fusionSpellHand, [0]);
  assert.deepEqual(hints.fusionMaterials, { 0: { count: 2, minimum: false } });
  assert.equal(viewFor(game, 22).summonHints.fusionSpellHand.length, 0, 'dicas nunca descrevem a mão adversária');
});

test('FUSION_SUMMON da mão com materiais {source,index}', () => {
  const game = fixture();
  game.players[11].hand = [inst(POLY, 'p'), inst(MANIPULATOR, 'm1'), inst(MASAKI, 'm2')];
  ok(applyAction(game, 11, { type: 'FUSION_SUMMON', extraIndex: 0, fusionGate: false, fusionSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'attack' }));
  assert.equal(game.players[11].field.monsters.find(Boolean)?.name, 'Flame Swordsman');
});

test('summonHints liga a Magia de Ritual aos monstros compatíveis da mão', () => {
  const game = fixture();
  game.players[11].hand = [inst(TURTLE_OATH, 'r'), inst(CRAB_TURTLE, 'c'), inst(normal(1, 'Mat A'), 'a'), inst(normal(2, 'Mat B'), 'b')];
  const hints = viewFor(game, 11).summonHints;
  assert.deepEqual(hints.ritualSpellHand, { 0: [1] });
});

test('RITUAL_SUMMON da mão com materiais somando o Nível', () => {
  const game = fixture();
  game.players[11].hand = [inst(TURTLE_OATH, 'r'), inst(CRAB_TURTLE, 'c'), inst(normal(1, 'Mat A'), 'a'), inst(normal(2, 'Mat B'), 'b')];
  ok(applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 1, ritualSpellHandIndex: 0,
    materials: [{ source: 'hand', index: 2 }, { source: 'hand', index: 3 }], position: 'attack' }));
  assert.equal(game.players[11].field.monsters.find(Boolean)?.name, 'Crab Turtle');
});

test('Magia de Ritual baixada aparece em ritualSpellSlots e invoca com ritualSpellSlot', () => {
  const game = fixture();
  game.players[11].hand = [inst(CRAB_TURTLE, 'c'), inst(normal(1, 'Mat A'), 'a'), inst(normal(2, 'Mat B'), 'b')];
  game.players[11].field.spells[2] = { ...inst(TURTLE_OATH, 'r'), faceDown: true, setTurn: 1 };
  assert.deepEqual(viewFor(game, 11).summonHints.ritualSpellSlots, { 2: [0] });
  ok(applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellSlot: 2,
    materials: [{ source: 'hand', index: 1 }, { source: 'hand', index: 2 }], position: 'defense' }));
});
