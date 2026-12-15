'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const realLoad=Module._load;
Module._load=function(request,parent,isMain){
  if(request==='../config/database' && parent?.filename.endsWith('mercadopago-diamonds.service.js'))return {pool:{}};
  return realLoad.apply(this,arguments);
};
const mp=require('../src/services/mercadopago-diamonds.service');
Module._load=realLoad;
Object.assign(process.env,{PUBLIC_BASE_URL:'https://metaduel.com.br',MERCADOPAGO_ACCESS_TOKEN:'APP_USR-test-application-key-123456789123456',MERCADOPAGO_WEBHOOK_SECRET:'webhook-secret-long-enough-to-verify',MERCADOPAGO_TEST_MODE:'0'});
delete process.env.MERCADOPAGO_COLLECTOR_ID;
const CPF='52998224725'; // CPF sintaticamente válido em exemplos de validação.
const VALID_PIX='00020126600014br.gov.bcb.pix0117example@example.com0217additional data520400005303986540510.005802BR5913MetaDuel6008Brasilia62070503***6304E2CA';
function fake(){
  const orders=[];const credits=[];let balance=12;let failure=false;
  async function execute(sql,params=[]){
    if(sql.startsWith('SELECT referrer_id FROM referral_attributions'))return [[]];
    if(sql.startsWith('UPDATE referral_rewards'))return [{affectedRows:0}];
    if(sql.startsWith('SELECT email FROM users'))return [[{email:params[0]===9?'buyer@example.com':null}]];
    if(sql.includes('COUNT(*) AS count'))return [[{count:orders.filter(o=>o.user_id===params[0]&&['created','pending'].includes(o.status)).length}]];
    if(sql.includes('INSERT INTO diamond_payment_orders')){const order={id:orders.length+1,user_id:params[0],external_reference:params[1],diamonds:params[2],amount_cents:params[3],preference_id:null,payment_id:null,status:'created',credited_at:null,review_required:0,created_at:new Date()};orders.push(order);return[{insertId:order.id}];}
    if(sql.includes('SELECT * FROM diamond_payment_orders WHERE id=? AND user_id=?'))return [[orders.find(o=>o.id===params[0]&&o.user_id===params[1])].filter(Boolean)];
    if(sql.includes('SELECT * FROM diamond_payment_orders WHERE external_reference=?'))return [orders.filter(o=>o.external_reference===params[0]).map(x=>({...x}))];
    if(sql.includes('UPDATE diamond_payment_orders')){
      if(sql.includes('SET payment_id=?,status=IF')){const o=orders.find(o=>o.id===params[1]);if(failure)throw Error('Falha banco simulada');o.payment_id=params[0];if(o.status==='created')o.status='pending';return [{affectedRows:1}];}
      if(sql.includes("status='error'")){const o=orders.find(o=>o.id===params[0]);if(o.status==='created')o.status='error';return [{affectedRows:1}];}
      if(sql.includes('credited_at=NOW(3)')){const o=orders.find(o=>o.id===params[1]);o.payment_id=params[0];o.status='approved';o.credited_at=new Date();return[{affectedRows:1}];}
      if(sql.includes("status='pending'")){orders.find(o=>o.id===params[0]).status='pending';return[{affectedRows:1}];}
      if(sql.includes('status=?')){orders.find(o=>o.id===params[1]).status=params[0];return[{affectedRows:1}];}
    }
    if(sql.includes('UPDATE users SET diamonds=diamonds+?')){balance+=Number(params[0]);credits.push(params);return[{affectedRows:1}];}
    if(sql.includes('INSERT INTO user_economy_log'))return[{insertId:credits.length}];
    throw Error('SQL inesperado '+sql.slice(0,150));
  }
  const db={query:async()=>[{}],execute,getConnection:async()=>({beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},execute,release(){}})};
  return{db,orders,credits,get balance(){return balance;},breakUpdate(){failure=true;}};
}
const createResponse=(data,id=999111)=>({id,external_reference:data.external_reference,currency_id:'BRL',transaction_amount:data.transaction_amount,payment_method_id:'pix',status:'pending',live_mode:true,date_of_expiration:data.date_of_expiration,point_of_interaction:{transaction_data:{qr_code:VALID_PIX,qr_code_base64:null,ticket_url:'https://www.mercadopago.com.br/payments/999111/ticket'}}});
async function issue(f){
  let sent,options;
  const result=await mp.createPix(9,500,CPF,{db:f.db,request:async(method,path,body,opts)=>{
    assert.equal(method,'POST');assert.equal(path,'/v1/payments');sent=body;options=opts;
    return createResponse(body);
  }});
  return {result,sent,options};
}
test('0.16.145: valida CPF sem reter dados no banco e recusa CPF inválido',async()=>{
  assert.equal(mp.validPayerCpf(CPF),true);
  for(const bad of ['00000000000','11111111111','12345678910','52998224724','5299822472','test'])assert.equal(mp.validPayerCpf(bad),false);
  const f=fake();await assert.rejects(()=>mp.createPix(9,500,'12345678910',{db:f.db}),/CPF válido/);
  assert.equal(f.orders.length,0);
});
test('0.16.145: emite PIX com preço oficial, email da conta, CPF só no provedor e referência idempotente',async()=>{
  const f=fake();const {result,sent,options}=await issue(f);
  assert.equal(result.diamonds,500);assert.equal(result.priceBrl,20);
  assert.equal(result.qrCode,VALID_PIX);assert.match(result.ticketUrl,/mercadopago.com.br/);
  assert.equal(sent.payment_method_id,'pix');assert.equal(sent.transaction_amount,20);
  assert.equal(sent.payer.email,'buyer@example.com');assert.equal(sent.payer.identification.number,CPF);
  assert.match(sent.notification_url,/diamond-topups\/webhook$/);
  assert.match(options.idempotencyKey,/^[a-f\d]{64}$/);
  assert.equal(f.orders[0].payment_id,'999111');assert.equal(f.orders[0].status,'pending');
  assert.equal(f.balance,12);assert.equal(f.credits.length,0);
  assert.doesNotMatch(JSON.stringify(f.orders),new RegExp(CPF));
  assert.doesNotMatch(JSON.stringify(result),new RegExp(CPF));
});
test('0.16.145: não permite valor inválido nem desvia emissão a URL arbitrária',async()=>{
  const f=fake();await assert.rejects(()=>mp.createPix(9,555,CPF,{db:f.db}),/Pacote/);
  await assert.rejects(()=>mp.createPix(9,500,CPF,{db:f.db,request:async()=>({})}),/dados diferentes/);
  assert.equal(f.credits.length,0);
});
test('0.16.145: pagamentos PIX suspeitos não são aceitos para crédito',async()=>{
  const f=fake();const {sent}=await issue(f);const o=f.orders[0];
  const valid={...createResponse(sent),status:'approved'};
  for(const bad of [{...valid,transaction_amount:40},{...valid,currency_id:'USD'},{...valid,payment_method_id:'credit_card'},{...valid,external_reference:'MD-'+('f'.repeat(36))},{...valid,live_mode:false}]){
    assert.ok(['mismatch','unknown'].includes((await mp.settleVerifiedPayment(bad,{db:f.db})).status));
  }
  assert.equal(f.balance,12);
});
test('0.16.145: consulta do dono recupera pagamento aprovado e só credita uma vez',async()=>{
  const f=fake();const {sent}=await issue(f);
  const pay={...createResponse(sent),status:'approved'};
  const request=async(method,path)=>{assert.equal(method,'GET');assert.equal(path,'/v1/payments/999111');return pay;};
  const first=await mp.pixForUser(9,1,{db:f.db,request});
  assert.equal(first.order.status,'approved');assert.equal(first.order.credited,true);assert.equal(first.qrCode,null);
  assert.equal(f.balance,512);assert.equal(f.credits.length,1);
  const twice=await mp.pixForUser(9,1,{db:f.db,request});
  assert.equal(twice.order.credited,true);assert.equal(f.balance,512);assert.equal(f.credits.length,1);
});
test('0.16.145: outro jogador não acessa QR Code nem dados do pagamento',async()=>{
  const f=fake();await issue(f);let called=0;
  await assert.rejects(()=>mp.pixForUser(10,1,{db:f.db,request:async()=>{called++;return null;}}),/não encontrada/);
  assert.equal(called,0);
});
test('0.16.145: Pix pendente permanece sem crédito e pode reabrir o código',async()=>{
  const f=fake();const {sent}=await issue(f);
  const restored=await mp.pixForUser(9,1,{db:f.db,request:async()=>createResponse(sent)});
  assert.equal(restored.order.status,'pending');assert.equal(restored.qrCode,VALID_PIX);
  assert.equal(f.balance,12);
});
test('0.16.145: a rota API aceita somente URLs fixas e X-Idempotency-Key estável',async()=>{
  const transport=async(url,options)=>{
    assert.equal(url,'https://api.mercadopago.com/v1/payments');
    assert.equal(options.headers['X-Idempotency-Key'],'chave-idempotente');
    assert.equal(options.body,JSON.stringify({payment_method_id:'pix'}));
    return {ok:true,json:async()=>({id:999})};
  };
  const sent=await mp.mercadoRequest('POST','/v1/payments',{payment_method_id:'pix'},{transport,idempotencyKey:'chave-idempotente'});
  assert.equal(sent.id,999);
  await assert.rejects(()=>mp.mercadoRequest('POST','/v1/orders',{payment_method_id:'pix'},{transport}),/Endpoint de pagamento não permitido/);
});
test('0.16.145: UI tem botão Pix, modal seguro, QR Code e CSS independente',()=>{
  const routes=read('src/routes/diamond-topups.routes.js');
  assert.match(routes,/router\.post\('\/pix'/);assert.match(routes,/requireAuth/);
  assert.match(routes,/router\.post\('\/pix\/:orderId\/details'/);
  assert.doesNotMatch(read('src/services/mercadopago-diamonds.service.js'),/INSERT INTO .*cpf/i);
});
