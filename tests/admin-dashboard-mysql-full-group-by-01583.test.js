'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/routes/admin.routes.js'), 'utf8');

function mockOverviewRoute() {
  const handlers = new Map();
  const queries = [];
  const router = {
    use() { return this; },
    get(path, handler) { handlers.set(`GET ${path}`, handler); return this; },
    post() { return this; },
    put() { return this; },
    delete() { return this; }
  };
  const pool = { async execute(sql, values) {
    queries.push({ sql, values });
    if (/FROM duels\s+WHERE created_at>=UTC_TIMESTAMP\(\)-INTERVAL \? DAY\s+GROUP BY/i.test(sql)) {
      return [[{ day: '2026-11-02', total: 3, finished: 2 }]];
    }
    return [[{}]];
  }};
  const stubs = {
    express: { Router: () => router, raw: () => (_req,_res,next)=>next() },
    '../middleware/auth': { requireAuth() {} },
    '../middleware/admin-origin': { isAllowedAdminWriteOrigin: () => true },
    '../config/database': { pool },
    '../services/card-rarity-admin.service': { isRarityAdmin: () => true },
    '../services/admin-banlist.service': { ensureAdminBanlist: async () => {}, refreshAdminBanlist: async () => {} },
    '../game/banlist': { getCardBanlistInfo() {}, getOriginalCardBanlistInfo() {}, STATUS_META: {} },
    '../services/tournament.service': { createTournament() {}, listPrizeCardOptions() {} },
    '../services/site-content.service': { SITE_PAGES: [], SITE_KINDS: [], listSiteContent() {}, createSiteContent() {}, updateSiteContent() {}, deleteSiteContent() {} },
    '../services/site-poster-upload.service': { storePoster() {}, MAX_POSTER_BYTES: 5242880 },
    '../services/home-banners.service': { listHomeBanners() {}, createHomeBanner() {}, updateHomeBanner() {}, deleteHomeBanner() {} },
    '../services/shop-featured.service': { listShopFeatured() {}, replaceShopFeatured() {} },
    '../services/shop-structures.service': {listStructureDecks() {},writeStructureDeck() {},deleteStructureDeck() {}},
    '../services/game-catalog.service': {ensureGameCatalog() {}},
    '../services/admin-players.service': {listPlayers() {},getPlayerDetail() {},adjustPlayerResources() {}},
    '../services/shop-single-sale.service': {ensureShopSingleSaleControls() {},listAdminSingleCardSales() {},updateSingleCardSale() {}}
  };
  vm.runInNewContext(source, { require(name) {
    if (!stubs[name]) throw new Error(`Unexpected dependency: ${name}`);
    return stubs[name];
  }, module: { exports: {} } }, { filename: 'admin.routes.js' });
  return { handler: handlers.get('GET /overview'), queries };
}

test('dashboard agrupa data pela mesma expressão usada no SELECT (compatível com ONLY_FULL_GROUP_BY)', async () => {
  const {handler, queries} = mockOverviewRoute();
  assert.equal(typeof handler, 'function');
  let payload;
  const res = { json(value) { payload = value; return this; } };
  await handler({ query: { days: '30' } }, res, (error) => { throw error; });
  const trendQuery = queries.find(({sql}) => /SELECT DATE_FORMAT\(created_at/.test(sql));
  assert.ok(trendQuery, 'o dashboard deve consultar a série temporal');
  const sql = trendQuery.sql;
  assert.match(sql, /SELECT DATE_FORMAT\(created_at,'(%Y-%m-%d)'\) AS day/);
  assert.match(sql, /GROUP BY DATE_FORMAT\(created_at,'%Y-%m-%d'\) ORDER BY day ASC/);
  assert.doesNotMatch(sql, /GROUP BY DATE\(created_at\)/);
  assert.deepEqual([...trendQuery.values], [30]);
  assert.equal(payload.periodDays, 30);
  assert.deepEqual(JSON.parse(JSON.stringify(payload.duelTrend)), [{day:'2026-11-02',total:3,finished:2}]);
});

test('dashboard mantém proteção para períodos de consulta inválidos', async () => {
  const {handler, queries} = mockOverviewRoute();
  let statusCode;
  const res = { status(value) { statusCode = value; return this; }, json(value) { return value; } };
  await handler({query:{days:'365'}}, res, (error) => {throw error;});
  assert.equal(statusCode, 400);
  assert.equal(queries.length, 0);
});
