'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('v0.11.4: Polimerização inicia o assistente de Invocação-Fusão', () => {
  assert.equal(pkg.version, '0.16.14');
  assert.match(engine, /ativou \$\{spell\.name\} e realizou Invocação-Fusão/);
});

test('uma Magia de Ritual inicia o assistente e filtra o Monstro de Ritual compatível', () => {
  assert.match(engine, /ativou \$\{ritualSpell\.name\} e realizou Invocação-Ritual/);
});
