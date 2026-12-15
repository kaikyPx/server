const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const engine = require('../src/game/duel.engine');
const { createGame, applyAction, viewFor } = engine;
const card = (id, name, type = 'Effect Monster', race = 'Spellcaster') => ({
  id, name, type, race, atk: 1200, def: 900, level: 4, imageUrl: null, description: ''
});

test('uma Magia com raça Field vai à Zona de Campo e aparece no estado seguro dos dois duelistas', () => {
  const fieldSpell = card(501, 'Mystic Forest', 'Spell Card', 'Field');
  const filler = Array.from({ length: 6 }, (_, i) => card(600 + i, `Filler ${i}`));
  const game = createGame({ duelId: 806, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: [fieldSpell, ...filler], deck2: [card(701, 'Rival')] });
  const player = game.players[11];
  player.hand = [fieldSpell, ...filler.slice(0, 4)];
  const handIndex = player.hand.findIndex(item => item.id === 501);
  assert.notEqual(handIndex, -1, 'a carta deve estar na mão de teste');
  const result = applyAction(game, 11, { type: 'SET', handIndex });
  assert.equal(result.ok, true);
  assert.equal(player.field.fieldSpell.id, 501);
  assert.equal(player.field.spells.filter(Boolean).length, 0);
  assert.equal(viewFor(game, 11).players['11'].field.fieldSpell.name, 'Mystic Forest');
  assert.equal(viewFor(game, 22).players['11'].field.fieldSpell.name, 'Mystic Forest', 'Magias de Campo ficam visíveis quando estão face para cima');
});

test('colocar outra Magia de Campo envia a anterior ao Cemitério e ocupa a zona com a nova carta', () => {
  const fieldSpell = card(801, 'Field Spell', 'Spell Card', 'Field');
  const otherFieldSpell = card(802, 'Second Field Spell', 'Spell Card', 'Field');
  const fillers = Array.from({ length: 6 }, (_, i) => card(820 + i, `Filler ${i}`));
  const game = createGame({ duelId: 807, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: [fieldSpell, otherFieldSpell, ...fillers], deck2: [card(901, 'Rival')] });
  const player = game.players[11];
  player.hand = [fieldSpell, otherFieldSpell, ...fillers.slice(0, 3)];
  assert.equal(applyAction(game, 11, { type: 'SET', handIndex: 0 }).ok, true);
  const secondIndex = player.hand.findIndex(item => item.id === 802);
  assert.notEqual(secondIndex, -1);
  const result = applyAction(game, 11, { type: 'SET', handIndex: secondIndex });
  assert.equal(result.ok, true);
  assert.equal(player.field.fieldSpell.id, 802);
  assert.ok(player.graveyard.some(item => item.id === 801), 'a Magia de Campo anterior deve ir ao Cemitério');
  assert.ok(!player.hand.some(item => item.id === 802), 'a nova carta deve ser movida da mão');
});

test('Tempestade Pesada remove a Magia de Campo para o Cemitério', () => {
  const heavyStorm = card(19613556, 'Heavy Storm', 'Spell Card', 'Normal');
  const fieldSpell = card(990, 'Mystic Field', 'Spell Card', 'Field');
  const fillers = Array.from({ length: 5 }, (_, i) => card(1000 + i, `Filler ${i}`));
  const game = createGame({ duelId: 808, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: [heavyStorm, ...fillers], deck2: [card(1100, 'Rival')] });
  const player = game.players[11];
  player.hand = [heavyStorm, ...fillers.slice(0, 4)];
  player.field.fieldSpell = { ...fieldSpell, ownerId: 22, instanceId: 'field-spell-test', faceDown: false };
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true);
  assert.equal(player.field.fieldSpell, null);
  assert.ok(game.players[22].graveyard.some(item => item.id === 990));
});
