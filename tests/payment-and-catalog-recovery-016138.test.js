'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const realLoad = Module._load;
Module._load = function (name, parent, isMain) {
  if (name === '../config/database' && parent?.filename.endsWith('mercadopago-diamonds.service.js')) return {pool:{}};
  return realLoad.apply(this,arguments);
};
const mp = require('../src/services/mercadopago-diamonds.service');
Module._load = realLoad;
const ygo = require('../src/services/ygoprodeck.service');
Object.assign(process.env, {
  PUBLIC_BASE_URL:'https://metaduel.com.br',
  MERCADOPAGO_ACCESS_TOKEN:'APP_USR-test-abcdefgh0123456789',
  MERCADOPAGO_WEBHOOK_SECRET:'abcdefgh0123456789abcdefgh0123456789',
  MERCADOPAGO_TEST_MODE:'0'
});
const ref='MD-'+('a'.repeat(36));
function dbForChecks() {
  const records=[];const current={status:'approved',credited_at:new Date(),review_required:0};let connectionCount=0;
  const db={execute:async(sql,params=[])=>{
    if (sql.includes('SELECT o.id,o.payment_id FROM diamond_payment_orders')) return [[{id:8,payment_id:'1234567'}]];
    if (sql.startsWith('INSERT INTO diamond_payment_checks')) {records.push({sql,params});return [{affectedRows:1}];}
    throw Error('Consulta inesperada: '+sql);
  },getConnection:async()=>{connectionCount++;throw Error('O banco não pode ser alterado após HTTP 404');}};
  return {db,records,current,get connectionCount(){return connectionCount;}};
}
test('0.16.138: 404 sem corpo JSON conserva o status HTTP e não vira erro genérico', async () => {
  await assert.rejects(mp.mercadoRequest('GET','/v1/payments/1234567',null,{
    transport:async()=>({ok:false,status:404,json:async()=>{throw Error('Sem JSON');}})
  }),error=>error.code==='MERCADOPAGO_HTTP_ERROR'&&error.httpStatus===404&&/HTTP 404/.test(error.message));
});
test('0.16.138: recusa URL de terceiros, mesmo em erro de pagamento',async()=>{
  await assert.rejects(mp.mercadoRequest('GET','https://mercadopago.com/v1/payments/1234567',null,{transport:async()=>{throw Error('não deve consultar');}}),/não permitido/);
});
test('0.16.138: pagamento creditado com HTTP 404 fica intocado, marcado not_found e com retentativa de 24 horas',async()=>{
  const f=dbForChecks();let calls=0;const prev=console.warn;const warnings=[];
  console.warn=(...args)=>warnings.push(args.join(' '));
  try{
    const result=await mp.reconcileApprovedOrders({db:f.db,request:async(method,path)=>{
      calls++;assert.equal(method,'GET');assert.equal(path,'/v1/payments/1234567');
      const err=Error('HTTP 404');err.httpStatus=404;err.code='MERCADOPAGO_HTTP_ERROR';throw err;
    }});
    assert.equal(result.checked,1);assert.equal(result.reviewed,0);assert.equal(result.notFound,1);
    assert.equal(calls,1);assert.equal(f.connectionCount,0);
    assert.equal(f.records.length,1);assert.equal(f.records[0].params[1],'not_found');
    assert.match(f.records[0].sql,/last_checked_at=UTC_TIMESTAMP/);
    assert.ok(warnings.some(x=>/24h/.test(x)&&/saldo e status preservados/.test(x)));
  }finally {console.warn=prev;}
});
test('0.16.138: a consulta periódica evita repetir 404 em 20 minutos, mas continua auditando demais pagamentos',()=>{
  const source=require('fs').readFileSync(require.resolve('../src/services/mercadopago-diamonds.service'),'utf8');
  assert.match(source,/c\.last_result='not_found' AND c\.last_checked_at < UTC_TIMESTAMP\(\) - INTERVAL 24 HOUR/);
  assert.match(source,/c\.last_result<>'not_found' AND c\.last_checked_at < UTC_TIMESTAMP\(\) - INTERVAL 20 MINUTE/);
  assert.match(source,/notFound:approved\.notFound\|\|0/);
});
test('0.16.138: outros erros de rede continuam sem alterar pedidos e são armazenados como error', async()=>{
  const f=dbForChecks();const prev=console.error;console.error=()=>{};
  try{
    const result=await mp.reconcileApprovedOrders({db:f.db,request:async()=>{throw Error('Erro de transporte');}});
    assert.deepEqual(result,{checked:1,reviewed:0});
    assert.equal(f.records[0].params[1],'error');assert.equal(f.connectionCount,0);
  }finally {console.error=prev;}
});
function response(status,data){return{status,ok:status>=200&&status<300,json:async()=>data};}
const legacyIds=[45778932,84834865,19406822,7892180,29692206,56789759,58696829,98456117,86281779,21175632];
test('0.16.138: recuperação EN dos dez IDs usa inglês padrão sem parâmetro language=en',async()=>{
  const queries=[];
  const result=await ygo.fetchCardsByIdsWithLanguageFallback(legacyIds,async url=>{
    const u=new URL(url),lang=u.searchParams.get('language'),ids=u.searchParams.get('id').split(',').map(Number);
    queries.push({lang,ids});
    if(lang==='pt')return response(400,{error:'Missing Portuguese translations'});
    if(lang==='en')return response(400,{error:'Language code en is invalid'});
    assert.equal(lang,null,'Inglês deve ser solicitado sem language=en');
    return response(200,{data:ids.map(id=>({id,name:`Legacy ${id}`,type:'Normal Monster',desc:'Description',card_images:[]}))});
  });
  assert.equal(result.cards.length,10);
  assert.deepEqual(result.invalidIds,[]);
  assert.deepEqual(result.cards.map(c=>c.id).sort((a,b)=>a-b),[...legacyIds].sort((a,b)=>a-b));
  assert.ok(queries.some(q=>q.lang==='pt'));
  assert.ok(queries.some(q=>q.lang===null));
  assert.ok(queries.every(q=>q.lang==='pt'||q.lang===null));
});
test('0.16.138: ID ausente nas duas versões não é fabricado nem bloqueia as outras cartas',async()=>{
  const result=await ygo.fetchCardsByIdsWithLanguageFallback([1234,5678],async url=>{
    const u=new URL(url),lang=u.searchParams.get('language'),ids=u.searchParams.get('id').split(',').map(Number);
    return response(200,{data:lang==='pt'?[{id:1234,name:'PT',type:'Spell Card'}]:[]});
  });
  assert.deepEqual(result.cards.map(c=>c.id),[1234]);assert.deepEqual(result.invalidIds.map(c=>c.id),[5678]);
});
test('0.16.138: aviso de IDs ausentes tem limite de frequência sem impedir novas consultas',()=>{
  const old=console.warn;const warnings=[];console.warn=(...args)=>warnings.push(args.join(' '));
  try{
    assert.equal(ygo.warnUnresolvedIds([56789759,19406822],2_000_000_000_000),true);
    assert.equal(ygo.warnUnresolvedIds([19406822,56789759],2_000_000_000_010),false);
    assert.equal(ygo.warnUnresolvedIds([56789759,19406822],2_000_000_000_000+24*3600*1000+1),true);
    assert.equal(warnings.length,2);
  }finally {console.warn=old;}
});
test('0.16.138: Pegasus distingue HTTP 404 de estorno e mantém acesso protegido',()=>{
  const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');
  const routes=fs.readFileSync(path.join(root,'src/routes/admin.routes.js'),'utf8');
  const sql=fs.readFileSync(path.join(root,'src/services/economy-security-016132.service.js'),'utf8');
  assert.match(sql,/providerNotFound/);
  assert.match(sql,/c\.last_result='not_found'/);
  assert.ok(routes.indexOf('isRarityAdmin(req.user.id)')<routes.indexOf("router.get('/finance'"));
});
