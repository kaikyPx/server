'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const { createInitialRound, DEFAULT_TOURNAMENT_PRIZES, shouldResolveNoShow } = require('../src/game/tournament-bracket');

test('chave MD1 sorteada cobre cada inscrito exatamente uma vez e distribui byes sem alterar o elenco', () => {
  let seed = 20261027;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  for (const count of [4, 5, 6, 7, 8, 9, 12, 16, 24, 32, 64]) {
    const players = Array.from({ length: count }, (_, index) => index + 1);
    const bracket = createInitialRound(players, random);
    assert.equal(bracket.matches.length, bracket.bracketSize / 2, `quantidade de confrontos para ${count}`);
    assert.equal(bracket.byeCount, bracket.bracketSize - count, `byes para ${count}`);
    const slots = bracket.matches.flatMap(match => [match.player1Id, match.player2Id]).filter(id => id != null).sort((a, b) => a - b);
    assert.deepEqual(slots, players, `cada jogador deve entrar exatamente uma vez para ${count}`);
    assert.equal(bracket.matches.filter(match => match.isBye).length, bracket.byeCount);
    assert.equal(new Set(Object.values(bracket.seeds)).size, count);
  }
});

test('torneios não iniciam com menos de quatro jogadores e nunca passam de 64', () => {
  assert.throws(() => createInitialRound([1, 2, 3]), /pelo menos 4 jogadores/);
  assert.throws(() => createInitialRound(Array.from({ length: 65 }, (_, i) => i + 1)), /no máximo 64/);
  assert.throws(() => createInitialRound([1, 1, 2, 3]), /pelo menos 4 jogadores/);
});

test('premiações do pódio concedem chips exclusivamente aos três primeiros lugares', () => {
  assert.deepEqual(DEFAULT_TOURNAMENT_PRIZES, [
    { placement: 1, coins: 1000, chips: 25 },
    { placement: 2, coins: 600, chips: 15 },
    { placement: 3, coins: 300, chips: 10 }
  ]);
});

test('política de W.O. não desclassifica jogador conectado mas ocupado em outro duelo', () => {
  assert.equal(shouldResolveNoShow(119_999, [], [], false), false, 'a tolerância ainda não expirou');
  assert.equal(shouldResolveNoShow(180_000, [], [], false), true, 'ninguém está conectado');
  assert.equal(shouldResolveNoShow(180_000, [7], [7], false), true, 'um jogador está online e livre');
  assert.equal(shouldResolveNoShow(180_000, [7], [], false), false, 'o jogador está online mas ocupado');
  assert.equal(shouldResolveNoShow(180_000, [7, 8], [7], false), false, 'os dois estão online, um está ocupado');
  assert.equal(shouldResolveNoShow(180_000, [7], [7], true), false, 'erros permanentes exigem correção, não W.O.');
});

test('a migração cria as tabelas de torneio e liga o duelo real à partida da chave', () => {
  const migration = read('database/migrations/010_tournaments.sql');
  const schema = read('database/schema.sql');
  for (const table of ['tournaments', 'tournament_participants', 'tournament_matches', 'tournament_prizes']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.match(migration, /ALTER TABLE duels ADD COLUMN tournament_match_id/);
  assert.match(schema, /tournament_match_id BIGINT UNSIGNED NULL/);
});

test('API exige sessão, limita criação ao admin e permite inscrição, troca de deck e acompanhamento', () => {
  const routes = read('src/routes/tournaments.routes.js');
  const service = read('src/services/tournament.service.js');
  assert.match(routes, /router\.use\(requireAuth\)/);
  assert.match(routes, /router\.post\('\/',/);
  assert.match(routes, /router\.post\('\/:id\/register'/);
  assert.match(routes, /router\.delete\('\/:id\/register'/);
  assert.match(routes, /router\.patch\('\/:id\/deck'/);
  assert.match(routes, /res\.status\(403\)/);
  assert.match(read('src/routes/admin.routes.js'), /router\.post\('\/tournaments'/);
  assert.match(service, /status='scheduled'/);
  assert.match(service, /UPDATE tournaments SET status='completed'/);
});

test('duelos de torneio são MD1 não ranqueados e o resultado só libera progressão/premiação pelo servidor', () => {
  const sockets = read('src/sockets/duel.socket.js');
  const rewards = read('src/game/match-rewards.js');
  assert.match(sockets, /ranked: false/);
  assert.match(sockets, /tournamentMatchId: Number\(match\.id\)/);
  assert.match(sockets, /tournament:duel-progress/);
  assert.match(sockets, /applyTournamentMatchResult\(connection/);
  assert.match(rewards, /function tournamentChipsForMatch\(_ranked, _won\)\s*\{\s*return 0;/);
});
