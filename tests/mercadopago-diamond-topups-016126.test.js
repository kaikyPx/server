'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const previous=Module._load;
Module._load=function(request,parent,isMain){if(request==='../config/database' && parent?.filename.endsWith('mercadopago-diamonds.service.js'))return {pool:{}};return previous.apply(this,arguments);};
const mp=require('../src/services/mercadopago-diamonds.service');
Module._load=previous;
const validEnv={PUBLIC_BASE_URL:'https://metaduel.com.br',MERCADOPAGO_ACCESS_TOKEN:'APP_USR-real-test-1234567890123456',MERCADOPAGO_WEBHOOK_SECRET:'abcdef123456abcdef123456abcdef123456',MERCADOPAGO_TEST_MODE:'0'};
for(const [key,val] of Object.entries(validEnv))process.env[key]=val;

function mockDb(opts={}) {
  const orders=[];const credits=[];const logs=[];const referrals=[];const users=new Map([[9,100],[10,0]]);
  let tx=null;
  const snapshot=()=>({orders:orders.map(x=>({...x})),users:new Map(users),credits:credits.map(x=>[...x]),logs:[...logs],referrals:structuredClone(referrals)});
  const rollbackTo=state=>{orders.splice(0,orders.length,...state.orders);users.clear();for(const[k,v]of state.users)users.set(k,v);credits.splice(0,credits.length,...state.credits);logs.splice(0,logs.length,...state.logs);referrals.splice(0,referrals.length,...state.referrals);};
  const execute=async(sql,params=[])=>{
    if(sql.startsWith('SELECT referrer_id FROM referral_attributions'))return [opts.referred&&params[0]===9?[{referrer_id:10}]:[]];
    if(sql.startsWith('INSERT INTO referral_rewards')){referrals.push({args:params,review:false});return [{affectedRows:1}];}
    if(sql.startsWith('UPDATE referral_rewards')){for(const r of referrals)if(r.args[3]===params[0])r.review=true;return [{affectedRows:referrals.length}];}
    if(sql.includes('COUNT(*) AS count'))return [[{count:orders.filter(x=>x.user_id===params[0]&&['created','pending'].includes(x.status)).length}]];
    if(sql.includes('INSERT INTO diamond_payment_orders')) {
      const row={id:orders.length+1,user_id:params[0],external_reference:params[1],diamonds:params[2],amount_cents:params[3],status:'created',credited_at:null,payment_id:null,preference_id:null,review_required:0,created_at:new Date()};
      orders.push(row);return [{insertId:row.id}];
    }
    if(sql.includes("SELECT id,external_reference FROM diamond_payment_orders") && sql.includes('WHERE user_id=?'))return [orders.filter(x=>x.user_id===params[0]&&['created','pending','error'].includes(x.status)&&!x.credited_at).map(x=>({id:x.id,external_reference:x.external_reference}))];
    if(sql.includes("SELECT id,external_reference FROM diamond_payment_orders"))return [orders.filter(x=>x.status==='pending'&&!x.credited_at).map(x=>({id:x.id,external_reference:x.external_reference}))];
    if(sql.includes('SELECT * FROM diamond_payment_orders'))return [orders.filter(x=>x.external_reference===params[0]).map(x=>({...x}))];
    if(sql.includes('SELECT id,diamonds,amount_cents,status,credited_at,review_required'))return [orders.filter(x=>x.user_id===params[0]).sort((a,b)=>b.id-a.id).slice(0,12)];
    if(sql.includes('UPDATE diamond_payment_orders')){
      if(sql.includes("status='error'"))orders.find(x=>x.id===params[0]).status='error';
      else if(sql.includes('preference_id=?')){const o=orders.find(x=>x.id===params[1]);o.preference_id=params[0];if(o.status==='created')o.status='pending';}
      else if(sql.includes('credited_at=NOW(3)')) {const o=orders.find(x=>x.id===params[1]);o.payment_id=params[0];o.status='approved';o.credited_at=new Date();o.review_required=0;}
      else if(sql.includes("status='refunded',review_required=1")){const o=orders.find(x=>x.id===params[0]);o.status='refunded';o.review_required=1;}
      else if(sql.includes('review_required=1')){const o=orders.find(x=>x.id===params[1]);o.status=params[0];o.review_required=1;}
      else if(sql.includes("status='pending'"))orders.find(x=>x.id===params[0]).status='pending';
      else if(sql.includes('status=?'))orders.find(x=>x.id===params[1]).status=params[0];
      return [{affectedRows:1}];
    }
    if(sql.includes('UPDATE users SET diamonds=diamonds+?')){
      if(opts.failCredit)throw new Error('Falha simulada na escrita da carteira');
      users.set(Number(params[1]),users.get(Number(params[1]))+Number(params[0]));credits.push(params);return[{affectedRows:1}];
    }
    if(sql.includes('INSERT INTO user_economy_log')){logs.push(params);return[{insertId:logs.length}];}
    throw new Error('SQL inesperado: '+sql.slice(0,90));
  };
  const db={query:async sql=>{assert.match(sql,/CREATE TABLE IF NOT EXISTS diamond_payment_orders/);return[{}];},execute,getConnection:async()=>({
    beginTransaction:async()=>{tx=snapshot();},commit:async()=>{tx=null;},rollback:async()=>{if(tx)rollbackTo(tx);tx=null;},execute,release(){}
  })};
  return {db,orders,credits,logs,users,referrals};
}
const approvedPayment=(o,id=1234567)=>({id,status:'approved',currency_id:'BRL',transaction_amount:o.amount_cents/100,external_reference:o.external_reference,preference_id:o.preference_id,live_mode:true});
async function openOrder(f,diamonds=500){
  const r=await mp.createCheckout(9,diamonds,{db:f.db,request:async(method,url,body)=>{
    assert.equal(method,'POST');assert.equal(url,'/checkout/preferences');assert.equal(body.items[0].unit_price,20);assert.equal(body.items[0].currency_id,'BRL');assert.equal(body.notification_url,'https://metaduel.com.br/api/diamond-topups/webhook');return{id:'pref-0001',init_point:'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-0001'};
  }});
  assert.equal(r.diamonds,diamonds);return f.orders.at(-1);
}

test('Preços oficiais, HTTPS, segredo e URL de checkout autorizada',()=>{
  assert.equal(mp.configured(),true);
  assert.equal(mp.publicBaseUrl(),'https://metaduel.com.br');
  assert.equal(mp.packageByDiamonds(500).priceBrl,20);
  assert.equal(mp.packageByDiamonds(600),null);
  assert.equal(mp.centsFromPayment('20.00'),2000);
  assert.ok(Number.isNaN(mp.centsFromPayment('20.001')));
  assert.equal(mp.isSafeCheckoutUrl('https://www.mercadopago.com.br/checkout/v1/redirect'),true);
  assert.equal(mp.isSafeCheckoutUrl('https://www.mercadopago.com/mla/checkout/start'),true);
  assert.equal(mp.isSafeCheckoutUrl('https://sandbox.mercadopago.com/mla/checkout/pay'),true);
  for(const url of ['http://mercadopago.com.br/path','https://mercadopago.com.br.evil.com/pay','javascript:alert(1)','https://foo.com/pay'])assert.equal(mp.isSafeCheckoutUrl(url),false);
  assert.match(read('src/routes/diamond-topups.routes.js'),/router\.post\('\/webhook'/);
  assert.match(read('server.js'),/app\.use\('\/api\/diamond-topups', diamondTopupsRouter\)/);
  assert.match(read('database/migrations/066_mercadopago_diamond_topups_016126.sql'),/UNIQUE KEY uq_diamond_pay_payment/);
});
test('Assinatura HMAC correta e rejeição de modificações, atrasos e ausência de cabeçalhos',()=>{
  const ts=String(Date.now());const id='1234567';const reqid='5aa721ab-acab-44c0-aa70-922bcffb090a';
  const manifest=`id:${id};request-id:${reqid};ts:${ts};`;
  const v1=crypto.createHmac('sha256',validEnv.MERCADOPAGO_WEBHOOK_SECRET).update(manifest).digest('hex');
  assert.equal(mp.validateSignature({id,requestId:reqid,signature:`ts=${ts},v1=${v1}`}),true);
  assert.equal(mp.validateSignature({id:'1234568',requestId:reqid,signature:`ts=${ts},v1=${v1}`}),false);
  assert.equal(mp.validateSignature({id,requestId:'outro-id',signature:`ts=${ts},v1=${v1}`}),false);
  assert.equal(mp.validateSignature({id,requestId:reqid,signature:`ts=${ts},v1=${'0'.repeat(64)}`}),false);
  assert.equal(mp.validateSignature({id,requestId:reqid,signature:`ts=${Date.now()-3600000},v1=${v1}`}),false);
  assert.equal(mp.validateSignature({id,requestId:reqid,signature:''}),false);
});
test('Checkout cria ordem imutável; não aceita quantidade ou preço arbitrário',async()=>{
  const f=mockDb();const o=await openOrder(f);
  assert.equal(o.amount_cents,2000);assert.equal(o.status,'pending');assert.equal(o.preference_id,'pref-0001');
  assert.match(o.external_reference,/^MD-[a-f0-9]{36}$/);
  await assert.rejects(()=>mp.createCheckout(9,501,{db:f.db}),/Pacote/);
  assert.equal(f.orders.length,1);
  assert.deepEqual((await mp.ordersForUser(9,f.db)).map(x=>x.diamonds),[500]);
});
test('Pagamento pendente não credita; aprovado credita uma vez mesmo com replay',async()=>{
  const f=mockDb();const o=await openOrder(f);
  assert.equal((await mp.settleVerifiedPayment({...approvedPayment(o),status:'pending'},{db:f.db})).status,'not_approved');
  assert.equal(f.credits.length,0);
  assert.equal((await mp.settleVerifiedPayment(approvedPayment(o),{db:f.db})).status,'credited');
  assert.equal(f.users.get(9),600);assert.equal(f.logs.length,1);
  assert.equal((await mp.settleVerifiedPayment(approvedPayment(o),{db:f.db})).status,'already_credited');
  assert.equal(f.users.get(9),600);assert.equal(f.logs.length,1);
  assert.equal((await mp.settleVerifiedPayment(approvedPayment(o,343434),{db:f.db})).status,'duplicate_other_payment');
  assert.equal(f.users.get(9),600);
});
test('Pagamento com valor, moeda, referência, preferência, collector ou live_mode incorretos não credita',async()=>{
  const f=mockDb();const o=await openOrder(f);const good=approvedPayment(o);
  for (const bad of [
    {...good,transaction_amount:5}, {...good,transaction_amount:20.001},
    {...good,currency_id:'USD'}, {...good,external_reference:'MD-'+('a'.repeat(36))},
    {...good,preference_id:'outra'}, {...good,live_mode:false}
  ])assert.notEqual((await mp.settleVerifiedPayment(bad,{db:f.db})).status,'credited');
  process.env.MERCADOPAGO_COLLECTOR_ID='456';
  assert.equal((await mp.settleVerifiedPayment({...good,collector_id:123},{db:f.db})).status,'mismatch');
  process.env.MERCADOPAGO_COLLECTOR_ID='';
  assert.equal(f.users.get(9),100);assert.equal(f.logs.length,0);
});
test('Falha da carteira reverte pedido, crédito e log na mesma transação',async()=>{
  const f=mockDb({failCredit:true});const o=await openOrder(f);
  await assert.rejects(()=>mp.settleVerifiedPayment(approvedPayment(o),{db:f.db}),/Falha simulada/);
  assert.equal(f.orders[0].status,'pending');assert.equal(f.orders[0].credited_at,null);
  assert.equal(f.users.get(9),100);assert.equal(f.logs.length,0);
});
test('Pagamento estornado abre revisão e não subtrai saldo silenciosamente',async()=>{
  const f=mockDb();const o=await openOrder(f);
  assert.equal((await mp.settleVerifiedPayment(approvedPayment(o),{db:f.db})).status,'credited');
  const result=await mp.settleVerifiedPayment({...approvedPayment(o),status:'refunded'},{db:f.db});
  assert.equal(result.status,'review_required');assert.equal(f.orders[0].review_required,1);assert.equal(f.users.get(9),600);
});
test('Consultas à API do provedor com ID validado, sem aceitar URL externa',async()=>{
  const f=mockDb();const o=await openOrder(f);
  const status=await mp.queryPaymentAndSettle('1234567',{db:f.db,request:async(m,path)=>{
    assert.equal(m,'GET');assert.equal(path,'/v1/payments/1234567');return approvedPayment(o);
  }});
  assert.equal(status.status,'credited');
  assert.equal((await mp.queryPaymentAndSettle('https://evil',{db:f.db})).status,'ignored');
});

test('Reconciliação consulta pagamentos pendentes na API, revalida por ID e não credita duas vezes',async()=>{
  const f=mockDb();const o=await openOrder(f);const calls=[];
  const response=async(method,url)=>{calls.push(url);
    if(url.startsWith('/v1/payments/search?'))return{results:[{id:1234567,status:'approved'}]};
    if(url==='/v1/payments/1234567')return approvedPayment(o);
    throw Error('Rota inesperada');
  };
  const first=await mp.reconcilePendingOrders({db:f.db,request:response,now:Date.now()});
  assert.equal(first.credited,1);assert.equal(f.users.get(9),600);assert.equal(f.logs.length,1);
  const second=await mp.reconcilePendingOrders({db:f.db,request:response,now:Date.now()+100000});
  assert.equal(second.credited,0);assert.equal(f.logs.length,1);assert.equal(calls.length,2);
});
test('Configuração não exibe recarga enquanto segredos e HTTPS estiverem faltando',()=>{
  const env={...validEnv};
  process.env.PUBLIC_BASE_URL='http://metaduel.com.br';assert.equal(mp.configured(),false);
  process.env.PUBLIC_BASE_URL=env.PUBLIC_BASE_URL;process.env.MERCADOPAGO_WEBHOOK_SECRET='';assert.equal(mp.configured(),false);
  process.env.MERCADOPAGO_WEBHOOK_SECRET=env.MERCADOPAGO_WEBHOOK_SECRET;process.env.MERCADOPAGO_ACCESS_TOKEN='TEST-1234567890123456';assert.equal(mp.configured(),false);
  process.env.MERCADOPAGO_TEST_MODE='1';assert.equal(mp.configured(),true);
  process.env.NODE_ENV='production';assert.equal(mp.configured(),false);delete process.env.NODE_ENV;
  Object.assign(process.env,env);
});

// 0.16.144 — a documentação de Webhooks Mercado Pago utiliza segundos Unix.
test('0.16.144: Webhooks com timestamp Unix de 10 digitos passam HMAC e os antigos continuam validos',()=>{
  const id='1234567',requestId='f3d6db9e-aa3b-4017-9efb-625ad25a7192';
  for(const ts of [String(Math.floor(Date.now()/1000)),String(Date.now())]){
    const msg=`id:${id};request-id:${requestId};ts:${ts};`;
    const v1=crypto.createHmac('sha256',validEnv.MERCADOPAGO_WEBHOOK_SECRET).update(msg).digest('hex');
    assert.equal(mp.validateSignature({id,requestId,signature:`ts=${ts},v1=${v1}`}),true);
    assert.equal(mp.validateSignature({id:'2345678',requestId,signature:`ts=${ts},v1=${v1}`}),false);
  }
  const ts=String(Math.floor(Date.now()/1000)-3600);
  const sig=crypto.createHmac('sha256',validEnv.MERCADOPAGO_WEBHOOK_SECRET).update(`id:${id};request-id:${requestId};ts:${ts};`).digest('hex');
  assert.equal(mp.validateSignature({id,requestId,signature:`ts=${ts},v1=${sig}`}),false);
});
test('0.16.144: payment sem preference_id é validado pelo pedido, mas um ID divergente é bloqueado',async()=>{
  const f=mockDb(),o=await openOrder(f);
  assert.equal(mp.paymentMatchesOrder({...approvedPayment(o),preference_id:null},o),true);
  assert.equal(mp.paymentMatchesOrder({...approvedPayment(o),preference_id:'outro'},o),false);
  const r=await mp.settleVerifiedPayment({...approvedPayment(o),preference_id:undefined},{db:f.db});
  assert.equal(r.status,'credited');assert.equal(f.users.get(9),600);
  assert.equal((await mp.settleVerifiedPayment({...approvedPayment(o),preference_id:null},{db:f.db})).status,'already_credited');
  assert.equal(f.logs.length,1);
});
test('0.16.144: rechecagem do dono recupera pagamento aprovado sem Webhook, com idempotencia e limite',async()=>{
  const f=mockDb(),o=await openOrder(f);let searches=0,gets=0;
  const request=async(method,path)=>{
    assert.equal(method,'GET');
    if(path.startsWith('/v1/payments/search?')){searches++;return {results:[{id:654321,status:'approved'}]};}
    if(path==='/v1/payments/654321'){gets++;return {...approvedPayment(o,654321),preference_id:null};}
    throw Error('Consulta indevida');
  };
  const r=await mp.reconcileUserOrders(9,{db:f.db,request,now:Date.now()+65000});
  assert.equal(r.credited,1);assert.equal(searches,1);assert.equal(gets,1);assert.equal(f.users.get(9),600);
  const replay=await mp.reconcileUserOrders(9,{db:f.db,request,now:Date.now()+70000});
  assert.equal(replay.throttled,true);assert.equal(f.logs.length,1);
  const other=await mp.reconcileUserOrders(10,{db:f.db,request,now:Date.now()+65000});
  assert.equal(other.credited,0);assert.equal(searches,1);
});
test('0.16.144: pagamento ja parcialmente estornado nao recebe credito integral',async()=>{
  const f=mockDb(),o=await openOrder(f);
  const r=await mp.settleVerifiedPayment({...approvedPayment(o,987654),status_detail:'partially_refunded',transaction_amount_refunded:4},{db:f.db});
  assert.equal(r.status,'review_required');assert.equal(f.users.get(9),100);assert.equal(f.orders[0].review_required,1);
});
test('0.16.144: API do cliente so solicita conciliacao da conta autenticada e nunca confia no redirecionamento',()=>{
  const route=read('src/routes/diamond-topups.routes.js');
  assert.match(route,/router.post\('\/sync'/);
  assert.match(route,/req.user.id/);
  assert.match(route,/req.headers.origin/);
});

test('indicação: compra confirmada credita 10% adicionais uma vez e estorno marca revisão',async()=>{
 const f=mockDb({referred:true}),o=await openOrder(f);
 await mp.settleVerifiedPayment({...approvedPayment(o),status:'pending'},{db:f.db});assert.equal(f.users.get(10),0);
 await mp.settleVerifiedPayment(approvedPayment(o),{db:f.db});assert.equal(f.users.get(9),600);assert.equal(f.users.get(10),50);assert.equal(f.referrals.length,1);
 await mp.settleVerifiedPayment(approvedPayment(o),{db:f.db});assert.equal(f.users.get(10),50);assert.equal(f.referrals.length,1);
 await mp.settleVerifiedPayment({...approvedPayment(o),status:'refunded'},{db:f.db});assert.equal(f.referrals[0].review,true);assert.equal(f.users.get(9),600);assert.equal(f.users.get(10),50);
});

test('webhook de pedido removido no reset não credita carteira nem pedido novo',async()=>{
 const f=mockDb(),old=await openOrder(f),payment=approvedPayment(old);
 f.orders.splice(0); // simula tabela de pedidos limpa pelo reset offline
 f.users.set(9,0);
 const fresh=await openOrder(f);
 assert.notEqual(fresh.external_reference,old.external_reference);
 assert.equal((await mp.settleVerifiedPayment(payment,{db:f.db})).status,'unknown');
 assert.equal(f.users.get(9),0);assert.equal(f.credits.length,0);assert.equal(fresh.status,'pending');
});
