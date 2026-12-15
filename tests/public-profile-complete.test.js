'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { serializeRecentDuel } = require('../src/game/duel-lobby-summary');

function profileEndpoint(fakeExecute) {
  const callbacks = new Map();
  const router = { get(path, fn) { callbacks.set(path, fn); } };
  const fakeRequire = module => {
    if (module === 'express') return { Router: () => router };
    if (module === '../config/database') return { pool: { execute: fakeExecute } };
    if (module === '../game/duel-lobby-summary') return { serializeRecentDuel };
    // Módulo puro (sem banco): o teste usa a implementação real da URL do troféu.
    if (module === '../services/tournament-trophy-url-016155') return require('../src/services/tournament-trophy-url-016155');
    throw new Error(`Import desconhecido: ${module}`);
  };
  const sandbox = { require: fakeRequire, module: { exports: {} } };
  vm.runInNewContext(read('src/routes/profiles.routes.js'), sandbox, { filename: 'profiles.routes.js' });
  assert.equal(sandbox.module.exports, router);
  return callbacks.get('/:id');
}

function respond() {
  const response = { statusCode: 200, headers: {}, payload: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(value) { this.payload = value; return this; }
  };
  return response;
}

test('perfil público devolve estatísticas, coleção resumida, vitrine e últimos duelos sem dados privados', async () => {
  const queries = [];
  const execute = async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes('FROM users WHERE id=?')) return [[{ id: 7, username: 'Duelista_7', avatar_url: '/avatar.png', rating: 1350, created_at: '2026-10-01' }]];
    if (sql.includes('AS ranked_results')) return [[{ games: 2, wins: 1, losses: 1 }]];
    if (sql.includes('COUNT(*) AS total_trophies')) return [[{ total_trophies: 1, gold_count: 1, silver_count: 0, bronze_count: 0 }]];
    if (sql.includes('t.id AS tournament_id')) return [[{ tournament_id: 3, title: 'X', tournament_title: 'Copa', finished_at: '2026-10-30', placement: 1, coins: 100, chips: 20, card_name: 'Monster', prize_card_name: 'Monster' }]];
    if (sql.includes('COUNT(DISTINCT uc.card_id)')) return [[{ unique_cards: 2, total_copies: 5 }]];
    if (sql.includes('FROM user_cards uc JOIN cards c ON c.id=uc.card_id')) return [[{ id: 12, name: 'Blue-Eyes White Dragon', imageUrl: '/cards/12.jpg', quantity: 3 }]];
    if (sql.includes('FROM decks WHERE user_id=?')) return [[{ amount: 2 }]];
    if (sql.includes('FROM cards WHERE is_in_game=TRUE')) return [[{ amount: 200 }]];
    if (sql.includes('FROM ranked_bot_matches')) return [[{ id: 1000000000001, player1Id: 7, winnerId: 0, ranked: 1, resultApplied: 1, ratingChangeP1: 0, finishedAt: '2026-11-01', opponentName: 'IA Kaiba', isBot: 1 }]];
    if (sql.includes('FROM duels d')) return [[
      { id: 4, player1Id: 7, winnerId: 7, ranked: 1, resultApplied: 1,
        ratingChangeP1: 30, ratingChangeP2: -20, finishedAt: '2026-10-31',
        opponentId: 9, opponentName: 'Rival', opponentAvatarUrl: '/avatar9.png' },
      { id: 3, player1Id: 8, winnerId: null, ranked: 0, resultApplied: 0,
        ratingChangeP1: null, ratingChangeP2: null, finishedAt: '2026-10-30',
        opponentId: 8, opponentName: 'Outro', opponentAvatarUrl: null }
    ]];
    throw new Error(`Consulta inesperada: ${sql}`);
  };
  const handler = profileEndpoint(execute);
  const res = respond();
  await handler({ params: { id: '7' } }, res, error => { throw error; });
  assert.equal(res.statusCode, 200);
  const profile = res.payload.profile;
  assert.equal(profile.id, 7);
  assert.equal(profile.rankedStats.games, 2);
  assert.equal(profile.rankedStats.winRate, 50);
  assert.equal(profile.collection.totalCopies, 5);
  assert.equal(profile.collection.uniqueCards, 2);
  assert.equal(profile.collection.catalogTotal, 200);
  assert.equal(profile.collection.decksCount, 2);
  assert.equal(profile.collection.featuredCards.length, 1);
  assert.equal(profile.trophies.length, 1);
  assert.equal(profile.duelHistory.length, 3);
  assert.equal(profile.recentDuels.length, 3);
  assert.equal(profile.recentDuels[0].isBot, true);
  assert.equal(profile.recentDuels[0].opponentId, null);
  assert.equal(profile.recentDuels[0].pointsChange, 0);
  assert.equal(profile.recentDuels[0].result, 'loss');
  assert.equal(profile.recentDuels[1].pointsChange, 30);
  assert.equal(profile.recentDuels[2].pointsChange, null);
  assert.equal(profile.recentDuels[2].result, 'draw');
  for (const forbidden of ['email', 'password_hash', 'coins', 'diamonds', 'tournamentChips', 'wallet', 'ownedDecks', 'deckCards', 'collectionCards']) {
    assert.equal(Object.hasOwn(profile, forbidden), false, `campo exposto: ${forbidden}`);
  }
  assert.match(JSON.stringify(res.payload), /Blue-Eyes White Dragon/);
  assert.equal(queries.every(query => !/\b(?:INSERT|DELETE|UPDATE)\b/i.test(query.sql)), true);
  assert.ok(queries.filter(query => query.sql.includes('FROM duels d')).every(query => query.sql.includes("d.status='finished'")));
  assert.ok(queries.filter(query => query.sql.includes('FROM user_cards')).every(query => query.sql.includes('c.is_in_game=TRUE')));
  assert.equal(res.headers['Cache-Control'], 'public, max-age=30, stale-while-revalidate=60');
});

test('perfil público rejeita identificador inválido sem consultar o banco e retorna 404 para conta inexistente', async () => {
  let count = 0;
  const handler = profileEndpoint(async () => { count++; return [[]]; });
  const invalid = respond();
  await handler({ params: { id: '-1' } }, invalid, error => { throw error; });
  assert.equal(invalid.statusCode, 400);
  assert.equal(count, 0);
  const missing = respond();
  await handler({ params: { id: '321' } }, missing, error => { throw error; });
  assert.equal(missing.statusCode, 404);
  assert.equal(count, 1);
});
