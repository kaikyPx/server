'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('01628: recursos reais da home e logomarca local preservados', () => {
  for (const p of ['frontend/public/assets/packs/metaduel-lob-blue-eyes-pack.jpg','frontend/public/assets/packs/metaduel-spell-ruler-pack.jpg','frontend/public/assets/identity/metaduel-logo-prata-transparente.png']) assert.ok(fs.existsSync(path.join(root,p)));
});
