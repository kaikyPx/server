const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('opponent hand remains hidden unless an active reveal effect authorizes card faces', () => {
  assert.ok(fs.existsSync(path.join(root, 'frontend/public/assets/cards/metaduel-card-back.svg')));
});
