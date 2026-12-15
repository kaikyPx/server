const test = require('node:test');
const assert = require('node:assert/strict');
const { countRequiredCopies, findInsufficientOwnership } = require('../src/game/collection.rules');
const { PACK_PRICE, CARDS_PER_PACK, PACK_CARDS, weightedPick } = require('../src/game/shop.rules');

test('deck builder sums duplicate card copies across main, extra and side sections', () => {
  const required = countRequiredCopies([
    { cardId: 10, quantity: 2, section: 'main' },
    { cardId: 10, quantity: 1, section: 'side' },
    { cardId: 20, quantity: 2, section: 'extra' }
  ]);
  assert.equal(required.get(10), 3);
  assert.equal(required.get(20), 2);
});

test('deck ownership rule rejects more copies than the collection owns', () => {
  const required = new Map([[10, 3], [20, 1]]);
  const owned = new Map([[10, 2], [20, 1]]);
  const names = new Map([[10, 'Carta Teste']]);
  assert.deepEqual(findInsufficientOwnership(required, owned, names), { cardId: 10, required: 3, owned: 2, name: 'Carta Teste' });
});

test('deck ownership rule accepts cards when the collection has enough copies', () => {
  assert.equal(findInsufficientOwnership(new Map([[10, 2]]), new Map([[10, 2]])), null);
  assert.deepEqual(findInsufficientOwnership(new Map([[10, 1]]), new Map()), { cardId: 10, required: 1, owned: 0, name: 'carta' });
});

test('pack catalog uses virtual coins and five cards per opening', () => {
  assert.equal(PACK_PRICE, 2500);
  assert.equal(CARDS_PER_PACK, 5);
  assert.ok(PACK_CARDS.length >= 20);
  assert.ok(PACK_CARDS.every(card => Number.isSafeInteger(card.id) && card.id > 0 && card.weight > 0 && card.rarity));
});

test('weighted pack selection can select the first and last weighted item', () => {
  const original = Math.random;
  try {
    Math.random = () => 0;
    assert.equal(weightedPick([{ id: 'first', weight: 1 }, { id: 'last', weight: 2 }]).id, 'first');
    Math.random = () => 0.999999;
    assert.equal(weightedPick([{ id: 'first', weight: 1 }, { id: 'last', weight: 2 }]).id, 'last');
  } finally { Math.random = original; }
});
