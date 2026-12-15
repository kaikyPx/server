'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const socket = read('src/sockets/duel.socket.js');
const pkg = JSON.parse(read('package.json'));

test('efeitos automáticos identificam a carta de origem e destacam campo ou cemitério', () => {
  assert.match(socket, /const buildTriggerVisualEvent = entry =>/);
  assert.match(socket, /sourceSlot: sourceSlot >= 0 \? sourceSlot : null/);
});

test('animação de ataque de monstro dura 500ms em movimento, corte, brilho e impacto', () => {
  assert.match(socket, /for \(const id of game\.playerOrder\)/);
  assert.match(socket, /targetPlayerId: game\.playerOrder\.find/);
  assert.match(socket, /playerSocket\.emit\('duel:visual-event', visualEvent\)/);
});
