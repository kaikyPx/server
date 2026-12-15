'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const seq=require('../src/services/official-user-ids.service');
const sql='INSERT INTO users (username, email) VALUES (?, ?)';
function fixture({next=1,occupied=[259,260],fail=false}={}){
 const rows=new Map(occupied.map(id=>[id,{id}]));let calls=[],tx;const reservations=new Map();
 const cn={async beginTransaction(){tx={next,rows:new Map(rows),reservations:new Map(reservations)}},async commit(){tx=null},async rollback(){next=tx.next;rows.clear();for(const [k,v] of tx.rows)rows.set(k,v);reservations.clear();for(const [k,v] of tx.reservations)reservations.set(k,v);tx=null},release(){},async execute(q,args=[]){calls.push({q,args});if(q===seq.readSQL)return [next===null?[]:[{next_id:next}]];if(q==='SELECT id FROM users ORDER BY id FOR UPDATE')return [[...rows.values()].sort((a,b)=>a.id-b.id)];if(q===seq.reservationSQL)return [reservations.has(args[0])?[{reserved_id:reservations.get(args[0])}]:[]];if(q.startsWith('SELECT id FROM users WHERE id='))return [rows.has(args[0])?[{id:args[0]}]:[]];if(q.startsWith('INSERT INTO users (id, ')){assert.ok(!rows.has(args[0]));if(fail)throw Error('duplicate');rows.set(args[0],{id:args[0],username:args[1],email:args[2]});return [{affectedRows:1,insertId:0}];}if(q.startsWith('INSERT INTO users (username,'))return [{affectedRows:1,insertId:999}];if(q.startsWith('UPDATE game_system_settings')){assert.equal(args[2],next);next=args[0];return [{affectedRows:1}];}if(q==='INSERT INTO game_system_settings (setting_key,int_value) VALUES (?,?)'){assert.ok(!reservations.has(args[0]));reservations.set(args[0],args[1]);return [{affectedRows:1}];}if(q.startsWith('INSERT INTO game_system_settings')){assert.equal(next,null);next=1;return [{affectedRows:1}];}throw Error('unexpected SQL '+q);}};
 return {cn,rows,calls,reservations,get next(){return next;}};
}
const insert=async(f,name='Duelista',reserved=id=>id===259||id===260)=>(await seq.insertUser(f.cn,sql,[name,'x@x.test'],reserved))[0].insertId;
const clean=()=>({adminIds:[259,260],accountsToDelete:0,active:[],blockers:[],financeWarnings:[],details:['user_password_reset_tokens','referral_codes','referral_attributions','referral_rewards','diamond_payment_orders','diamond_payment_checks','diamond_donations','duels','ranked_bot_matches'].map(table=>({table,rows:0}))});
test('sequência 1, 2, 3; administradores intactos e SQL parametrizado',async()=>{const f=fixture();assert.equal(await insert(f,'Um'),1);assert.equal(await insert(f,'Dois'),2);assert.equal(await insert(f,'Tres'),3);assert.equal(f.next,4);assert.ok(f.rows.has(259)&&f.rows.has(260));assert.equal(f.rows.get(2).username,'Dois');assert.ok(f.calls.some(x=>x.q===seq.readSQL&&x.q.endsWith('FOR UPDATE')));});
test('não reutiliza ID apagado; pula ocupados e reservados inclusive sem conta',async()=>{const f=fixture({next:258,occupied:[259,261]});assert.equal(await insert(f),258);f.rows.delete(258);assert.equal(await insert(f),262);assert.equal(f.next,263);});
test('rollback da criação restaura cursor e ID; erro de insert não avança',async()=>{const f=fixture();await f.cn.beginTransaction();assert.equal(await insert(f),1);await f.cn.rollback();assert.equal(f.next,1);assert.ok(!f.rows.has(1));assert.equal(await insert(f),1);const error=fixture({fail:true});await assert.rejects(insert(error),/duplicate/);assert.equal(error.next,1);});
test('modo anterior mantém AUTO_INCREMENT até ativação; cursor inválido falha fechado',async()=>{const f=fixture({next:null});assert.equal(await insert(f),999);assert.equal(f.next,null);await assert.rejects(insert(fixture({next:0})),{status:503});await assert.rejects(insert(fixture({next:seq.MAX+1})),{status:503});});
test('ativação somente após reset confirmado, sem pagamentos, tokens, indicações e duelos',async()=>{for(const change of [{accountsToDelete:1},{active:[{}]},{financeWarnings:['finance']},{blockers:['blocked']},{details:clean().details.map(r=>r.table==='referral_codes'?{...r,rows:1}:r)}]){const f=fixture({next:null});await assert.rejects(seq.initialize(f.cn,{...clean(),...change},true),/bloqueada/);assert.equal(f.next,null);}const f=fixture({next:null});assert.equal((await seq.initialize(f.cn,clean(),false)).nextId,1);assert.equal(f.next,null);await seq.initialize(f.cn,clean(),true);assert.equal(f.next,1);await insert(f);assert.deepEqual(await seq.initialize(f.cn,{},true),{alreadyEnabled:true,nextId:2});});
test('JWT anterior ao lançamento rejeitado; novos tokens mantêm id e versão',()=>{const jwt=require('jsonwebtoken'),auth=require('../src/middleware/auth');const prior=process.env.JWT_SECRET;process.env.JWT_SECRET='a'.repeat(64);try{const old=jwt.sign({sub:'1',username:'Beta',sv:0},process.env.JWT_SECRET,{issuer:'duel-online',expiresIn:'7d'});assert.throws(()=>auth.verifyToken(old),/issuer/);const now=auth.verifyToken(auth.signToken({id:1,username:'Novo'},0));assert.equal(now.sub,'1');assert.equal(now.username,'Novo');assert.equal(now.sv,0);}finally{if(prior===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=prior;}});
test('ambos cadastros usam alocador dentro da transação, antes de indicação, aceite e auditoria',()=>{const a=fs.readFileSync('src/routes/auth.routes.js','utf8'),p=fs.readFileSync('src/services/admin-account-create.service.js','utf8');const registration=a.slice(a.indexOf("router.post('/register'"),a.indexOf("router.get('/referrals'"));assert.match(registration,/official-user-ids\.service'\)\.insertUser\(connection,/);assert.ok(registration.indexOf('beginTransaction')<registration.indexOf('insertUser'));assert.ok(registration.indexOf('insertUser')<registration.indexOf('.attribute('));assert.ok(registration.indexOf('.attribute(')<registration.indexOf('commit()'));assert.match(p,/official-user-ids\.service'\)\.insertUser\(cn,/);assert.ok(p.indexOf('insertUser')<p.indexOf('INSERT INTO user_reward_claims'));assert.ok(p.indexOf('insertUser')<p.indexOf('INSERT INTO user_password_change_audit'));assert.match(fs.readFileSync('src/services/launch-reset.service.js','utf8'),/const KEEP=`[^`]*game_system_settings/);});
test('cadastro real Pegasus seguido de registro público compartilha sequência e indicação usa novo ID',async()=>{
 const admin=require('../src/services/admin-account-create.service');const security=require('../src/services/password-security.service');
 const f=fixture();const original=f.cn.execute.bind(f.cn);const grants=[],audit=[],links=[];
 f.rows.set(259,{id:259,password_hash:'hash:senha-admin'});
 f.cn.execute=async(q,args=[])=>{
  if(q.includes('SELECT id,password_hash FROM users'))return [[f.rows.get(args[0])]];
  if(q.includes('LOWER(username)'))return [[]];
  if(q.startsWith('INSERT INTO user_reward_claims')){grants.push(args);return [{affectedRows:1}];}
  if(q.includes('INSERT INTO user_password_change_audit')){audit.push(args);return [{affectedRows:1}];}
  if(q.startsWith('SELECT id, username, email'))return [[f.rows.get(args[0])]];
  if(q.startsWith('SELECT user_id FROM referral_codes'))return [[{user_id:1}]];
  if(q.startsWith('INSERT INTO referral_attributions')){links.push(args);return [{affectedRows:1}];}
  return original(q,args);
 };
 const db={getConnection:async()=>f.cn,execute:f.cn.execute};
 const bcrypt={compare:async(p,h)=>h==='hash:'+p,hash:async p=>'hash:'+p};
 const initial={read:async()=>({coins:25000,diamonds:0,chips:0})};
 const legal={ensureSchema:async()=>{},validAcknowledgement:()=>true,recordAcceptance:async()=>{}};
 const deps={bcrypt,initial,legal,security:{validateNewPassword:security.validateNewPassword,ensurePasswordSecuritySchema:async()=>{}},isRarityAdmin:id=>id===259||id===260};
 const a=await admin.createAccount(259,{username:'Primeiro',email:'primeiro@example.com',password:'senha-temporaria',confirmPassword:'senha-temporaria',adminPassword:'senha-admin',reason:'Cadastro autorizado',authorized:true},db,deps);
 assert.equal(a.id,1);assert.equal(a.activationPending,true);assert.deepEqual(audit[0].slice(0,2),[1,259]);assert.equal(grants[0][0],1);
 const filename=path.resolve('src/routes/auth.routes.js'),req=Module.createRequire(filename),handlers={};
 const router={get(){return this},post(p,...args){handlers[p]=args.at(-1);return this},patch(){return this},use(){return this}};
 const mocks={express:{Router:()=>router},bcryptjs:bcrypt,'../config/database':{pool:db},'../middleware/auth':{requireAuth(){},signToken:u=>'token:'+u.id,setAuthCookie(){},clearAuthCookie(){}},'../services/starter-decks.service':{},'../services/initial-account-settings.service':initial,'../services/legal-acceptance.service':legal,'../services/admin-banlist.service':{},'../services/public-registration.service':{assertOpen:async()=>{}},'../services/pegasus-analytics-016136.service':{noteAuthenticated:async()=>{}}};
 Function('require','module','__dirname',fs.readFileSync(filename,'utf8'))(name=>mocks[name]??req(name),{exports:{}},path.dirname(filename));
 let status=200,result,err;const res={status(s){status=s;return this},json(x){result=x;return this}};
 await handlers['/register']({body:{username:'Segundo',email:'segundo@example.com',password:'senha-publica',referralCode:'a'.repeat(32)}},res,e=>err=e);
 if(err)throw err;assert.equal(status,201);assert.equal(result.user.id,2);assert.equal(result.token,'token:2');assert.equal(grants[1][0],2);assert.equal(links[0][0],2);assert.equal(links[0][1],1);assert.equal(f.next,3);
});

test('ativação explícita preserva V E G A 272, administradores e inicia em 1 sem renumerar',async()=>{
 const f=fixture({next:null,occupied:[259,260,272]});f.rows.get(272).username='V E G A';const report={...clean(),accountsToDelete:1};
 await assert.rejects(seq.initialize(f.cn,report,false),/bloqueada/);
 const preview=await seq.initialize(f.cn,report,false,[272]);assert.deepEqual(preview.preservedUserIds,[272]);assert.equal(preview.nextId,1);assert.equal(f.next,null);assert.equal(f.reservations.size,0);
 await seq.initialize(f.cn,report,true,[272]);assert.equal(await insert(f),1);assert.equal(await insert(f),2);assert.equal(f.rows.get(272).username,'V E G A');assert.deepEqual([...f.reservations.values()],[259,260,272]);
 assert.deepEqual(await seq.initialize(f.cn,report,true,[272]),{alreadyEnabled:true,nextId:3});
});
test('não autoriza conta diferente ou extra, ID 1 ocupado ou histórico financeiro',async()=>{
 const report={...clean(),accountsToDelete:1};
 for(const [occupied,ids,patch] of [[[259,260,273],[272],{}],[[259,260,272,273],[272],{}],[[1,259,260],[1],{}],[[259,260,272],[272],{financeWarnings:['finance']}],[[259,260,272],[272],{details:clean().details.map(r=>r.table==='duels'?{...r,rows:1}:r)}]]){
 const f=fixture({next:null,occupied});await assert.rejects(seq.initialize(f.cn,{...report,...patch},true,ids),/bloqueada/);assert.equal(f.next,null);assert.equal(f.reservations.size,0);}
});
test('ID oficial preservado não volta a ser usado mesmo se conta for excluída antes do cursor',async()=>{
 const f=fixture({next:null,occupied:[259,260,272]});await seq.initialize(f.cn,{...clean(),accountsToDelete:1},true,[272]);f.rows.delete(272);
 for(let i=1;i<272;i++)if(i!==259&&i!==260)assert.equal(await insert(f),i);
 assert.equal(await insert(f),273);assert.equal(f.next,274);
});
test('rollback da ativação remove reserva e cursor; argumentos estritos do script',async()=>{
 const f=fixture({next:null,occupied:[259,260,272]});await f.cn.beginTransaction();await seq.initialize(f.cn,{...clean(),accountsToDelete:1},true,[272]);await f.cn.rollback();assert.equal(f.next,null);assert.equal(f.reservations.size,0);
 const {parseArgs}=require('../scripts/ativar-ids-oficiais');assert.deepEqual(parseArgs(['--dry-run','--preserve-user=272']),{apply:false,preserveIds:[272]});assert.deepEqual(parseArgs(['--apply']),{apply:true,preserveIds:[]});for(const a of [['--apply','--preserve-user=1'],['--apply','--preserve-user=272,273'],['--apply','--preserve-user=272','--preserve-user=273'],['--apply','--unknown']])assert.throws(()=>parseArgs(a),/Uso/);
});
