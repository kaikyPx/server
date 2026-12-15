'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const route = read('src/routes/shop.routes.js');

test('quantidade entregue continua sendo exatamente o resultado do servidor (1 ou 10 boosters)', () => {
  assert.match(route, /const rewardCount = cardsPerPack \* packQuantity/);
  assert.match(route, /for \(let i = 0; i < rewardCount; i\+\+\)/);
  assert.match(route, /if \(!\[1, 10\]\.includes\(packQuantity\)\)/);
});
