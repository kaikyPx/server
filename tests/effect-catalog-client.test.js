'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { effectCatalog, effectCatalogForClient, getEffectDefinition } = require('../src/game/effects.registry');

test('catálogo do cliente cobre todos os efeitos registrados, com ids e nomes', () => {
  const client = effectCatalogForClient();
  assert.equal(client.length, effectCatalog().length);
  for (const entry of client) {
    assert.ok(entry.key, 'toda entrada tem key');
    assert.ok(Array.isArray(entry.ids) && Array.isArray(entry.names));
    assert.ok(entry.ids.length + entry.names.length > 0, `${entry.key} precisa de id ou nome`);
  }
});

test('ids do catálogo do cliente resolvem para a mesma definição do servidor', () => {
  for (const entry of effectCatalogForClient()) {
    for (const id of entry.ids) {
      const def = getEffectDefinition({ id, name: '' });
      assert.ok(def, `id ${id} deveria ter definição`);
    }
  }
  const fusionGate = effectCatalogForClient().find(entry => entry.key === 'fusion_gate');
  assert.deepEqual(fusionGate.ids, [33550694]);
  assert.equal(fusionGate.kind, 'spell');
});
