'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { dayKey } = require('../src/game/daily-login-rewards');

function mockDailyRouter(state) {
  const registered = {};
  const router = { use() {}, get(url, fn) { registered[`GET ${url}`] = fn; }, post(url, fn) { registered[`POST ${url}`] = fn; } };
  const fakeExpress = { Router() { return router; } };
  const db = { state };
  const conn = {
    async beginTransaction() { this.snapshot = structuredClone(db.state); },
    async commit() { this.snapshot = null; },
    async rollback() { if (this.snapshot) db.state = structuredClone(this.snapshot); this.snapshot = null; },
    release() {},
    async execute(query, params = []) { return queryResult(db.state, query, params); }
  };
  const pool = { getConnection: async () => conn, execute: async (q, p) => queryResult(db.state, q, p) };
  const original = Module._load;
  Module._load = function(request, parent, main) {
    if (request === 'express') return fakeExpress;
    if (request === '../config/database') return { pool };
    if (request === '../middleware/auth') return { requireAuth(req, _res, next) { next(); } };
    if (request === '../services/shop.service') return { ensureStoreCatalog: async () => {} };
    if (request === '../services/admin-banlist.service') return { ensureAdminBanlist: async () => {} };
    return original.call(this, request, parent, main);
  };
  try { delete require.cache[require.resolve('../src/routes/daily-rewards.routes')]; require('../src/routes/daily-rewards.routes'); }
  finally { Module._load = original; }
  return { registered, db };
}

function queryResult(s, query, params) {
  const sql = query.replace(/\s+/g,' ').toLowerCase();
  if (sql.includes('from users where id=? for update')) return [[{ id: 1 }]];
  if (sql.startsWith('insert ignore into user_daily_login_progress')) {
    if (!s.progress) s.progress = { last_day: 0, lastClaimDate: null, cycles_completed: 0 };
    return [{ affectedRows: 1 }];
  }
  if (sql.includes('from user_daily_login_progress')) return [s.progress ? [{ ...s.progress }] : []];
  if (sql.includes('from game_daily_login_reward_settings')) return [[]];
  if (sql.includes('from card_packs')) return [s.activePack ? [{ id: 11, name: 'Booster Teste', cards_per_pack: 3, cover_image_url: 'https://images.ygoprodeck.com/images/cards/89631139.jpg' }] : []];
  if (sql.includes('from card_pack_cards')) return [[{ card_id: 1234, rarity: 'common', weight: 10, name: 'Carta Teste', image_url: null }]];
  if (sql.startsWith('insert into user_cards')) { s.cards = (s.cards || 0) + 1; return [{ affectedRows: 1 }]; }
  if (sql.startsWith('update users set coins=coins+?')) { s.coins += params[0]; s.diamonds += params[1]; return [{ affectedRows: 1 }]; }
  if (sql.startsWith('update user_daily_login_progress')) {
    s.progress = { last_day: params[0], lastClaimDate: params[1], cycles_completed: s.progress.cycles_completed + params[2] };
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith('insert into user_daily_login_claims')) { s.claims.push(params); return [{ affectedRows: 1 }]; }
  if (sql.startsWith('insert into user_economy_log')) { s.logs.push(params); return [{ affectedRows: 1 }]; }
  if (sql.includes('select coins, diamonds, tournament_chips from users')) return [[{ coins: s.coins, diamonds: s.diamonds, tournament_chips: 0 }]];
  throw new Error(`SQL não simulado: ${sql.slice(0, 130)}`);
}

async function runRoute(handler) {
  const output = { statusCode: 200, payload: null };
  const res = { setHeader() {}, status(code) { output.statusCode = code; return this; }, json(payload) { output.payload = payload; return this; } };
  await handler({ user: { id: 1 }, body: {} }, res, error => { throw error; });
  return output;
}

test('primeiro resgate entrega somente três cartas LOB, e bloqueia um segundo resgate no mesmo dia', async () => {
  const { registered, db } = mockDailyRouter({ coins: 15000, diamonds: 0, progress: null, activePack: true, cards: 0, claims: [], logs: [] });
  const status = await runRoute(registered['GET /status']);
  assert.equal(status.payload.nextDay, 1);
  assert.equal(status.payload.claimedToday, false);
  const result = await runRoute(registered['POST /claim']);
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.claimed.day, 1);
  assert.equal(result.payload.claimed.cards.length, 3);
  assert.equal(result.payload.wallet.coins, 15000);
  assert.equal(result.payload.claimed.coins, 0);
  assert.equal(result.payload.claimed.packId, 11);
  assert.equal(db.state.cards, 3);
  assert.equal(db.state.claims.length, 1);
  assert.equal(db.state.logs.length, 1);
  const repeated = await runRoute(registered['POST /claim']);
  assert.equal(repeated.statusCode, 409);
  assert.equal(repeated.payload.claimedToday, true);
  assert.equal(db.state.coins, 15000);
  assert.equal(db.state.cards, 3);
  assert.equal(db.state.logs.length, 1);
});

test('sétimo dia credita 3000 Ouro e 20 Diamantes sem booster', async () => {
  const { registered, db } = mockDailyRouter({ coins: 900, diamonds: 5, progress: { last_day: 6, lastClaimDate: '2001-01-01', cycles_completed: 0 }, activePack: false, claims: [], logs: [] });
  const result = await runRoute(registered['POST /claim']);
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.claimed.day, 7);
  assert.equal(result.payload.wallet.coins, 3900);
  assert.equal(result.payload.wallet.diamonds, 25);
  assert.equal(db.state.cards || 0, 0);
});

test('trigésimo dia concede apenas o booster TP1, sem Ouro, reiniciando o calendário', async () => {
  const { registered, db } = mockDailyRouter({ coins: 0, diamonds: 0, progress: { last_day: 29, lastClaimDate: '2001-01-01', cycles_completed: 1 }, activePack: true, cards: 0, claims: [], logs: [] });
  const result = await runRoute(registered['POST /claim']);
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.claimed.day, 30);
  assert.equal(result.payload.claimed.packSlug, 'tournament-pack-1st-season');
  assert.equal(result.payload.wallet.coins, 0);
  assert.equal(result.payload.claimed.extraGold, 0);
  assert.equal(result.payload.nextDay, 1);
  assert.equal(db.state.progress.cycles_completed, 2);
  assert.equal(result.payload.claimedToday, true);
});

test('booster inativo impede perda do resgate e não concede saldos parciais', async () => {
  const { registered, db } = mockDailyRouter({ coins: 15000, diamonds: 0, progress: null, activePack: false, cards: 0, claims: [], logs: [] });
  const result = await runRoute(registered['POST /claim']);
  assert.equal(result.statusCode, 409);
  assert.equal(db.state.coins, 15000);
  assert.equal(db.state.cards, 0);
  assert.equal(db.state.claims.length, 0);
  assert.equal(db.state.progress, null);
});

test('sexto dia: prêmio é somente o booster MRD e nenhum Ouro é lançado no saldo ou no log', async () => {
  const { registered, db } = mockDailyRouter({
    coins: 4200, diamonds: 3,
    progress: { last_day: 5, lastClaimDate: '2001-01-01', cycles_completed: 0 },
    activePack: true, cards: 0, claims: [], logs: []
  });
  const result = await runRoute(registered['POST /claim']);
  assert.equal(result.statusCode, 200);
  assert.equal(result.payload.claimed.day, 6);
  assert.equal(result.payload.claimed.packSlug, 'metal-raiders');
  assert.equal(result.payload.claimed.coins, 0);
  assert.equal(result.payload.wallet.coins, 4200);
  assert.equal(result.payload.claimed.cards.length, 3);
  assert.equal(db.state.claims[0][3], 0, 'Ouro creditado no histórico de resgate');
  assert.equal(db.state.logs[0][1], 0, 'Ouro creditado no log econômico');
  assert.equal(result.payload.claimed.packCoverImage, 'https://images.ygoprodeck.com/images/cards/89631139.jpg');
});
