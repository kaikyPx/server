'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.resolve(__dirname, '../src/services/shop-featured.service.js'), 'utf8');
function harness(allowedIds=[101,202,303]) {
  const sql = [], writes = [];
  const connection={
    async beginTransaction(){writes.push('begin');},
    async execute(statement, args=[]){sql.push(statement);
      if(statement.includes('SELECT id FROM cards')) return [[...allowedIds.filter(id=>args.includes(id)).map(id=>({id}))]];
      if(statement.startsWith('DELETE')) writes.push('clear');
      if(statement.startsWith('INSERT')) writes.push(['add',...args]);
      return [{affectedRows:1}];
    },
    async commit(){writes.push('commit');},async rollback(){writes.push('rollback');},release(){writes.push('release');}
  };
  const pool={async execute(statement){sql.push(statement);return [[]];},async getConnection(){return connection;}};
  const module={exports:{}};
  vm.runInNewContext(source,{module,require(name){assert.equal(name,'../config/database');return {pool};}});
  return {service:module.exports,sql,writes};
}
test('curadoria grava ordem enviada e encerra transação com commit',async()=>{
  const {service,writes}=harness();await service.replaceShopFeatured([202,101],99);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)),['begin','clear',['add',202,0,99],['add',101,1,99],'commit','release']);
});
test('curadoria rejeita IDs duplicados sem abrir transação',async()=>{
  const {service,writes}=harness();
  await assert.rejects(service.replaceShopFeatured([101,101],99),e=>e.status===400);
  assert.equal(writes.length,0);
});
test('curadoria não modifica lista se houver cartão bloqueado ou inexistente',async()=>{
  const {service,writes}=harness([101]);
  await assert.rejects(service.replaceShopFeatured([101,202],99),e=>e.status===400);
  assert.deepEqual(JSON.parse(JSON.stringify(writes)),['begin','rollback','release']);
});
