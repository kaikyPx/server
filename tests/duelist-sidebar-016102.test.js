'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const route = read('src/routes/duel-lobby.routes.js');

test('0.16.102: o SQL agrega apenas partidas válidas, de ambos os modos, sem mudar as estatísticas ranqueadas', () => {
  assert.match(route, /router\.use\(requireAuth\)/);
  assert.match(route, /winner_id IN \(player1_id, player2_id\)/);
  assert.match(route, /status='finished' AND winner_id IS NOT NULL/);
  assert.match(route, /overallStats: \{/);
  assert.match(route, /rankedStats: \{/);
  assert.match(route, /Cache-Control', 'private, no-store'/);
});

test('0.16.102: resposta real soma os resultados PvP e os bots ranqueados já registrados', async () => {
  const handlers = {};
  const calls = [];
  const pool = { async execute(sql, params) {
    calls.push({sql, params});
    if (sql.includes('ORDER BY d.finished_at DESC, d.id DESC LIMIT 6')) return [[]];
    if (sql.includes('WHERE ranked=TRUE')) return [[{ games: 3, wins: 2, losses: 1 }]];
    if (sql.includes('winner_id IN (player1_id, player2_id)')) return [[{ games: 7, wins: 5, losses: 2 }]];
    if (sql.includes('FROM ranked_bot_matches') && sql.includes('COUNT(*)')) return [[{ games: 2, wins: 1, losses: 1 }]];
    if (sql.includes('FROM ranked_bot_matches') && sql.includes('history_id')) return [[]];
    throw new Error('Consulta SQL inesperada');
  }};
  const router = { use() {}, get(path, handler) { handlers[path] = handler; }};
  const context = vm.createContext({
    module: { exports: {} }, exports: {},
    require(name) {
      if (name === 'express') return { Router() { return router; }};
      if (name === '../config/database') return { pool };
      if (name === '../middleware/auth') return { requireAuth() {} };
      if (name === '../game/duel-lobby-summary') return { serializeRecentDuel: row => row };
      throw new Error(`Importação inesperada ${name}`);
    }
  });
  vm.runInContext(route, context, { filename: 'duel-lobby.routes.js' });
  assert.equal(typeof handlers['/overview'], 'function');
  let response;
  const headers = {};
  await handlers['/overview']({ user: { id: 13 } }, {
    setHeader(key, value) { headers[key] = value; },
    json(value) { response = value; }
  }, error => { throw error; });
  assert.deepEqual(JSON.parse(JSON.stringify(response.overallStats)), { games: 9, wins: 6, losses: 3 });
  assert.deepEqual(JSON.parse(JSON.stringify(response.rankedStats)), { games: 5, wins: 3, losses: 2 });
  assert.equal(headers['Cache-Control'], 'private, no-store');
  assert.equal(calls.length, 5);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2].params)), [13,13,13,13]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[3].params)), [13]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[4].params)), [13,6]);
  assert.ok(!('email' in response));
});
