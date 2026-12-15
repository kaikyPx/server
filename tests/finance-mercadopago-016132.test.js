'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const Module=require('node:module');
const initial=Module._load;
Module._load=function(request,parent,isMain){if(request==='../config/database' && parent?.filename.endsWith('mercadopago-diamonds.service.js'))return {pool:{}};return initial.apply(this,arguments);};
const mp=require('../src/services/mercadopago-diamonds.service');Module._load=initial;
Object.assign(process.env,{PUBLIC_BASE_URL:'https://metaduel.com.br',MERCADOPAGO_ACCESS_TOKEN:'APP_USR-abcdef01234567890',MERCADOPAGO_WEBHOOK_SECRET:'secretabcdef0123456789abcdef0123456789',MERCADOPAGO_TEST_MODE:'0'});
const order={id:9,user_id:7,external_reference:'MD-'+('a'.repeat(36)),diamonds:500,amount_cents:2000,payment_id:'1234567',preference_id:'pref-001',status:'approved',credited_at:new Date(),review_required:0};
const payment=(status='approved')=>({id:1234567,external_reference:order.external_reference,preference_id:order.preference_id,currency_id:'BRL',transaction_amount:20,live_mode:true,status});
function fakeDb(){
 const row={...order};const checks=[];let updates=0;
 const execute=async(sql,p=[])=>{
  if(sql.startsWith('SELECT referrer_id FROM referral_attributions'))return [[]];
    if(sql.startsWith('UPDATE referral_rewards'))return [{affectedRows:0}];
    if(sql.startsWith('SELECT o.id,o.payment_id FROM diamond_payment_orders'))return [[{id:row.id,payment_id:row.payment_id}]];
  if(sql.startsWith('SELECT * FROM diamond_payment_orders'))return [[{...row}]];
  if(sql.includes('UPDATE diamond_payment_orders SET status=?,review_required=1')){row.status=p[0];row.review_required=1;updates++;return[{affectedRows:1}];}
  if(sql.startsWith('INSERT INTO diamond_payment_checks')){checks.push(p);return[{affectedRows:1}];}
  throw Error('Unexpected SQL: '+sql);
 };
 const db={execute,query:async()=>[{}],getConnection:async()=>({execute,beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){}})};
 return {db,row,checks,get updates(){return updates;}};
}
test('0.16.144: preferência divergente é rejeitada, mas campo ausente não bloqueia pagamento validado',()=>{
 assert.equal(mp.paymentMatchesOrder(payment(),order),true);
 assert.equal(mp.paymentMatchesOrder({...payment(),preference_id:null},order),true);
 assert.equal(mp.paymentMatchesOrder({...payment(),preference_id:'outra'},order),false);
});
test('0.16.132: consulta periódica identifica estorno de pedido já creditado sem retirar recursos',async()=>{
 const f=fakeDb();let queries=0;
 const result=await mp.reconcileApprovedOrders({db:f.db,request:async(method,path)=>{queries++;assert.equal(method,'GET');assert.equal(path,'/v1/payments/1234567');return payment('refunded');}});
 assert.deepEqual(result,{checked:1,reviewed:1});
 assert.equal(queries,1);assert.equal(f.row.status,'refunded');assert.equal(f.row.review_required,1);
 assert.equal(f.updates,1);assert.equal(f.checks.length,1);
});
test('0.16.132: webhook duplicado de estorno não reprocessa revisão',async()=>{
 const f=fakeDb();
 assert.equal((await mp.settleVerifiedPayment(payment('refunded'),{db:f.db})).status,'review_required');
 assert.equal((await mp.settleVerifiedPayment(payment('refunded'),{db:f.db})).status,'review_required');
 assert.equal(f.updates,1);
});
test('0.16.132: erro de API não é interpretado como aprovação e marca verificação pendente',async()=>{
 const f=fakeDb();const result=await mp.reconcileApprovedOrders({db:f.db,request:async()=>{throw Error('Rede indisponível');}});
 assert.equal(result.checked,1);assert.equal(result.reviewed,0);assert.equal(f.row.status,'approved');assert.equal(f.checks[0][1],'error');
});
test('0.16.132: reembolso parcial também entra em revisão, sem débito automático',async()=>{
 const f=fakeDb();
 const result=await mp.settleVerifiedPayment({...payment('approved'),status_detail:'partially_refunded',transaction_amount_refunded:10},{db:f.db});
 assert.equal(result.status,'review_required');assert.equal(f.row.status,'approved');assert.equal(f.row.review_required,1);
 assert.equal(f.updates,1);
});
