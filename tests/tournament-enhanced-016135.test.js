'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
function serviceWithPool(pool) {
  const file = path.join(root, 'src/services/tournament.service.js');
  const source = read('src/services/tournament.service.js');
  const module = { exports: {} };
  const requireFake = spec => {
    if (spec === '../config/database') return { pool };
    if (spec === '../game/tournament-bracket') return {
      createInitialRound: () => ({ seeds: {}, roundsCount: 2, bracketSize: 4, matches: [] }),
      DEFAULT_TOURNAMENT_PRIZES: require('../src/game/tournament-bracket').DEFAULT_TOURNAMENT_PRIZES, shouldResolveNoShow: () => false
    };
    if (spec === '../game/banlist') return { validateDeckCardLimits: () => ({ ok: true }) };
    if (spec === '../game/tournament-banlist') return { createTournamentBanlist: () => ({}), validateTournamentDeck: () => ({ ok: true }), publicTournamentBanlist: () => ({}) };
    if (spec === './tournament-banlist.service') return { ensureTournamentBanlist: async () => {}, loadTournamentBanlist: async () => null };
    if (spec === '../game/tournament-attribute') return require('../src/game/tournament-attribute');
    if (spec === 'node:crypto') return require('node:crypto');
    throw Error('Importação inesperada: '+spec);
  };
  vm.runInNewContext(`(function(require,module,exports){ ${source}\n})`, { console, Date, Number, Map, Set, JSON }, { filename: file })(requireFake, module, module.exports);
  return module.exports;
}
function checkinFixture({ status = 'scheduled', required = 1, open = 1, subscribed = true, checked = false } = {}) {
  const queries = [];
  const connection = {
    beginTransaction: async () => queries.push('begin'), commit: async () => queries.push('commit'), rollback: async () => queries.push('rollback'), release: () => {},
    execute: async (sql, values) => {
      queries.push([sql, values]);
      if (sql.includes('FROM tournaments WHERE id=? FOR UPDATE')) return [[{ id: 9, status, checkin_required: required, checkin_open: open }]];
      if (sql.includes('FROM tournament_participants') && sql.includes('FOR UPDATE')) return [subscribed ? [{ deck_id: 22, checked_in_at: checked ? '2026-11-17 21:00:00' : null }] : []];
      if (sql.includes('FROM decks d')) return [[{ id: 22, name: 'Deck', main_count: 40, extra_count: 0, side_count: 0, disabled_count: 0 }]];
      if (sql.includes('FROM deck_cards dc WHERE')) return [[]];
      if (sql.includes('FROM deck_cards dc JOIN cards')) return [[]];
      if (sql.includes('UPDATE tournament_participants SET checked_in_at')) return [{ affectedRows: 1 }];
      throw Error('Consulta inesperada: '+sql);
    }
  };
  return { queries, service: serviceWithPool({ getConnection: async () => connection }) };
}
test('0.16.135: check-in grava uma confirmação única com transação, deck validado e publicação de atualização', async () => {
  const fixture = checkinFixture();
  const updated = [];
  fixture.service.setTournamentBroadcaster(id => updated.push(id));
  const result = await fixture.service.checkInTournament(17, 9);
  assert.equal(result.ok, true);
  assert.equal(result.checkedIn, true);
  assert.equal(fixture.queries.filter(q => Array.isArray(q) && q[0].includes('UPDATE tournament_participants SET checked_in_at')).length, 1);
  assert.deepEqual(updated, [9]);
  assert.ok(fixture.queries.includes('commit'));
});
test('0.16.135: reenvio de check-in confirmado não revalida nem grava duas vezes', async () => {
  const f = checkinFixture({checked:true});
  assert.equal((await f.service.checkInTournament(17,9)).ok, true);
  assert.equal(f.queries.filter(q => Array.isArray(q) && q[0].includes('UPDATE tournament_participants SET checked_in_at')).length,0);
});
for (const [description, opts, pattern] of [
  ['jogador não inscrito', {subscribed:false}, /inscrição/],
  ['fora da janela de 30 minutos', {open:0}, /30 minutos/],
  ['torneio já iniciado', {status:'live'}, /encerrado/],
  ['check-in desativado em torneio antigo', {required:0}, /não exige/]
]) test('0.16.135: recusa '+description, async () => {
  const f = checkinFixture(opts);
  await assert.rejects(() => f.service.checkInTournament(17, 9), pattern);
  assert.ok(f.queries.includes('rollback'));
});
test('0.16.135: migração idempotente preserva eventos antigos e entrega recibo único', () => {
  const sql = read('database/migrations/069_tournament_checkin_rewards_016135.sql');
  const service = read('src/services/tournament.service.js');
  const schema = read('database/schema.sql');
  assert.match(sql,/DEFAULT 0 AFTER min_players/);
  assert.match(sql,/information_schema.COLUMNS/);
  assert.match(sql,/CREATE TABLE IF NOT EXISTS tournament_prize_receipts/);
  assert.match(sql,/PRIMARY KEY\(tournament_id,placement\)/);
  assert.match(schema,/CREATE TABLE IF NOT EXISTS tournament_prize_receipts/);
  assert.match(service,/INSERT IGNORE INTO tournament_prize_receipts/);
  assert.match(service,/if \(Number\(receipt\.affectedRows\) !== 1\) continue/);
  assert.match(service,/await connection\.commit\(\)/);
});
test('0.16.135: apenas confirmados entram na chave, com cancelamento por falta do mínimo', () => {
  const service = read('src/services/tournament.service.js');
  assert.match(service,/participants\.filter\(participant => participant\.checked_in_at != null\)/);
  assert.match(service,/await createBracket\(connection, Number\(row\.id\), eligible\)/);
  assert.match(service,/eligible\.length < Number\(tournament\.min_players\)/);
  assert.match(service,/checked_in_at IS NULL AND status='registered'/);
});
test('0.16.135: painel administrativo, endpoints protegidos e UI de confirmação ao vivo', () => {
  const routes = read('src/routes/tournaments.routes.js');
  assert.match(routes,/router\.use\(requireAuth\)/);
  assert.match(routes,/router\.post\('\/:id\/check-in'/);
  assert.match(read('src/services/tournament.service.js'),/coins > 50000/);
});
for (const invalidPrizes of [
  [{placement:1,coins:-1,chips:25},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}],
  [{placement:1,coins:1000.5,chips:25},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}],
  [{placement:1,coins:50001,chips:25},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}],
  [{placement:1,coins:1000,chips:1001},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}],
  [{placement:2,coins:1000,chips:25},{placement:2,coins:600,chips:15},{placement:3,coins:300,chips:10}]
]) test('0.16.135: Pegasus não permite prêmio inválido nem colocação trocada', async () => {
  const service = serviceWithPool({});
  const payload = { title: 'Copa do Teste', startsAt: new Date(Date.now()+3600000).toISOString(),
    maxPlayers: 16, firstPlaceCardId: 11, secondPlaceCardId: 12, thirdPlaceCardId: 13, prizes: invalidPrizes };
  await assert.rejects(() => service.createTournament(1, payload), /Premiação inválida/);
});
test('0.16.135: scheduler cancela evento com menos de 4 check-ins mesmo tendo inscrições suficientes', async () => {
  const calls = [];
  const members = [
    {user_id:1,deck_id:1,checked_in_at:'2026-11-17 21:00:00'},
    {user_id:2,deck_id:2,checked_in_at:'2026-11-17 21:00:00'},
    {user_id:3,deck_id:3,checked_in_at:'2026-11-17 21:00:00'},
    {user_id:4,deck_id:4,checked_in_at:null},
    {user_id:5,deck_id:5,checked_in_at:null}
  ];
  const connection = {
    beginTransaction: async()=>{},commit:async()=>{},rollback:async()=>{},release:()=>{},
    execute: async(sql,params)=>{
      calls.push([sql,params]);
      if(sql.includes('FROM tournaments WHERE id=? FOR UPDATE'))return [[{id:9,status:'scheduled',min_players:4,max_players:8,checkin_required:1}]];
      if(sql.includes('FROM tournament_participants') && sql.includes('FOR UPDATE'))return [members];
      if(sql.includes("status='no_show'"))return [{affectedRows:2}];
      if(sql.includes("UPDATE tournaments SET status='cancelled'"))return [{affectedRows:1}];
      throw Error('Consulta inesperada: '+sql);
    }
  };
  const pool={getConnection:async()=>connection,execute:async(sql)=>{
    if(sql.includes("WHERE status='scheduled'"))return [[{id:9}]];
    if(sql.includes("tm.status='ready'"))return [[]];
    throw Error('Consulta inesperada no pool: '+sql);
  }};
  const service=serviceWithPool(pool);
  await service.runTournamentScheduler(null,async()=>{});
  assert.equal(calls.filter(([q])=>q.includes("status='cancelled'")).length,1);
  assert.equal(calls.filter(([q])=>q.includes("status='no_show'")).length,1);
  assert.equal(calls.filter(([q])=>q.includes('INSERT INTO tournament_matches')).length,0);
});
