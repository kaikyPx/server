'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const helper = require(path.join(root, 'src/game/store-product-preview'));
const shopService = fs.readFileSync(path.join(root, 'src/services/shop.service.js'), 'utf8');
const shopRoutes = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');

test('prévia de produto mantém ordenação por raridade e cartas reais do pool', () => {
  const groups = helper.groupCardsByRarity([
    { id: 4, name: 'Zeta', rarity: 'ultra rare', card_type: 'Effect Monster' },
    { id: 3, name: 'Alpha', rarity: 'common', card_type: 'Normal Monster' },
    { id: 2, name: 'Beta', rarity: 'common', card_type: 'Spell Card' },
    { id: 1, name: 'Gamma', rarity: 'rare', card_type: 'Trap Card' }
  ]);
  assert.deepEqual(groups.map(group => group.rarity), ['common', 'rare', 'ultra rare']);
  assert.equal(groups[0].count, 2);
  assert.deepEqual(groups[0].cards.map(card => card.name), ['Alpha', 'Beta']);
  assert.match(shopService, /pc\.weight>0/);
  assert.match(shopService, /c\.is_in_game=TRUE/);
  assert.match(shopService, /rarityGroups/);
});

test('probabilidades por raridade são calculadas com os pesos efetivos do sorteio', () => {
  const odds = helper.calculateRarityOdds([
    { id: 1, rarity: 'common', weight: 3 },
    { id: 2, rarity: 'common', weight: 2 },
    { id: 3, rarity: 'ultra rare', weight: 5 }
  ]);
  assert.equal(odds.common, 50);
  assert.equal(odds.ultraRare, 50);
  assert.equal(odds.rare, 0);
  assert.equal(Object.values(odds).reduce((sum, value) => sum + value, 0), 100);
});

test('lista de deck estrutural agrega cópias e separa tipos de carta', () => {
  const cards = helper.aggregateStructureCards([
    { id: 10, name: 'Dark Magician', type: 'Normal Monster', rarity: 'ultra rare' },
    { id: 10, name: 'Dark Magician', type: 'Normal Monster', rarity: 'ultra rare' },
    { id: 11, name: 'Book of Secret Arts', type: 'Spell Card', rarity: 'common' },
    { id: 12, name: 'Trap Hole', type: 'Trap Card', rarity: 'common' }
  ]);
  assert.equal(cards.find(card => card.id === 10).quantity, 2);
  const groups = helper.groupStructureCardsByType(cards);
  assert.deepEqual(groups.map(group => group.type), ['monster', 'spell', 'trap']);
  assert.deepEqual(groups.map(group => group.count), [2, 1, 1]);
});

test('API expõe conteúdo real persistido, quantidades e indisponibilidades',()=>{
  const service=fs.readFileSync(path.join(root,'src/services/shop-structures.service.js'),'utf8');
  assert.match(shopRoutes,/listStructureDecks\(\)/);
  assert.match(service,/contentsKnown:true/);
  assert.match(service,/missingCards:rows\.filter/);
  assert.match(service,/aggregateStructureCards\(/);
  assert.match(service,/coverImage:/);
  assert.match(service,/cardCount:total/);
});
