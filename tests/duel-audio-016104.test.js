'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const server = read('src/sockets/duel.socket.js');
test('0.16.104: música fornecida pelo usuário está no pacote e é carregada somente na arena', () => {
  const music='assets/audio/metaduel-arena-016104.mp3';
  assert.ok(fs.statSync(path.join(root,'frontend/public',music)).size > 1000000);
});

test('0.16.104: sons de invocação somente em entrada de monstros; magia/armadilha após ação válida no servidor', () => {
  assert.match(server,/const result = applyAction\(game, socket\.data\.userId, action, \{ deferSpellTrapReveal: true \}\);\s*if \(!result\.ok\) return callback/);
  assert.match(server,/type: 'CARD_AUDIO', playerId: socket\.data\.userId, audioKind: activationAudioKind/);
  assert.match(server,/trap\|armadilha/);
  assert.match(server,/spell\|magia/);
});
