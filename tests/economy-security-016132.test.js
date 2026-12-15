'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const Module=require('node:module');const vm=require('node:vm');
const root=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const orig=Module._load;
Module._load=function(request,parent,isMain){
 if(request==='../config/database' && parent?.filename.endsWith('economy-security-016132.service.js'))return{pool:{}};
 return orig.apply(this,arguments);
};
const economy=require('../src/services/economy-security-016132.service');Module._load=orig;
const mkReq=(key='md_example_12345678901',userId=12)=>({user:{id:userId},headers:{'x-idempotency-key':key},get:h=>h==='X-Idempotency-Key'?key:undefined});
function mockPurchaseStore(){
 const rows=new Map();const statements=[];let audit=[];
 const cn={execute:async(sql,params=[])=>{
  statements.push(sql);
  if(sql.startsWith('INSERT INTO shop_purchase_requests')){
    const key=params[0]+':'+params[1];
    if(rows.has(key))throw Object.assign(new Error('Duplicate'),{code:'ER_DUP_ENTRY',errno:1062});
    rows.set(key,{operation:params[2],request_hash:params[3],response_json:null});return[{affectedRows:1}];
  }
  if(sql.startsWith('SELECT operation,request_hash,response_json'))return [[rows.get(params[0]+':'+params[1])]];
  if(sql.startsWith('UPDATE shop_purchase_requests')){
   const row=rows.get(params[1]+':'+params[2]);if(!row || row.response_json!==null)return[{affectedRows:0}];
   row.response_json=params[0];return[{affectedRows:1}];
  }
  if(sql.startsWith('INSERT INTO economy_audit_entries')){audit.push(params);return[{insertId:audit.length}];}
  throw Error('SQL inesperado: '+sql);
 }};
 return{cn,rows,statements,get audit(){return audit;}};
}
test('0.16.132: tabelas têm chaves únicas para compra, auditoria e consultas do Mercado Pago',()=>{
 const sql=read('database/migrations/068_economy_security_016132.sql');
 for(const item of ['shop_purchase_requests','economy_audit_entries','diamond_payment_checks'])assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS '+item));
 assert.match(sql,/UNIQUE KEY uq_shop_purchase_user_request \(user_id, request_key\)/);
 assert.match(sql,/UNIQUE KEY uq_economy_audit_event \(event_key\)/);
 assert.match(sql,/FOREIGN KEY \(order_id\) REFERENCES diamond_payment_orders/);
});
test('0.16.132: chave inválida é recusada; a identidade da conta e do payload participa da gravação',async()=>{
 assert.throws(()=>economy.requestKey(mkReq('abc')),/Identificador/);
 assert.throws(()=>economy.requestKey(mkReq('a'.repeat(101))),/Identificador/);
 assert.equal(economy.requestKey(mkReq(null)),null);
 assert.notEqual(economy.fingerprint('card:5',{quantity:1}),economy.fingerprint('card:5',{quantity:2}));
 const store=mockPurchaseStore();await economy.reservePurchase(store.cn,mkReq(),'card_buy:5',{quantity:1});
 const row=store.rows.get('12:md_example_12345678901');assert.equal(row.operation,'card_buy:5');assert.match(row.request_hash,/^[a-f0-9]{64}$/);
});
test('0.16.132: reenviar a mesma compra retorna a resposta original sem segunda inserção',async()=>{
 const store=mockPurchaseStore(),req=mkReq(),operation='pack_open:10',body={quantity:10};
 const first=await economy.reservePurchase(store.cn,req,operation,body);
 const response={ok:true,quantity:10,rewards:[{id:1},{id:2}],wallet:{coins:4500}};
 await economy.completePurchase(store.cn,req,first,response);
 const second=await economy.reservePurchase(store.cn,req,operation,body);
 assert.deepEqual(second.replay,response);
 assert.equal(store.statements.filter(s=>s.startsWith('UPDATE shop_purchase_requests')).length,1);
 assert.equal(store.rows.size,1);
});
test('0.16.132: reutilizar chave em outra operação ou valor não replica compras',async()=>{
 const store=mockPurchaseStore(),req=mkReq();
 const original=await economy.reservePurchase(store.cn,req,'card_buy:3',{quantity:1,currency:'gold'});
 await economy.completePurchase(store.cn,req,original,{ok:true,quantity:1});
 await assert.rejects(()=>economy.reservePurchase(store.cn,req,'card_buy:3',{quantity:3,currency:'gold'}),e=>e.status===409);
 await assert.rejects(()=>economy.reservePurchase(store.cn,req,'card_buy:4',{quantity:1,currency:'gold'}),e=>e.status===409);
});
test('0.16.132: tentativa inacabada não é reaprovada silenciosamente',async()=>{
 const store=mockPurchaseStore(),req=mkReq();await economy.reservePurchase(store.cn,req,'structure_buy:yugi',{});
 await assert.rejects(()=>economy.reservePurchase(store.cn,req,'structure_buy:yugi',{}),e=>e.status===409);
});
test('0.16.132: auditoria exige conservação de saldos antes/depois e grava referência única',async()=>{
 const store=mockPurchaseStore();
 const entry={userId:12,eventKey:'SHOP:42',eventType:'single_card_purchase',sourceLogId:42,
  delta:{coins:-2000,diamonds:0},before:{coins:3000,diamonds:15},after:{coins:1000,diamonds:15},details:{cardId:123}};
 await economy.appendAudit(store.cn,entry);assert.equal(store.audit.length,1);
 assert.equal(store.audit[0][4],-2000);assert.equal(store.audit[0][7],3000);assert.equal(store.audit[0][8],1000);
 await assert.rejects(()=>economy.appendAudit(store.cn,{...entry,after:{coins:2000,diamonds:15}}),/divergência/);
 assert.equal(store.audit.length,1);
});
test('0.16.132: falha ao inserir auditoria propaga erro para rollback do COMMIT financeiro',async()=>{
 const cn={execute:async()=>{throw new Error('DB audit indisponível');}};
 await assert.rejects(()=>economy.appendAudit(cn,{userId:1,eventKey:'SHOP:11',eventType:'pack_opening',delta:{coins:-100},before:{coins:100},after:{coins:0}}),/DB audit/);
});
test('0.16.132: histórico do jogador pagina usando somente seu próprio user_id',async()=>{
 const calls=[];const db={execute:async(sql,params)=>{calls.push([sql,params]);return [[{id:20,action_type:'pack_opening',coin_delta:-2500,diamond_delta:0,tournament_chip_delta:0,quantity:5,created_at:'2026-11-17'}]];}};
 const result=await economy.playerHistory(91,{db,before:30,limit:1});
 assert.deepEqual(calls[0][1],[91,30,1]);assert.equal(result.items[0].coins,-2500);assert.equal(result.nextCursor,20);
 await assert.rejects(()=>economy.playerHistory(91,{db,before:'0'}),e=>e.status===400);
});
test('0.16.132: histórico administrativo filtra status, conta e limita paginação',async()=>{
 const queries=[];const db={execute:async(sql,p)=>{queries.push([sql,p]);
  if(sql.includes('FROM diamond_payment_orders o'))return [[{id:1,user_id:91,diamonds:500,amount_cents:2000,status:'refunded',review_required:1}]];
  if(sql.includes('FROM economy_audit_entries'))return [[]];
  if(sql.includes('FROM diamond_payment_orders WHERE'))return [[{orders:1,credited_orders:0,approved_cents:0,reviews:1,pending:0}]];
  return[[{orders:1,credited_orders:0,approved_cents:0,reviews:1,pending:0}]];
 }};
 const result=await economy.adminFinance({db,userId:91,status:'review'});
 assert.equal(result.orders[0].review,true);assert.equal(queries[0][1][0],91);
 assert.match(queries[0][0],/o.review_required=1/);
 await assert.rejects(()=>economy.adminFinance({db,status:'anything'}),e=>e.status===400);
});
test('0.16.132: loja protege as três compras e a revenda; Pegasus restringe a auditoria ao administrador',()=>{
 const shop=read('src/routes/shop.routes.js'),admin=read('src/routes/admin.routes.js');
 for(const op of ['structure_buy:','pack_open:','card_buy:','card_sell:'])assert.ok(shop.includes("reservePurchase(connection,req,'"+op),op);
 assert.equal((shop.match(/await economy\.completePurchase\(connection,req,reservation,response\)/g)||[]).length,4);
 assert.match(shop,/router\.get\('\/economy\/history'/);
 assert.ok(admin.indexOf('isRarityAdmin(req.user.id)')<admin.indexOf("router.get('/finance'"));
 assert.ok(admin.indexOf('isAllowedAdminWriteOrigin')<admin.indexOf("router.post('/finance/reconcile'"));
});
