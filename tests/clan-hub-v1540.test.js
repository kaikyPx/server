'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const rules = require('../src/game/clan.rules');
const { normalizeClanChatMessage } = require('../src/game/clan-chat.rules');

function mockRoutes({memberClan = 9, recentAt = null, wallet = 70} = {}) {
  const routes = new Map();
  const calls = [];
  const pool = {
    async execute(sql, args) {
      calls.push({sql, args});
      if (sql.includes('FROM clan_members cm JOIN clans c')) return [memberClan === null ? [] : [{clan_id:memberClan, role:'member'}]];
      if (sql.includes('FROM clan_chat_messages msg')) return [[{id:7,user_id:12,username:'Duelista',avatar_url:null,message:'Olá, clã!',created_at:new Date()}]];
      if (sql.includes('SELECT created_at FROM clan_chat_messages')) return [recentAt === null ? [] : [{created_at:recentAt}]];
      if (sql.includes('INSERT INTO clan_chat_messages')) return [{insertId:8}];
      return [[]];
    },
    async getConnection() {
      const cn = {
        async beginTransaction() {calls.push({sql:'BEGIN'});},
        async commit() {calls.push({sql:'COMMIT'});},
        async rollback() {calls.push({sql:'ROLLBACK'});},
        release() {},
        async execute(sql,args) {
          calls.push({sql,args});
          if (sql.includes('FROM clan_members cm JOIN clans c')) return [memberClan===null?[]:[{clan_id:memberClan,role:'member'}]];
          if (sql.includes('SELECT id FROM clans WHERE')) return [[{id:9}]];
          if (sql.includes('SELECT diamonds FROM users')) return [[{diamonds:wallet}]];
          return [[]];
        }
      };
      return cn;
    }
  };
  const router = {use(){},get(p,h){routes.set(`GET ${p}`,h);},post(p,h){routes.set(`POST ${p}`,h);},patch(p,h){routes.set(`PATCH ${p}`,h);},delete(p,h){routes.set(`DELETE ${p}`,h);}};
  const sandbox = {module:{exports:{}},require(spec) {
    if(spec==='express') return {Router:()=>router, raw:()=>(_req,_res,next)=>next()};
    if(spec==='../config/database') return {pool};
    if(spec==='../middleware/auth') return {requireAuth() {}};
    if(spec==='../middleware/admin-origin') return {isAllowedAdminWriteOrigin:()=>true};
    if(spec==='../services/clan-logo-upload.service') return {MAX_CLAN_LOGO_BYTES:2*1024*1024,storeClanLogo:async()=>'/uploads/clan-logos/test.png'};
    if(spec==='../game/clan.rules') return rules;
    if(spec==='../game/clan-lifecycle.rules') return require('../src/game/clan-lifecycle.rules');
    if(spec==='../game/clan-chat.rules') return {normalizeClanChatMessage};
    if(spec==='../services/chat-realtime.service') return {publishClan:async()=>null};
    throw new Error(`unexpected import ${spec}`);
  },Date,Number,String,Math,JSON,console};
  vm.runInNewContext(read('src/routes/clans.routes.js'), sandbox, {filename:'clans.routes.js'});
  return {routes,calls};
}
async function runHandler(handler, {clanId='9',message='Olá',amount=20,currency='diamonds'} = {}) {
  let body, status=200, error, headers={};
  const req={user:{id:12,username:'Duelista'},params:{id:clanId},query:{},body:{message,amount,currency},app:{get:()=>null}};
  const res={status(n){status=n;return this;},json(x){body=x;return this;},setHeader(k,v){headers[k]=v;return this;}};
  await handler(req,res,e=>{error=e;});
  return {body,status,error,headers};
}

test('chat valida limite, caracteres de controle e preserva texto seguro',()=>{
  assert.equal(normalizeClanChatMessage('  teste   '),'teste');
  assert.equal(normalizeClanChatMessage(''),null);
  assert.equal(normalizeClanChatMessage('x'.repeat(401)),null);
  assert.equal(normalizeClanChatMessage('a\0b'),null);
  assert.equal(normalizeClanChatMessage('🪄'.repeat(400)).length,800);
  assert.equal(normalizeClanChatMessage({message:'x'}),null);
});

test('chat só permite leitura e escrita para membros atuais do mesmo clã',async()=>{
  const outside=mockRoutes({memberClan:10});
  const denied=await runHandler(outside.routes.get('GET /:id/chat'));
  assert.equal(denied.error?.status,403);
  const deniedWrite=await runHandler(outside.routes.get('POST /:id/chat'));
  assert.equal(deniedWrite.error?.status,403);
  assert.ok(!outside.calls.some(c=>c.sql.includes('INSERT INTO clan_chat_messages')));
  const inside=mockRoutes();
  const readResult=await runHandler(inside.routes.get('GET /:id/chat'));
  assert.equal(readResult.body.messages[0].message,'Olá, clã!');
  assert.equal(readResult.headers['Cache-Control'],'no-store');
  const written=await runHandler(inside.routes.get('POST /:id/chat'));
  assert.equal(written.status,201);
  assert.equal(written.body.id,8);
  assert.ok(inside.calls.some(c=>c.sql.includes('INSERT INTO clan_chat_messages')));
  const flood=mockRoutes({recentAt:new Date()});
  const throttled=await runHandler(flood.routes.get('POST /:id/chat'));
  assert.equal(throttled.error?.status,429);
});

test('doação de Diamantes conserva recursos e exige saldo e associação',async()=>{
  const outsider=mockRoutes({memberClan:10});
  const denied=await runHandler(outsider.routes.get('POST /:id/vault/donate'));
  assert.equal(denied.error?.status,403);
  assert.ok(outsider.calls.some(c=>c.sql==='ROLLBACK'));
  const lowBalance=mockRoutes({wallet:3});
  const low=await runHandler(lowBalance.routes.get('POST /:id/vault/donate'));
  assert.equal(low.error?.status,400);
  assert.ok(!lowBalance.calls.some(c=>c.sql.includes('UPDATE users SET diamonds=diamonds-')));
  const ok=mockRoutes({wallet:70});
  const result=await runHandler(ok.routes.get('POST /:id/vault/donate'));
  assert.equal(result.body.ok,true);
  assert.ok(ok.calls.some(c=>c.sql.includes('UPDATE users SET diamonds=diamonds-?')));
  assert.ok(ok.calls.some(c=>c.sql.includes('UPDATE clans SET diamonds_vault=diamonds_vault+?')));
  assert.ok(ok.calls.some(c=>c.sql==='COMMIT'));
});

test('migração adiciona contador individual, chat privado e Diamantes sem zerar saldos antigos',()=>{
  const sql=read('database/migrations/013_clan_hub_chat_points_diamonds.sql');
  for(const required of ['diamonds_vault','earned_points','CREATE TABLE IF NOT EXISTS clan_chat_messages','idx_clan_chat_recent','member_donation','information_schema.COLUMNS']) assert.ok(sql.includes(required));
  assert.doesNotMatch(sql,/DROP TABLE|TRUNCATE TABLE|DELETE FROM clan_members/i);
  const duel=read('src/sockets/duel.socket.js');
  assert.match(duel,/UPDATE clans SET rating_points=rating_points\+\?/);
  assert.match(duel,/UPDATE clan_members SET earned_points=earned_points\+\?/);
  const route=read('src/routes/clans.routes.js');
  assert.match(route,/distribute_diamonds/);
  assert.match(route,/diamond_delta/);
  assert.equal(rules.hasPermission('leader','distribute_diamonds'),true);
  assert.equal(rules.hasPermission('vice_leader','distribute_diamonds'),true);
  assert.equal(rules.hasPermission('member','distribute_diamonds'),false);
});
