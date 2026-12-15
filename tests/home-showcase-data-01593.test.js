'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const base = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(base, file), 'utf8');

function homeHarness({ failClans = false } = {}) {
  const queries = [];
  const pool = { execute: async (sql, params = []) => {
    queries.push({ sql, params });
    if (sql.includes('FROM cards WHERE is_in_game=TRUE')) return [Array.from({ length: 600 }, (_, i) => ({ id: i + 1, name: `Carta ${i + 1}` }))];
    if (sql.includes('FROM decks d')) return [[
      { id: 9, name: 'Meu deck Yugi', is_active: 1, main_count: 40, extra_count: 2 },
      { id: 7, name: 'Kaiba', is_active: 0, main_count: 35, extra_count: 0 }
    ]];
    if (sql.includes('FROM clans c')) {
      if (failClans) throw Error('clans sem conexão');
      return [[{ id: 5, name: 'Falcões', tag: 'FLC', emblem: '✦', logo_url: '/uploads/clan-logos/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', rating_points: 999, member_count: 3 }]];
    }
    if (sql.includes('FROM clan_members cm WHERE cm.user_id=')) return [[{ id: 5 }]];
    throw Error('Consulta inesperada: ' + sql);
  } };
  const routes = {};
  const router = { use() {}, get(name, handler) { routes[name] = handler; } };
  const modules = {
    express: { Router: () => router },
    '../config/database': { pool },
    '../middleware/auth': { requireAuth() {} },
    './daily-news.routes': { player: function dailyNewsPlayer() {} },
    '../game/banlist': { getPublicBanlist: () => ({ format: 'clássico', entries: [] }), getCardBanlistInfo: () => ({ status: 'unlimited', maxCopies: 3 }) },
    '../game/homepage-content': { HOME_NEWS: [], HOME_ROADMAP: [] },
    '../services/shop.service': { listPacks: async () => [{ id: 10, slug: 'lob', name: 'LOB', priceCoins: 3000, cardsPerPack: 5, rarityGroups: [] }] },
    '../services/tournament.service': { listTournaments: async () => [{ id: 4, title: 'Torneio Finalizado', status: 'completed', startsAt: '2026-10-01', participants: 6, maxPlayers: 8 }] },
    '../../package.json': { version: '0.16.14' },
    '../services/site-content.service': { listSiteContent: async () => [] },
    '../services/home-banners.service': { listHomeBanners: async () => [] },
    '../services/admin-banlist.service': { ensureAdminBanlist: async () => {} }
  };
  const source = read('src/routes/home.routes.js');
  vm.runInNewContext(source, { module: { exports: {} }, require(name) { if (!(name in modules)) throw Error(name); return modules[name]; }, console, Date, Number, String, Promise }, { filename: 'home.routes.js' });
  return { routes, queries };
}

async function getOverview(harness) {
  let response; let error;
  await harness.routes['/overview']({ user: { id: 47 } }, {
    setHeader() {}, json(value) { response = value; return value; }
  }, err => { error = err; });
  if (error) throw error;
  return response;
}

test('01593: vitrine da Home entrega dados próprios de decks, clãs, torneios e boosters, sem exemplos fictícios', async () => {
  const h = homeHarness();
  const data = await getOverview(h);
  assert.equal(Object.hasOwn(data, 'version'), false, 'home pública não deve expor versão interna');
  assert.equal(data.stats.activeCards, 600);
  assert.deepEqual(Array.from(data.decks, d => d.id), [9, 7]);
  assert.equal(data.decks[0].isActive, true);
  assert.equal(data.decks[0].mainCount, 40);
  assert.equal(data.clans.mineId, 5);
  assert.equal(data.clans.top[0].ratingPoints, 999);
  assert.equal(data.clans.top[0].logoUrl, '/uploads/clan-logos/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png');
  assert.equal(data.tournaments[0].status, 'completed');
  assert.equal(data.packs[0].priceCoins, 3000);
  assert(h.queries.some(q => q.params[0] === 47 && q.sql.includes('d.user_id=?')));
  assert(h.queries.some(q => q.params[0] === 47 && q.sql.includes('cm.user_id=?')));
  assert(h.queries.some(q => q.sql.includes('ORDER BY c.rating_points DESC')));
});

test('01593: falha em consulta opcional de clãs não derruba a Home nem os decks', async () => {
  const response = await getOverview(homeHarness({ failClans: true }));
  assert.equal(response.clans.mineId, null);
  assert.equal(response.clans.top.length, 0);
  assert.equal(response.decks.length, 2);
  assert.equal(response.packs.length, 1);
});
