'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

// Test the real route with isolated providers to avoid requiring a running VPS/MySQL.
const handlers = new Map();
const requested = [];
let seasonList = [
  { id: 8, title: 'Dragões', status: 'active' },
  { id: 7, title: 'Eclipse', status: 'finished' }
];
const stubRouter = { get: (uri, fn) => handlers.set(uri, fn) };
const seasons = {
  listSeasons: async () => seasonList,
  generalLeaderboard: async args => { requested.push(args); return {players:[{id:2,generalPoints:150}],standing:{id:1,rank:125,generalPoints:-20},total:125}; },
  seasonLeaderboard: async (id, { limit }) => {
    requested.push({ id, limit });
    return { season: seasonList.find(s => s.id === id), total: 2,
      players: [
        { id: 2, rank: 1, username: 'Branco', rating: 1000, seasonPoints: 210, games: 6, wins: 5, losses: 1, winRate: 83.3 },
        { id: 1, rank: 2, username: 'Ouro', rating: 1900, seasonPoints: 50, games: 2, wins: 1, losses: 1, winRate: 50 }
      ] };
  }
};
const previous = Module._load;
Module._load = function(request, parent, isMain) {
  if (parent?.filename?.replace(/\\/g,'/').endsWith('/src/routes/ranking.routes.js')) {
    if (request === 'express') return { Router: () => stubRouter };
    if (request === '../services/competitive-seasons-016141.service') return seasons;
  }
  return previous.call(this, request, parent, isMain);
};
try { require('../src/routes/ranking.routes.js'); } finally { Module._load = previous; }
async function invoke(query = {}) {
  let statusCode = 200, payload, error;
  const res = { setHeader() {}, status(n) { statusCode = n; return this; }, json(data) { payload = data; return this; } };
  await handlers.get('/')({ query }, res, e => { error = e; });
  if (error) throw error;
  return { statusCode, payload };
}

test('0.16.142: ranking público usa somente temporada ativa e mantém pontos de temporada', async () => {
  const { statusCode, payload } = await invoke({ limit: '200' });
  assert.equal(statusCode, 200);
  assert.equal(payload.ranking, 'temporada');
  assert.equal(payload.season.id, 8);
  assert.equal(payload.totalPlayers, 2);
  assert.equal(payload.players[0].seasonPoints, 210);
  assert.equal(payload.players[0].rating, 1000); // patente continua independente
  assert.ok(payload.players[0].seasonPoints > payload.players[1].seasonPoints);
  assert.deepEqual(requested.at(-1), { id: 8, limit: 200 });
});

test('0.16.142: temporada encerrada pode ser selecionada sem misturar resultados globais', async () => {
  const { statusCode, payload } = await invoke({ seasonId: '7', limit: '9999' });
  assert.equal(statusCode, 200);
  assert.equal(payload.season.id, 7);
  assert.deepEqual(requested.at(-1), { id: 7, limit: 200 });
});

test('0.16.142: sem temporada não expõe ranking antigo', async () => {
  seasonList = [];
  const result = await invoke();
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.ranking, 'temporada');
  assert.deepEqual(result.payload.players, []);
  assert.equal(result.payload.totalPlayers, 0);
  seasonList = [{ id: 7, title: 'Eclipse', status: 'finished' }];
  const ended = await invoke();
  assert.equal(ended.payload.season.id, 7);
  seasonList = [{ id: 8, title: 'Dragões', status: 'active' }, { id: 7, title: 'Eclipse', status: 'finished' }];
});

test('0.16.142: IDs maliciosos ou desconhecidos são recusados', async () => {
  const previousCount = requested.length;
  assert.equal((await invoke({ seasonId: '7 OR 1=1' })).statusCode, 400);
  assert.equal((await invoke({ seasonId: '5555' })).statusCode, 404);
  assert.equal(requested.length, previousCount);
});

test('0.16.142: somente um ranking na interface e uma fonte no pódio, tabela e hall', () => {
  const seasonService = read('src/services/competitive-seasons-016141.service.js');
  assert.match(seasonService, /ORDER BY seasonPoints DESC/);
  assert.match(seasonService, /s\.season_points AS seasonPoints/);
  assert.match(seasonService, /nickname_color AS nicknameColor/);
});

test('geral é explícito e preserva o padrão sazonal', async()=>{const {payload}=await invoke({seasonId:'general',playerId:'1',limit:'100'});assert.equal(payload.ranking,'geral');assert.equal(payload.season,null);assert.equal(payload.players[0].generalPoints,150);assert.equal(payload.standing.rank,125);assert.equal(payload.totalPlayers,125);assert.deepEqual(requested.at(-1),{limit:100,playerId:1});assert.equal((await invoke({seasonId:'general',playerId:'1 OR 1=1'})).statusCode,400);assert.equal((await invoke()).payload.ranking,'temporada');});
