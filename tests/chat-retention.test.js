'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { latestCutoff, purgeBefore, createChatRetention } = require('../src/services/chat-retention.service');
const realtime = require('../src/services/chat-realtime.service');
const tables = ['game_global_chat_messages', 'game_private_chat_messages', 'clan_chat_messages'];
const cutoff = Date.parse('2026-11-29T06:00:00Z');

test('03h Brasília: corte diário correto antes, durante e depois da virada', () => {
  assert.equal(latestCutoff(cutoff - 1), cutoff - 86400000);
  assert.equal(latestCutoff(cutoff), cutoff);
  assert.equal(latestCutoff(cutoff + 43199999), cutoff);
  assert.equal(latestCutoff(cutoff + 86400000), cutoff + 86400000);
  assert.equal(latestCutoff(Date.parse('2027-01-01T02:00:00Z')), Date.parse('2026-12-31T06:00:00Z'));
});

test('apaga somente mensagens antigas dos três chats, preservando as novas e anúncios', async () => {
  const rows = Object.fromEntries([...tables, 'game_chat_announcements', 'clan_announcements', 'game_clan_invites'].map(t => [t, [cutoff - 1000, cutoff, cutoff + 1000]]));
  const calls = [];
  const db = { execute: async (sql, params) => {
    const match = /^DELETE FROM (\w+) WHERE created_at < FROM_UNIXTIME\(\?\) ORDER BY id LIMIT 1000$/.exec(sql);
    assert.ok(match); assert.ok(tables.includes(match[1])); assert.deepEqual(params, [cutoff / 1000]);
    calls.push(match[1]); const data = rows[match[1]];
    rows[match[1]] = data.filter(t => t >= params[0] * 1000);
    return [{ affectedRows: data.length - rows[match[1]].length }];
  } };
  assert.deepEqual(await purgeBefore(db, cutoff), { complete: true, deleted: 3 });
  assert.deepEqual(calls, tables);
  for (const t of tables) assert.deepEqual(rows[t], [cutoff, cutoff + 1000]);
  for (const t of ['game_chat_announcements', 'clan_announcements', 'game_clan_invites']) assert.equal(rows[t].length, 3);
  assert.deepEqual(await purgeBefore(db, cutoff), { complete: true, deleted: 0 });
});

test('recuperação após reinício, sem repetir SQL a cada verificação; próximo dia executa novamente', async () => {
  let now = cutoff + 8 * 3600000, calls = 0, notices = 0;
  const tick = createChatRetention({ db: { execute: async () => { calls++; return [{ affectedRows: 0 }]; } }, now: () => now, notify: () => notices++ });
  assert.equal(await tick(), true); assert.equal(calls, 3); assert.equal(notices, 1);
  now += 30000; assert.equal(await tick(), false); assert.equal(calls, 3);
  now = cutoff + 86400000; assert.equal(await tick(), true); assert.equal(calls, 6); assert.equal(notices, 2);
});

test('falha do banco é recuperada na próxima verificação, sem aviso prematuro', async () => {
  let fail = true, errors = 0, notices = 0;
  const tick = createChatRetention({ db: { execute: async () => { if (fail) throw new Error('offline'); return [{ affectedRows: 0 }]; } }, now: () => cutoff, onError: () => errors++, notify: () => notices++ });
  assert.equal(await tick(), false); assert.equal(errors, 1); assert.equal(notices, 0);
  fail = false; assert.equal(await tick(), true); assert.equal(notices, 1);
});

test('lotes limitados e retomada quando existe um volume grande de mensagens', async () => {
  let remaining = 10001, notices = 0, calls = 0;
  const tick = createChatRetention({ db: { execute: async sql => { calls++; const n = sql.includes(tables[0]) ? Math.min(remaining, 1000) : 0; remaining -= n; return [{ affectedRows: n }]; } }, now: () => cutoff, notify: () => notices++ });
  assert.equal(await tick(), false); assert.equal(remaining, 1); assert.equal(calls, 12); assert.equal(notices, 0);
  assert.equal(await tick(), true); assert.equal(remaining, 0); assert.equal(notices, 1);
});

test('não permite duas execuções simultâneas', async () => {
  let release, calls = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const tick = createChatRetention({ db: { execute: async () => { calls++; await gate; return [{ affectedRows: 0 }]; } }, now: () => cutoff });
  const active = tick(); assert.equal(await tick(), false); assert.equal(calls, 1); release(); assert.equal(await active, true);
});

test('corte inválido não executa SQL', async () => {
  await assert.rejects(purgeBefore({ execute: () => assert.fail('SQL não permitido') }, cutoff + 1), /Invalid chat cutoff/);
});

test('invalidação silenciosa usa somente room autenticada e payload vazio', () => {
  const calls = [];
  const io = { to: rooms => ({ emit: (event, payload) => calls.push({ rooms, event, payload }) }) };
  assert.equal(realtime.notifyHistoryChanged(io), true);
  assert.deepEqual(calls, [{ rooms: ['chat:global'], event: 'chat:history:changed', payload: {} }]);
});
