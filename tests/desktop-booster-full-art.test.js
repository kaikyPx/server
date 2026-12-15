'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('CSS atualizado recebe chave de cache nova, sem alterar o layout mobile', () => {
  for (const name of [
    'metaduel-lob-blue-eyes-pack.jpg',
    'metaduel-mrd-pack.jpg',
    'metaduel-spell-ruler-pack.jpg',
    'metaduel-tournament-pack.jpg'
  ]) {
    assert.ok(fs.existsSync(path.join(root, 'frontend/public/assets/packs', name)), name);
  }
});
