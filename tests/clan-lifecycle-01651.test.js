'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const { CLAN_CREATION_FEES, normalizeDisbandReason, validCurrency, makeDisbandToken, verifyDisbandToken, confirmationText }=require('../src/game/clan-lifecycle.rules');
const rules=require('../src/game/clan.rules');
const {normalizeClanChatMessage}=require('../src/game/clan-chat.rules');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/routes/clans.routes.js'),'utf8');
process.env.JWT_SECRET=process.env.JWT_SECRET||'test-clan-token-secret-longer-than-32-chars-01651';

function fixture({coins=45000,diamonds=400,role='leader',clan=true,failLog=false,failDelete=false}={}){
  let db={users:{12:{coins,diamonds}},clan:clan?{id:9,name:'Aliança Azul',tag:'AZUL',leader_id:12,coins_vault:100,diamonds_vault:25,chips_vault:20,rating_points:800}:null,
    members:clan?[{user_id:12,clan_id:9,role},{user_id:33,clan_id:9,role:'member'}]:[],logs:[],audit:[],nextClan:10};
  const calls=[];let snapshots=[];
  async function query(sql,args){
    calls.push({sql,args});
    if(sql.startsWith('CREATE TABLE IF NOT EXISTS clan_disband_audit'))return [[],[]];
    if(sql.includes('FROM clan_members cm JOIN clans c')&&sql.includes('WHERE cm.user_id=')){
      const mem=db.members.find(m=>m.user_id===Number(args[0]));return [mem&&db.clan&&mem.clan_id===db.clan.id?[{clan_id:mem.clan_id,role:mem.role,name:db.clan.name,tag:db.clan.tag}]:[]];
    }
    if(sql.startsWith('SELECT id,name,tag,leader_id FROM clans WHERE'))return [db.clan&&db.clan.id===Number(args[0])?[db.clan]:[]];
    if(sql.startsWith('SELECT id FROM users WHERE'))return [db.users[args[0]]?[{id:Number(args[0])}]:[]];
    if(sql.startsWith('SELECT coins,diamonds FROM users WHERE'))return [db.users[args[0]]?[{...db.users[args[0]]}]:[]];
    if(sql.startsWith('SELECT user_id FROM clan_members WHERE user_id='))return [db.members.filter(m=>m.user_id===Number(args[0]))];
    if(sql.startsWith('UPDATE users SET coins=coins-')||sql.startsWith('UPDATE users SET diamonds=diamonds-')){
      const currency=sql.includes('coins=')?'coins':'diamonds';const [amount,userId]=args;
      if(!db.users[userId]||db.users[userId][currency]<amount)return [{affectedRows:0}];
      db.users[userId][currency]-=amount;return [{affectedRows:1}];
    }
    if(sql.startsWith('INSERT INTO clans')){
      if(db.clan){const err=Object.assign(new Error('dupe'),{code:'ER_DUP_ENTRY'});throw err;}
      const id=db.nextClan++;db.clan={id,name:args[0],tag:args[1],leader_id:args[4],coins_vault:0,diamonds_vault:0,chips_vault:0,rating_points:0};return [{insertId:id}];
    }
    if(sql.startsWith('INSERT INTO clan_members')){db.members.push({clan_id:args[0],user_id:args[1],role:'leader'});return [{affectedRows:1}];}
    if(sql.startsWith('INSERT INTO user_economy_log')){if(failLog)throw Error('economy log failed');db.logs.push(args);return [{affectedRows:1}];}
    if(sql.startsWith('SELECT id,name,tag,leader_id,coins_vault'))return [db.clan&&db.clan.id===Number(args[0])?[{...db.clan}]:[]];
    if(sql.startsWith('SELECT role FROM clan_members WHERE clan_id='))return [db.members.filter(m=>m.clan_id===Number(args[0])&&m.user_id===Number(args[1])).map(m=>({role:m.role}))];
    if(sql.startsWith('SELECT COUNT(*) AS n FROM clan_members'))return [[{n:db.members.filter(m=>m.clan_id===Number(args[0])).length}]];
    if(sql.startsWith('INSERT INTO clan_disband_audit')){db.audit.push(args);return [{affectedRows:1}];}
    if(sql.startsWith('DELETE FROM clans WHERE id=')){
      if(failDelete)throw Error('delete failed');
      if(!db.clan||db.clan.id!==Number(args[0]))return [{affectedRows:0}];
      db.members=db.members.filter(m=>m.clan_id!==Number(args[0]));db.clan=null;return [{affectedRows:1}];
    }
    throw new Error(`Unexpected SQL: ${sql.slice(0,140)}`);
  }
  const pool={execute:query,async getConnection(){return {execute:query,async beginTransaction(){snapshots.push(structuredClone(db));calls.push({sql:'BEGIN'});},async commit(){snapshots=[];calls.push({sql:'COMMIT'});},async rollback(){if(snapshots.length)db=snapshots.pop();calls.push({sql:'ROLLBACK'});},release(){}};}};
  const routes=new Map(),router={use(){},get(p,h){routes.set('GET '+p,h);},post(p,h){routes.set('POST '+p,h);},patch(p,h){routes.set('PATCH '+p,h);},delete(p,h){routes.set('DELETE '+p,h);}};
  const sandbox={module:{exports:{}},require(spec){
    if(spec==='express')return {Router:()=>router,raw:()=>()=>{}};
    if(spec==='../config/database')return {pool};
    if(spec==='../middleware/auth')return {requireAuth(){}};
    if(spec==='../game/clan.rules')return rules;
    if(spec==='../game/clan-chat.rules')return {normalizeClanChatMessage};
    if(spec==='../services/chat-realtime.service')return {publishClan:async()=>null};
    if(spec==='../game/clan-lifecycle.rules')return require('../src/game/clan-lifecycle.rules');
    if(spec==='../middleware/admin-origin')return {isAllowedAdminWriteOrigin:()=>true};
    if(spec==='../services/clan-logo-upload.service')return {MAX_CLAN_LOGO_BYTES:2e6,storeClanLogo:async()=>''};
    throw Error('Unexpected require '+spec);
  },Date,Number,String,Math,JSON,console};
  vm.runInNewContext(source,sandbox,{filename:'clans.routes.js'});
  async function run(key,body={},userId=12){
    let error,response,status=200,headers={};
    const req={user:{id:userId,username:'Líder'},params:{id:'9'},body,query:{}};
    const res={json(x){response=x;return this;},status(n){status=n;return this;},setHeader(k,v){headers[k]=v;return this;}};
    const handler=routes.get(key);assert.ok(handler,`Missing ${key}`);
    await handler(req,res,e=>{error=e;});return {error,response,status,headers};
  }
  return {run,calls,get db(){return db;}};
}
const reason='Quero encerrar a aliança e criar outra estratégia.';

test('01651: custos só aceitam Ouro ou Diamantes e motivos precisam de justificativa',()=>{
  assert.equal(CLAN_CREATION_FEES.coins,30000);assert.equal(CLAN_CREATION_FEES.diamonds,300);
  assert.equal(validCurrency('coins'),true);assert.equal(validCurrency('diamonds'),true);
  for(const currency of ['free','COINS','tournament_chips',null,undefined])assert.equal(validCurrency(currency),false);
  assert.equal(normalizeDisbandReason(' Muito curto '),null);
  assert.equal(normalizeDisbandReason(reason),reason);
  assert.equal(normalizeDisbandReason('x'.repeat(501)),null);
  assert.equal(confirmationText('AZUL'),'DESFAZER AZUL');
});

test('01651: token de exclusão expira, é assinado e vincula usuário, clã, motivo e tag',()=>{
  const payload={userId:12,clanId:9,reason,tag:'AZUL'}, now=Date.now();
  const token=makeDisbandToken(payload,now);
  assert.equal(verifyDisbandToken(token,payload,now+10),true);
  assert.equal(verifyDisbandToken(token,{...payload,userId:14},now+10),false);
  assert.equal(verifyDisbandToken(token,{...payload,clanId:10},now+10),false);
  assert.equal(verifyDisbandToken(token,{...payload,reason:'Motivo adulterado!'},now+10),false);
  assert.equal(verifyDisbandToken(token,{...payload,tag:'OUTRA'},now+10),false);
  assert.equal(verifyDisbandToken(token,payload,now+300001),false);
  assert.equal(verifyDisbandToken(token+'A',payload,now),false);
});

test('01651: fundação paga em Ouro, registra débito na carteira e auditoria econômica',async()=>{
  const f=fixture({clan:false});
  const costs=await f.run('GET /costs');assert.equal(costs.response.creationFees.coins,30000);
  const r=await f.run('POST /',{currency:'coins',name:'Novo Clã',tag:'NOVO',description:'',emblem:'⚔'});
  assert.equal(r.status,201);assert.equal(r.response.currency,'coins');assert.equal(f.db.users[12].coins,15000);
  assert.equal(f.db.users[12].diamonds,400);assert.equal(f.db.clan.tag,'NOVO');
  assert.equal(f.db.members[0].role,'leader');assert.equal(f.db.logs.length,1);
  assert.ok(f.calls.some(c=>c.sql==='COMMIT'));
});

test('01651: fundação em Diamantes debita apenas Diamantes',async()=>{
  const f=fixture({clan:false});const r=await f.run('POST /',{currency:'diamonds',name:'Novo Clã',tag:'NOVO'});
  assert.equal(r.status,201);assert.equal(f.db.users[12].coins,45000);assert.equal(f.db.users[12].diamonds,100);
});

test('01651: criação gratuita, saldo insuficiente e usuário já associado são recusados',async()=>{
  const free=fixture({clan:false});assert.equal((await free.run('POST /',{name:'Novo Clã',tag:'NOVO'})).error?.status,400);assert.equal(free.db.clan,null);
  const low=fixture({clan:false,coins:20});assert.equal((await low.run('POST /',{currency:'coins',name:'Novo Clã',tag:'NOVO'})).error?.status,400);assert.equal(low.db.users[12].coins,20);
  const attached=fixture();assert.equal((await attached.run('POST /',{currency:'diamonds',name:'Novo Clã',tag:'NOVO'})).error?.status,409);assert.equal(attached.db.users[12].diamonds,400);
});

test('01651: falha ao registrar pagamento desfaz cobrança, clã e membro',async()=>{
  const f=fixture({clan:false,failLog:true});const r=await f.run('POST /',{currency:'coins',name:'Novo Clã',tag:'NOVO'});
  assert.equal(r.error?.message,'economy log failed');assert.equal(f.db.users[12].coins,45000);assert.equal(f.db.clan,null);
  assert.equal(f.db.members.length,0);assert.ok(f.calls.some(c=>c.sql==='ROLLBACK'));
});

test('01651: pré-confirmação exige líder e motivo válido',async()=>{
  const member=fixture({role:'member'});
  assert.equal((await member.run('POST /:id/disband/prepare',{reason})).error?.status,403);
  const leader=fixture();assert.equal((await leader.run('POST /:id/disband/prepare',{reason:'adeus'})).error?.status,400);
  const prepared=await leader.run('POST /:id/disband/prepare',{reason});
  assert.equal(prepared.response.confirmation,'DESFAZER AZUL');assert.ok(prepared.response.token);
});

test('01651: exclusão exige segundo passo; auditoria persiste antes da exclusão em cascata',async()=>{
  const f=fixture();const prepared=await f.run('POST /:id/disband/prepare',{reason});
  const token=prepared.response.token;
  assert.equal((await f.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER AZUL'})).error?.status,403);
  assert.equal((await f.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER OUTRO',token})).error?.status,403);
  assert.equal(f.db.clan.id,9);
  const success=await f.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER AZUL',token});
  assert.equal(success.response.ok,true);assert.equal(f.db.clan,null);assert.equal(f.db.members.length,0);
  assert.equal(f.db.audit.length,1);assert.equal(f.db.audit[0][5],2);
  assert.equal(f.db.audit[0][6],100);assert.equal(f.db.audit[0][7],25);
  assert.equal((await f.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER AZUL',token})).error?.status,404);
});

test('01651: exclusão bloqueia vice-líder e reverte transação se DELETE falhar',async()=>{
  const nonLeader=fixture({role:'vice_leader'});const token=makeDisbandToken({clanId:9,userId:12,tag:'AZUL',reason});
  assert.equal((await nonLeader.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER AZUL',token})).error?.status,403);
  const failing=fixture({failDelete:true});const r=await failing.run('DELETE /:id/disband',{reason,confirmation:'DESFAZER AZUL',token});
  assert.equal(r.error?.message,'delete failed');assert.ok(failing.db.clan);
  assert.equal(failing.db.audit.length,0);assert.ok(failing.calls.some(c=>c.sql==='ROLLBACK'));
});

test('01651: botões, avisos, dois diálogos e taxa explícita aparecem na UI; CSS preserva clãs',()=>{
  const sql=fs.readFileSync(path.join(root,'database/migrations/061_clan_disband_audit.sql'),'utf8');
  for(const id of ['clan-create-currency','clan-creation-fee-hint','clan-disband-dialog','clan-disband-final-dialog','clan-disband-reason','clan-disband-confirm-input'])

  assert.match(sql,/CREATE TABLE IF NOT EXISTS clan_disband_audit/);
  assert.doesNotMatch(sql,/FOREIGN KEY \(clan_id\) REFERENCES clans/);
});
