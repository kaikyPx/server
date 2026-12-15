'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const root = path.join(__dirname, '..');

function loadAuthWithStubs(initialConfig = null, failRead = false) {
  const filename = require.resolve('../src/routes/auth.routes');
  delete require.cache[filename];
  const handlers = new Map();
  const routes = { get(name,...parts){handlers.set('GET '+name,parts.at(-1));}, post(name,...parts){handlers.set('POST '+name,parts.at(-1));}, patch(){}, use(){} };
  const claims = new Set();
  const referrals=[];
  let inserts = 0, grants = 0, commits = 0, rollbacks = 0;
  let insertedArgs;
  const connection = {
    async beginTransaction(){}, async commit(){commits++}, async rollback(){rollbacks++}, release(){},
    async execute(sql,args) {
      if(sql.startsWith('SELECT user_id FROM referral_codes'))return [args[0]==='a'.repeat(32)?[{user_id:7}]:[]];
      if(sql.startsWith('INSERT INTO referral_attributions')){referrals.push(args);return [{affectedRows:1}];}
      if(sql.includes('AS next_id FROM game_system_settings'))return [[]];
      if(sql.startsWith('SELECT int_value FROM game_system_settings'))return [[{int_value:1}]];
      if(sql.startsWith('SELECT setting_key,int_value')) {if(failRead)throw Error('settings offline');return [initialConfig?Object.entries(initialConfig).map(([key,int_value])=>({setting_key:'initial_account_'+key,int_value})):[]];}
      if(sql.startsWith('INSERT INTO users')) {insertedArgs=args;inserts++; return [{insertId:88}];}
      if(sql.startsWith('INSERT INTO user_reward_claims')) {claims.add(args[1]);return [{affectedRows:1}];}
      if(sql.startsWith('SELECT id, username, email'))return [[{id:88,username:'NewHero',email:'hero@example.com',rating:1000,coins:insertedArgs?.[3]??15000,diamonds:insertedArgs?.[4]??0,tournament_chips:insertedArgs?.[5]??0}]];
      if(sql.startsWith('SELECT id FROM users WHERE id'))return [[{id:88}]];
      if(sql.startsWith('SELECT reward_key FROM user_reward_claims'))return [[...claims].filter(key=>args.slice(1).includes(key)).map(reward_key=>({reward_key}))];
      if(sql.startsWith('DELETE FROM user_reward_claims')) {claims.delete(args[1]);return [{affectedRows:1}];}
      return [{affectedRows:1}];
    }
  };
  const pool = {getConnection: async()=>connection,execute: async(sql,args)=>connection.execute(sql,args)};
  const starter = {
    async ensureTemplates(){}, async listTemplates(){return [{slot:1},{slot:2},{slot:3}]},
    async grantStarterToNewUser(conn,userId,slot){
      assert.strictEqual(conn,connection);
      assert.equal(userId,88);
      assert.equal(slot,2);
      grants++;
      claims.add('starter_bundle');
      claims.add('starter_choice_01641');
      return {id:501,name:'Fúria dos Dragões',slot:2};
    }
  };
  const original = Module._load;
  Module._load = function(name,parent){
    if(parent?.filename === filename){
      if(name === 'express')return {Router:()=>routes};
      if(name === 'bcryptjs')return {hash:async()=> 'hashed',compare:async()=>true};
      if(name === '../config/database')return {pool};
      if(name === '../middleware/auth')return {requireAuth:(_req,_res,next)=>next(),signToken:()=> 'test.token',setAuthCookie:()=>{},clearAuthCookie:()=>{}};
      if(name === '../services/starter-decks.service')return starter;
      if(name === '../services/admin-banlist.service')return {ensureAdminBanlist:async()=>{}};
      if(name === '../services/legal-acceptance.service')return {validAcknowledgement:body=>body?.legalAccepted===true&&body?.termsVersion==='2026-12-10'&&body?.privacyVersion==='2026-12-10',ensureSchema:async()=>{},recordAcceptance:async()=>{}};
    }
    return original.apply(this,arguments);
  };
  try { require(filename); } finally { Module._load = original; delete require.cache[filename]; }
  const stats=()=>({inserts,grants,commits,rollbacks,insertedArgs,claims:new Set(claims)});
  return {handlers,stats,referrals};
}
function response(){return {statusCode:200,body:null,headers:{},status(code){this.statusCode=code;return this},set(key,value){this.headers[key]=value;return this},setHeader(key,value){this.headers[key]=value;return this},json(body){this.body=body;return this}}}
async function call(handlers,method,path,body){const res=response();let thrown=null;await handlers.get(`${method} ${path}`)({user:{id:88},body:body||{}},res,error=>{thrown=error}); if(thrown)throw thrown;return res}

test('cadastro separado da escolha: cria conta pendente, confirma uma vez após autenticar',async()=>{
  const mock=loadAuthWithStubs();
  const created=await call(mock.handlers,'POST','/register',{username:'NewHero',email:'hero@example.com',password:'abc123456',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10'});
  assert.equal(created.statusCode,201);
  assert.equal(created.body.starterChoicePending,true);
  assert.equal(created.body.starterDeck,undefined);
  assert.equal(mock.stats().grants,0);
  assert.equal(mock.stats().commits,1);
  assert(mock.stats().claims.has('starter_choice_pending_01642'));
  let status=await call(mock.handlers,'GET','/starter-choice/status');
  assert.equal(status.body.pending,true);
  const invalid=await call(mock.handlers,'POST','/starter-choice',{starterSlot:9});
  assert.equal(invalid.statusCode,400);
  assert.equal(mock.stats().grants,0);
  const chosen=await call(mock.handlers,'POST','/starter-choice',{starterSlot:2});
  assert.equal(chosen.statusCode,201);
  assert.equal(chosen.body.starterDeck.id,501);
  assert.equal(mock.stats().grants,1);
  assert.equal(mock.stats().commits,2);
  assert(!mock.stats().claims.has('starter_choice_pending_01642'));
  status=await call(mock.handlers,'GET','/starter-choice/status');
  assert.equal(status.body.pending,false);
  const duplicate=await call(mock.handlers,'POST','/starter-choice',{starterSlot:2});
  assert.equal(duplicate.statusCode,409);
  assert.equal(mock.stats().grants,1);
  assert.equal(mock.stats().rollbacks,1);
});

test('contas antigas não recebem modal e criação automática não ignora escolha pendente',async()=>{
 const {handlers}=loadAuthWithStubs();
 const old=await call(handlers,'GET','/starter-choice/status');
 assert.equal(old.body.pending,false);
 const route=fs.readFileSync(path.join(root,'src/routes/decks.routes.js'),'utf8');
 assert.match(route,/SELECT reward_key FROM user_reward_claims WHERE user_id=\? AND reward_key IN \(\?,\?\) LIMIT 1/);
 assert.match(route,/starter_choice_pending_01642/);
 assert.match(route,/if\(pendingStarter.length\)return res.status\(409\)/);
 assert.match(route,/if\(pendingClaims.length\)/);
});

test('cadastro por indicação grava vínculo apenas com código válido, na mesma transação',async()=>{const valid={username:'NewHero',email:'hero@example.com',password:'abc123456',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10'};const good=loadAuthWithStubs();const r=await call(good.handlers,'POST','/register',{...valid,referralCode:'a'.repeat(32)});assert.equal(r.statusCode,201);assert.deepEqual(good.referrals,[[88,7]]);assert.equal(good.stats().commits,1);const bad=loadAuthWithStubs();const fail=await call(bad.handlers,'POST','/register',{...valid,referralCode:'b'.repeat(32)});assert.equal(fail.statusCode,400);assert.equal(bad.stats().rollbacks,1);assert.equal(bad.stats().commits,0);});

test('cadastro concede apenas os recursos configurados no servidor, inclusive zero; corpo do cliente não modifica saldo',async()=>{const h=loadAuthWithStubs({coins:0,diamonds:25,chips:4});const r=await call(h.handlers,'POST','/register',{username:'NewHero',email:'hero@example.com',password:'abc123456',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10',coins:999999,diamonds:999999,chips:999999,rating:999999});assert.equal(r.statusCode,201);assert.deepEqual(h.stats().insertedArgs.slice(3),[0,25,4]);assert.equal(r.body.user.coins,0);assert.equal(r.body.user.diamonds,25);assert.equal(r.body.user.tournamentChips,4);assert.equal(h.stats().commits,1);assert(h.stats().claims.has('starter_choice_pending_01642'));});
test('falha na leitura dos valores impede criação parcial da conta',async()=>{const h=loadAuthWithStubs(null,true);await assert.rejects(call(h.handlers,'POST','/register',{username:'NewHero',email:'hero@example.com',password:'abc123456',legalAccepted:true,termsVersion:'2026-12-10',privacyVersion:'2026-12-10'}),/settings offline/);assert.equal(h.stats().inserts,0);assert.equal(h.stats().rollbacks,1);assert.equal(h.stats().commits,0);});
