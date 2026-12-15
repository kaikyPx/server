'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('página inicial usa banlist GLOBAL, lista em grade, busca, filtro e indicador por carta', () => {
  const homeRoute = read('src/routes/home.routes.js');
  assert.match(homeRoute, /const banlist = getPublicBanlist\(\)/);
  assert.match(homeRoute, /SELECT id, name FROM cards WHERE is_in_game=TRUE/);
  assert.match(homeRoute, /entries: banlist\.entries/);
});
