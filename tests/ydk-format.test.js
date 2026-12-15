'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
// Formato .ydk usado pelo Deck Lab do React; o Node 24 carrega o .ts sem build (remoção de tipos).
const { parseYdkContent, exportDeckToYdk, cardPasscode } = require('../frontend/src/features/decks/utils/ydk.ts');

const one = cardId => ({ cardId, quantity: 1 });

test('exportação YDK serializa Main, Extra e Side na ordem padrão com passcode de 8 dígitos', () => {
  const text = exportDeckToYdk(
    [one(89631139), one(4031928), one(89631139)],
    [one(24094653)],
    [one(55144522)],
  );
  assert.equal(text, '#created by MetaDuel\n#main\n89631139\n04031928\n89631139\n#extra\n24094653\n!side\n55144522\n');
});

test('exportação repete o passcode pela quantidade de cópias', () => {
  const text = exportDeckToYdk([{ cardId: 4031928, quantity: 3 }], [], []);
  assert.deepEqual(text.split('\n').filter(line => /^\d+$/.test(line)), ['04031928', '04031928', '04031928']);
});

test('parser YDK aceita metadados, BOM, quebra CRLF e cópias repetidas', () => {
  const parsed = parseYdkContent('﻿#created by Simulator\r\n#main\r\n0004031928\r\n0004031928\r\n#extra\r\n24094653\r\n!side\r\n55144522\r\n');
  assert.deepEqual(parsed, { main: [4031928, 4031928], extra: [24094653], side: [55144522] });
});

test('parser YDK rejeita linhas inválidas, cartas fora de seção e arquivo sem Main', () => {
  assert.throws(() => parseYdkContent('89631139\n#main\n'), /Linha 1: carta fora de uma seção/);
  assert.throws(() => parseYdkContent('#main\nnot-a-card\n'), /Linha 2: código de carta inválido/);
  assert.throws(() => parseYdkContent('#main\n0\n'), /Linha 2: ID de carta inválido/);
  assert.throws(() => parseYdkContent('#extra\n24094653\n'), /não contém a seção #main/);
  assert.throws(() => parseYdkContent('#main\n'), /não contém cartas/);
});

test('exportação rejeita IDs que não representam códigos válidos', () => {
  assert.equal(cardPasscode(123), '00000123');
  assert.throws(() => cardPasscode(0), /ID inválido/);
  assert.throws(() => cardPasscode('carta'), /ID inválido/);
  assert.throws(() => exportDeckToYdk([one(0)], [], []), /ID inválido/);
});

test('Side Deck pode conter uma carta que normalmente pertence ao Extra Deck', () => {
  const parsed = parseYdkContent('#main\n89631139\n#extra\n24094653\n!side\n24094653\n');
  assert.equal(parsed.side[0], 24094653);
  assert.equal(parsed.extra[0], 24094653);
});

test('exportar e importar preserva o deck', () => {
  const text = exportDeckToYdk([{ cardId: 4031928, quantity: 2 }, one(89631139)], [one(24094653)], []);
  assert.deepEqual(parseYdkContent(text), { main: [4031928, 4031928, 89631139], extra: [24094653], side: [] });
});
