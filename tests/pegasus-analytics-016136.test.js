'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
function service(fakePool){
 const context={module:{exports:{}},exports:{},console,Date,Number,Set,Map,Error,Object,Promise};
 const factory=vm.runInNewContext('(function(require,module,exports){'+read('src/services/pegasus-analytics-016136.service.js')+'\n})',context);
 factory(name=>{
  if(name==='../config/database')return{pool:fakePool};
  if(name==='./pegasus-error-monitor-016136')return{snapshot:()=>({startedAt:'2026-11-18T00:00:00Z',total5xx:1,groups:[]})};
  throw Error('Unexpected import: '+name);
 },context.module,context.module.exports);
 return context.module.exports;
}
test('0.16.136: períodos limitados a 7/30/90 dias e sem SQL arbitrário',()=>{
 const s=service({});
 for(const d of [7,30,90,'7'])assert.equal(s.validateDays(d),Number(d));
 for(const d of [0,6,31,91,'90;DROP TABLE users','hello',-1])assert.throws(()=>s.validateDays(d),/Período inválido/);
});
test('0.16.136: agregados do servidor não expõem PII e mantêm métricas realmente derivadas do banco',async()=>{
 const queries=[];
 const fakePool={execute:async(sql,params)=>{
  queries.push([sql,params]);
  if(sql.includes('COUNT(*) total')&&sql.includes('FROM users'))return [[{total:100,newUsers:20,previousWindowNewUsers:10}]];
  if(sql.includes('COUNT(DISTINCT IF(activity_day'))return [[{dau:8,wau:18,mau:35,periodActive:34}]];
  if(sql.includes('returnedD1'))return [[{cohort:10,returnedD1:6,returnedD7:3,observedCreated:10}]];
  if(sql.includes('AVG(IF(status'))return [[{started:16,finished:12,rankedFinished:7,abandoned:3,avgMinutes:9}]];
  if(sql.includes("GROUP BY DATE_FORMAT(created_at")&&sql.includes('FROM duels'))return [[{day:'2026-11-18',started:3,finished:2,ranked:1}]];
  if(sql.includes('rankedCompleted'))return [[{completed:12,rankedCompleted:7,draws:1,casualCompleted:5}]];
  if(sql.includes('GROUP BY action_type'))return [[{actionType:'single_card_purchase',orders:4,units:5,gold:1200,diamonds:0,chips:0}]];
  if(sql.includes("GROUP BY DATE_FORMAT(created_at")&&sql.includes('FROM user_economy_log'))return [[]];
  if(sql.includes('FROM diamond_payment_orders'))return [[{orders:3,approved:2,credited:2,reviewRequired:0,creditedCents:1500}]];
  throw Error('Unexpected query '+sql);
 }};
 const result=await service(fakePool).report(30);
 assert.equal(queries.length,9);
 assert.equal(result.players.total,100);
 assert.equal(result.activity.dau,8);
 assert.equal(result.retention.returnedD7,3);
 assert.equal(result.duels.finished,12);
 assert.equal(result.payments.creditedCents,1500);
 assert.equal(result.errors.total5xx,1);
 assert.equal(result.duelTrend[0].day,'2026-11-18');
 assert.equal(result.sales[0].orders,4);
 assert.ok(queries.every(([,args])=>args.every(Number.isInteger)));
 assert.doesNotMatch(JSON.stringify(result),/email|password|password_hash|authToken|payment_id|access_token/i);
});
test('0.16.136: atividade autenticada grava no máximo uma vez por dia e não registra IP/token',async()=>{
 let calls=0; const logs=[];
 const s=service({execute:async(sql,args)=>{calls++;logs.push([sql,args]);return[[]];}});
 await s.noteAuthenticated(78340001);
 await s.noteAuthenticated(78340001);
 await s.noteAuthenticated(-2);
 assert.equal(calls,1);
 assert.equal(logs[0][1][0],78340001);
 assert.match(logs[0][0],/ON DUPLICATE KEY UPDATE/);
});
test('0.16.136: monitoramento agrega erros sem guardar URL real, tokens, IP ou stack',()=>{
 const file=path.join(root,'src/services/pegasus-error-monitor-016136.js');
 const module={exports:{}};
 vm.runInNewContext('(function(require,module,exports){'+read('src/services/pegasus-error-monitor-016136.js')+'\n})')(()=>{},module,module.exports);
 module.exports.record(500,{route:{path:'/users/:id'},originalUrl:'/users/123?token=secret',ip:'127.0.0.1'});
 module.exports.record(429,{route:{path:'/auth/login'},headers:{authorization:'Bearer secret'}});
 const result=module.exports.snapshot();
 assert.equal(result.total5xx,1);assert.equal(result.total4xx,1);
 assert.doesNotMatch(JSON.stringify(result),/secret|127\.0\.0\.1|\/users\/123/);
 assert.match(JSON.stringify(result),/users\/:id/);
});
test('0.16.136: painel e ACL do Pegasus integrados sem expor dados publicamente',()=>{
 const routes=read('src/routes/admin.routes.js');
 assert.ok(routes.indexOf("router.use(requireAuth)")<routes.indexOf("router.get('/analytics'"));
 assert.ok(routes.indexOf('isRarityAdmin(req.user.id)')<routes.indexOf("router.get('/analytics'"));
 assert.match(read('server.js'),/pegasus-error-monitor-016136/);
 assert.match(read('src/routes/auth.routes.js'),/noteAuthenticated\(user.id\)/);
 assert.match(read('database/migrations/070_pegasus_analytics_016136.sql'),/PRIMARY KEY \(user_id,activity_day\)/);
 assert.match(read('database/schema.sql'),/analytics_user_activity_daily/);
});
test('0.16.136: migração 070 cria e verifica a tabela sem destruir dados antigos',{skip:toolingFile('scripts/migrate-016136.js').skip},async()=>{
 const sqls=[];let closed=0;
 const connection={query:async(sql)=>{sqls.push(sql);return[[]];},execute:async(sql)=>{sqls.push(sql);return [[{total:3}]];},release:()=>{closed++;}};
 const fakePool={getConnection:async()=>connection,end:async()=>{closed++;}};
 const module={exports:{}};
 const required=name=>{
  if(name==='node:path')return require('node:path');
  if(name==='dotenv')return {config:()=>({})};
  if(name==='../src/config/database')return {pool:fakePool};
  throw Error(name);
 };
 vm.runInNewContext('(function(require,module,exports,__dirname){'+read('scripts/migrate-016136.js')+'\n})')(required,module,module.exports,path.join(root,'scripts'));
 await module.exports.migrate();
 assert.ok(sqls.some(sql=>/CREATE TABLE IF NOT EXISTS analytics_user_activity_daily/.test(sql)));
 assert.ok(sqls.some(sql=>/information_schema.COLUMNS/.test(sql)));
 assert.equal(closed,2);
});
