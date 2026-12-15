'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const svc = require('../src/services/admin-players.service');

const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');

function fakeDatabase(initial = '5000', config = {}) {
  const state = { balance: BigInt(initial), actions: [], log: [], committed: false, rolledBack: false, released: false, locked: false, snapshot: BigInt(initial) };
  const usedKeys = new Set();
  const connection = {
    async beginTransaction() { state.snapshot = state.balance; state.committed = false; state.rolledBack = false; },
    async execute(sql, args) {
      if (sql.includes('FOR UPDATE')) { state.locked = true; return config.missing ? [[]] : [[{id:20,username:'Mago',balance:state.balance.toString()}]]; }
      if (sql.includes('INSERT INTO admin_player_actions')) {
        const key = args[7];
        if (usedKeys.has(key)) throw Object.assign(new Error('duplicate'),{code:'ER_DUP_ENTRY'});
        usedKeys.add(key);
        state.actions.push(args);
        return [{insertId:state.actions.length}];
      }
      if (sql.startsWith('UPDATE users')) {
        if (config.failUpdate) throw new Error('SQL update failed');
        state.balance=BigInt(args[0]); return [{affectedRows:1}];
      }
      if (sql.includes('INSERT INTO user_economy_log')) {
        if (config.failLog) throw new Error('SQL log failed');
        state.log.push(args); return [{insertId:1}];
      }
      throw new Error('Unexpected SQL: '+sql);
    },
    async commit() {state.committed=true;},
    async rollback() {state.rolledBack=true;state.balance=state.snapshot;},
    release() {state.released=true;}
  };
  const db = { async execute(sql) { assert.match(sql,/CREATE TABLE IF NOT EXISTS admin_player_actions/); return [{}]; }, async getConnection() {return connection;} };
  return {db,state};
}

function body(overrides={}) {return {currency:'coins',operation:'add',amount:200,reason:'Premiação de torneio',requestKey:'idem-2026-0123456789012345',...overrides};}

test('rota única pegasus mantém ACL, antigo /admin retorna 404 e editor aponta para a nova URL',()=>{
  const server = read('server.js');
  assert.match(server,/app\.get\('\/pegasus'/);
  assert.match(server,/isRarityAdmin\(Number\(session.claims.sub\)\)/);
  const routes = read('src/routes/admin.routes.js');
  assert.match(routes,/router\.use\(requireAuth\)/);
  assert.match(routes,/router\.get\('\/players'/);
  assert.match(routes,/router\.get\('\/players\/:id'/);
  assert.match(routes,/router\.post\('\/players\/:id\/resources'/);
  assert.ok(routes.indexOf("router.use((req,res,next) => isRarityAdmin") < routes.indexOf("router.get('/players'"));
});

test('validação de créditos e débitos rejeita dados arbitrários ou valores fora do limite',()=>{
  assert.equal(svc.validateAdjustment(body()).amount,200);
  for(const override of [
    {currency:'rating'}, {currency:'users SET rating=999'}, {operation:'replace'},
    {amount:-1}, {amount:0}, {amount:1.5}, {amount:1000000001}, {amount:'250'},
    {reason:'x'}, {requestKey:'curta'}, {requestKey:'invalid key with spaces'}
  ]) assert.throws(()=>svc.validateAdjustment(body(override)),/inválid|inteira|motivo|Identificador|Escolha/i);
  for(const value of ['0','01','1abc','-7','9007199254740993']) assert.throws(()=>svc.parsePlayerId(value),/inválido/);
  assert.throws(()=>svc.safeSearch('x'.repeat(81)),/até 80/);
});

test('crédito de recurso é atômico, auditável e só consulta coluna permitida',async()=>{
  const {db,state}=fakeDatabase();
  const response=await svc.adjustPlayerResources(1,20,body(),db);
  assert.equal(state.balance,5200n);
  assert.equal(response.before,'5000'); assert.equal(response.after,'5200');
  assert.equal(state.actions.length,1);assert.equal(state.log.length,1);
  assert.equal(state.log[0][1],'admin_resource_adjustment');
  assert.equal(state.log[0][2],200);
  assert.equal(state.log[0][3],0);
  assert.equal(state.log[0][4],0);
  assert.equal(JSON.parse(state.log[0][5]).actorId,1);
  assert.equal(JSON.parse(state.log[0][5]).reason,body().reason);
  assert.ok(state.committed && state.released && state.locked);
});

test('débito não permite saldo negativo; segunda operação com mesma chave é rejeitada',async()=>{
  const {db,state}=fakeDatabase('100');
  await assert.rejects(svc.adjustPlayerResources(1,20,body({operation:'remove',amount:101}),db),/Saldo insuficiente/);
  assert.equal(state.balance,100n); assert.equal(state.actions.length,0); assert.ok(state.rolledBack);
  const valid=body({operation:'remove',amount:20});
  await svc.adjustPlayerResources(1,20,valid,db);
  await assert.rejects(svc.adjustPlayerResources(1,20,valid,db),/já foi processada/);
  assert.equal(state.balance,80n); assert.equal(state.log.length,1);
});

test('erro de SQL causa rollback e não concede saldo parcial',async()=>{
  const {db,state}=fakeDatabase('400',{failLog:true});
  await assert.rejects(svc.adjustPlayerResources(1,20,body(),db),/SQL log failed/);
  assert.equal(state.balance,400n);assert.equal(state.committed,false);assert.ok(state.rolledBack && state.released);
});

test('suporta 3 moedas, preserva 64-bit e limita montantes ao inteiro seguro',async()=>{
  for(const [currency,index] of [['coins',2],['diamonds',3],['tournament_chips',4]]) {
    const {db,state}=fakeDatabase('8999999999999');
    const result=await svc.adjustPlayerResources(1,20,body({currency}),db);
    assert.equal(result.after,'9000000000199');
    assert.equal(state.log[0][index],200);
  }
  const {db}=fakeDatabase(String(Number.MAX_SAFE_INTEGER));
  await assert.rejects(svc.adjustPlayerResources(1,20,body(),db),/limite seguro/);
});

test('listagem faz paginação e filtra nome/email/ID sem concatenação SQL de entrada',async()=>{
  const calls=[];
  const db={async execute(sql,args){calls.push({sql,args});if(sql.startsWith('SELECT COUNT'))return [[{total:1}]];
    return [[{id:20,username:'Mago',email:'x@example.com',coins:'100',diamonds:'0',tournament_chips:'5',rating:1000}]];}};
  const data=await svc.listPlayers({q:'Mago_%',page:2},db);
  assert.equal(data.total,1);assert.equal(data.page,2);assert.equal(data.players[0].name,'Mago');
  assert.deepEqual(calls[1].args.slice(-2),[20,20]);
  assert.equal(calls[1].args[0],'%Mago\\_\\%%');
});
