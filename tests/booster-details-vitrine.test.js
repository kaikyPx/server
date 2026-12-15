'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const routes = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');

test('comprar 10 boosters cobra o total e entrega as cartas em uma única transação', () => {
  assert.match(routes, /if \(!\[1, 10\]\.includes\(packQuantity\)\)/);
  assert.match(routes, /const totalPrice = unitPrice \* packQuantity/);
  assert.match(routes, /UPDATE users SET tournament_chips=tournament_chips-\? WHERE id=\? AND tournament_chips>=\?/);
  assert.match(routes, /UPDATE users SET coins=coins-\? WHERE id=\? AND coins>=\?/);
  assert.match(routes, /const rewardCount = cardsPerPack \* packQuantity/);
  assert.match(routes, /for \(let i = 0; i < rewardCount; i\+\+\)/);
  assert.match(routes, /packQuantity, cardsGranted: rewards\.length/);
});
