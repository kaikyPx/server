'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { deckCardGroup, sortDeckCards, sortDeckSections } = require('../src/game/deck-order');
const routes = fs.readFileSync(path.join(root, 'src/routes/decks.routes.js'), 'utf8');
const item = (id, name, type, frameType) => ({ id, name, type, frameType });

test('ordena Main Deck em Monstros Normais, de Efeito, Magias e Armadilhas', () => {
  const cards = [
    item(4, 'Armadilha A', 'Trap Card', 'trap'),
    item(2, 'Monstro Efeito B', 'Effect Monster', 'effect'),
    item(7, 'Magia A', 'Spell Card', 'spell'),
    item(1, 'Monstro Normal A', 'Normal Monster', 'normal'),
    item(3, 'Ritual A', 'Ritual Monster', 'ritual'),
    item(5, 'Monstro Normal B', 'Normal Monster', 'normal'),
    item(6, 'Monstro Efeito A', 'Flip Effect Monster', 'effect'),
    item(8, 'Armadilha B', 'Trap Card', 'trap')
  ];
  const result = sortDeckCards(cards);
  assert.deepEqual(result.map(card => card.id), [1, 5, 6, 2, 3, 7, 4, 8]);
  assert.equal(cards[0].id, 4, 'ordenar não deve modificar a lista fornecida');
  assert.deepEqual(result.map(deckCardGroup), [0, 0, 1, 1, 1, 2, 3, 3]);
});

test('mantém todas as cópias, impressões e seções ao organizar', () => {
  const normal = item(1, 'Dragão Branco', 'Normal Monster', 'normal');
  const alternate = item(10, 'Dragão Branco', 'Normal Monster', 'normal');
  const effect = item(2, 'Monstro Efeito', 'Effect Monster', 'effect');
  const trap = item(3, 'Armadilha', 'Trap Card', 'trap');
  const extra = item(9, 'Fusão', 'Fusion Monster', 'fusion');
  const source = { main: [trap, alternate, effect, normal, normal], extra: [extra], side: [trap, normal] };
  const arranged = sortDeckSections(source);
  assert.deepEqual(arranged.main.map(c => c.id), [1, 1, 10, 2, 3]);
  assert.deepEqual(arranged.side.map(c => c.id), [1, 3]);
  assert.deepEqual(arranged.extra.map(c => c.id), [9]);
  assert.equal(arranged.main.length, source.main.length);
  assert.deepEqual(source.main.map(c => c.id), [3, 10, 2, 1, 1]);
});

test('classifica corretamente variantes de nomes de tipos e frames', () => {
  assert.equal(deckCardGroup({ type: 'Monstro Normal' }), 0);
  assert.equal(deckCardGroup({ type: 'Monster', frameType: 'normal' }), 0);
  assert.equal(deckCardGroup({ type: 'Gemini Monster', frameType: 'effect' }), 1);
  assert.equal(deckCardGroup({ type: 'Ritual Effect Monster' }), 1);
  assert.equal(deckCardGroup({ type: 'Magia' }), 2);
  assert.equal(deckCardGroup({ type: 'Armadilha' }), 3);
  assert.equal(deckCardGroup({ type: 'Spell Card' }), 2);
});

test('servidor aplica a ordenação canônica ao carregar e salvar decks', () => {
  assert.match(routes, /require\('\.\.\/game\/deck-order'\)/);
  assert.match(routes, /cards: sortDeckSections\(output\)/);
});
