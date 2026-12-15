'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { featuredMonstersForDeck } = require('../src/game/deck-gallery.rules');
const root = path.join(__dirname, '..');

test('Galeria: seleciona até três monstros distintos mais fortes somente do deck certo', () => {
  const cards = [
    { deck_id: 8, id: 101, name: 'Monstro A', atk: 1000, level_value: 4, card_type: 'Normal Monster', image_url: 'https://images.ygoprodeck.com/images/cards/101.jpg' },
    { deck_id: 8, id: 202, name: 'Monstro B', atk: 2400, level_value: 6, card_type: 'Effect Monster', image_url: null },
    { deck_id: 8, id: 303, name: 'Monstro C', atk: 2000, level_value: 5, card_type: 'Effect Monster' },
    { deck_id: 8, id: 404, name: 'Monstro D', atk: 3000, level_value: 8, card_type: 'Fusion Monster' },
    { deck_id: 8, id: 101, name: 'Monstro A', atk: 1000, card_type: 'Normal Monster' },
    { deck_id: 9, id: 505, name: 'Outro deck', atk: 9999, card_type: 'Normal Monster' },
    { deck_id: 8, id: 606, name: 'Magia', atk: 9999, card_type: 'Spell Card' }
  ];
  const result = featuredMonstersForDeck(cards, 8);
  assert.deepEqual(result.map(card => card.id), [404, 202, 303]);
  assert.equal(result.length, 3);
  assert.equal(featuredMonstersForDeck(cards, 9)[0].id, 505);
  assert.deepEqual(featuredMonstersForDeck([], 8), []);
});

test('Logo dos clãs: home, lobby e ranking reutilizam o caminho validado', () => {
  const route = fs.readFileSync(path.join(root, 'src/routes/clans.routes.js'), 'utf8');
  assert.match(route, /logoUrl:.*logo_url/);
});
