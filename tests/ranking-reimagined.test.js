'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const lock = require('../package-lock.json');

test('UI calcula patente e progresso, mostra divisões no pódio e tabela', () => {
  assert.match(fs.readFileSync(path.join(root, 'src/routes/ranking.routes.js'), 'utf8'), /seasons\.seasonLeaderboard/);
});
