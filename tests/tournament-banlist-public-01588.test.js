'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const { createTournamentBanlist, publicTournamentBanlist } = require('../src/game/tournament-banlist');
const cards = [
  { id: 1234, name: 'Carta Exemplo', is_in_game: true },
  { id: 1235, name: 'Carta Exemplo (Alternate Art)', is_in_game: true },
  { id: 2345, name: 'Outra Carta', is_in_game: true },
  { id: 61740673, name: 'Imperial Order', is_in_game: true }
];

test('banlist pública agrupa impressões da mesma carta sem esconder restrições', () => {
  const rules = createTournamentBanlist(cards, { mode: 'unlimited', overrides: [
    { cardId: 1235, status: 'limited' }, { cardId: 2345, status: 'semi-limited' }
  ] });
  const published = publicTournamentBanlist(rules);
  assert.equal(published.custom, true);
  assert.equal(published.mode, 'unlimited');
  assert.equal(published.totalCards, 4);
  assert.equal(published.entries.length, 3);
  assert.deepEqual(published.entries.map(entry => entry.status), ['forbidden','limited','semi-limited']);
  assert.equal(published.entries.filter(entry => /Carta Exemplo/.test(entry.name)).length, 1);
  assert.deepEqual(published.entries.map(entry => entry.maxCopies), [0,1,2]);
  assert.ok(!published.entries.some(entry => entry.status === 'unlimited'));
});

test('torneios sem snapshot são marcados como legados para exibir a banlist global', () => {
  assert.deepEqual(publicTournamentBanlist(null), { custom: false, mode: 'legacy', entries: [] });
});
