const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const route = fs.readFileSync(path.join(root, 'src/routes/collection.routes.js'), 'utf8');
const pkg = require('../package.json');
const lock = require('../package-lock.json');

test('API entrega arte, data de lançamento e status do efeito no dossiê', () => {
  assert.match(route, /c\.first_tcg_date/);
  assert.match(route, /imageLarge: row\.image_url/);
  assert.match(route, /supportsEffect: true/);
  assert.match(route, /c\.is_in_game=TRUE/);
  assert.match(route, /supportedEffectDescription:/);
});
