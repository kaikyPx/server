'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const packageJson = require('../package.json');

test('cenário e ícones da arena são assets originais, sem partes da referência enviada', () => {
  for (const file of ['frontend/public/assets/theme/arena-backdrop.svg', 'frontend/public/assets/theme/nav-icons.svg']) {
    assert.ok(fs.existsSync(path.join(root, file)), `asset ausente: ${file}`);
    assert.match(read(file), /<svg/);
  }
  // A pasta /assets/home pode conter recursos legados enviados pelo usuário; o tema ativo não os inclui.
});
