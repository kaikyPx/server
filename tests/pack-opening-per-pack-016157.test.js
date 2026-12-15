'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = rel => fs.readFileSync(path.join(root,rel), 'utf8');
const route = source('src/routes/shop.routes.js');

test('o fluxo usa a quantidade real de cartas por booster retornada pelo servidor', () => {
  assert.match(route, /const rewardCount = cardsPerPack \* packQuantity/);
  assert.match(route, /for \(let i = 0; i < rewardCount; i\+\+\)/);
});
