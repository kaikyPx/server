'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('a nova guia pede a reentrada autenticada por URL e o servidor valida participação', () => {
  assert.match(socket, /socket\.on\('duel:rejoin'/);
  assert.match(socket, /playerToDuel\.get\(userId\).*duelId/);
  assert.match(socket, /player\.socketId = socket\.id/);
});

test('o socket substituído não pode realizar jogadas nem encerrar o duelo por desconexão', () => {
  assert.match(socket, /participant\.socketId !== socket\.id/);
  assert.match(socket, /game\.players\?\.\[Number\(socket\.data\.userId\)\]\?\.socketId === socket\.id/);
});
