const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const route = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');

test('a API de destaque só expõe cartas habilitadas em packs ativos', () => {
  assert.match(route, /router\.get\('\/featured'/);
  assert.match(route, /p\.is_active=TRUE/);
  assert.match(route, /c\.is_in_game=TRUE/);
  assert.match(route, /pc\.weight>0/);
  assert.match(route, /getBalance\(req\.user\.id\)/);
});
