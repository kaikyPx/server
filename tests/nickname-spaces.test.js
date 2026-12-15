'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const policy=require('../src/game/nickname-policy');
const referrals=require('../src/services/referrals.service');
const tags=require('../src/services/player-clan-tags.service');
const valid=['AB','Blue Eyes','Farao Azul','A B','Duelista 123','A 1','A'.repeat(16)+' '+'B'.repeat(15),'123'];
const invalid=['A','12','a  b',' a b','a b ','A\tB','A\nB','A B\n','A\u00a0B','A\u200bB','a_b','Á B','A <B>','A'.repeat(16)+' '+'B'.repeat(16)];
test('política e padrões de frontend/backend aceitam os mesmos nomes',()=>{
 const sources=['src/routes/auth.routes.js','src/services/admin-account-create.service.js','frontend/src/features/auth/types/auth.types.ts','frontend/src/features/admin/components/AdminCreateAccount.tsx'];
 for(const file of sources){const match=read(file).match(/\/\^\(\?:\[A-Za-z\]\{2\}.*?\//);assert.ok(match,file);const regex=new RegExp(match[0].slice(1,-1));for(const name of [...valid,...invalid])assert.equal(regex.test(name),policy.validNickname(name),`${file}: ${JSON.stringify(name)}`);}
 for(const name of valid)assert.equal(policy.validNickname(name),true,name);for(const name of invalid)assert.equal(policy.validNickname(name),false,name);
 for(const file of ['frontend/src/features/shop/pages/ShopPage.tsx','frontend/src/features/profile/pages/ProfilePage.tsx']){const match=read(file).match(/pattern="(\(\?:\[A-Za-z\]\{2\}[^\"]+)"/);assert.ok(match,file);const regex=new RegExp('^(?:'+match[1]+')(?![\\s\\S])','v');for(const name of [...valid,...invalid])assert.equal(regex.test(name),policy.validNickname(name),file+': '+JSON.stringify(name));}
});
function authHarness({closed=false,duplicate=false}={}){
 const calls=[],rows=new Map(),links=new Map(),handlers={};let committed=0,rolledBack=0;let pending;
 const code='a'.repeat(32),name='Blue Eyes';
 const conn={beginTransaction:async()=>{},commit:async()=>{committed++;if(pending)rows.set(88,pending);pending=null;},rollback:async()=>{rolledBack++;pending=null;links.delete(88);},release(){},async execute(sql,args){calls.push({sql,args});if(sql.includes('AS next_id FROM game_system_settings'))return [[]];if(sql.startsWith('SELECT id FROM users WHERE LOWER(username)'))return [duplicate?[{id:9}]:[]];if(sql.startsWith('INSERT INTO users')){pending={id:88,username:args[0],email:args[1],password_hash:args[2]};return [{insertId:88}];}if(sql.startsWith('SELECT user_id FROM referral_codes'))return [args[0]===code?[{user_id:7}]:[]];if(sql.startsWith('INSERT INTO referral_attributions')){links.set(args[0],args[1]);return [{affectedRows:1}];}if(sql.startsWith('SELECT id, username, email')&&sql.includes('WHERE id='))return [[pending]];if(sql.includes('WHERE username = ? OR email = ?'))return [[...rows.values()].filter(r=>r.username===args[0]||r.email===args[1])];return [{affectedRows:1}];}};
 const router={get(p,...a){handlers['GET '+p]=a.at(-1);return this},post(p,...a){handlers['POST '+p]=a.at(-1);return this},patch(){return this},use(){return this}};
 const mocks={express:{Router:()=>router},bcryptjs:{hash:async p=>'hash:'+p,compare:async(p,h)=>h==='hash:'+p},'../config/database':{pool:{getConnection:async()=>conn,execute:conn.execute.bind(conn)}},'../middleware/auth':{requireAuth(){},signToken:u=>`id:${u.id}`,setAuthCookie(){},clearAuthCookie(){}},'../services/starter-decks.service':{},'../services/admin-banlist.service':{},'../services/initial-account-settings.service':{read:async()=>({coins:0,diamonds:0,chips:0})},'../services/legal-acceptance.service':{validAcknowledgement:()=>true,ensureSchema:async()=>{},recordAcceptance:async()=>{}},'../services/public-registration.service':{assertOpen:async()=>{if(closed)throw Object.assign(Error('Bloqueado'),{status:403});}},'../services/referrals.service':referrals,'../services/password-security.service':{getAuthVersion:async()=>0},'../services/pegasus-analytics-016136.service':{noteAuthenticated:async()=>{}}};
 const filename=path.join(__dirname,'../src/routes/auth.routes.js'),req=Module.createRequire(filename);Function('require','module','__dirname',read('src/routes/auth.routes.js'))(id=>mocks[id]??req(id),{exports:{}},path.dirname(filename));
 return {code,name,calls,links,rows,stats:()=>({committed,rolledBack}),async call(key,body){let status=200,result,err;const res={status(n){status=n;return this},json(data){result=data;return this},set(){return this}};await handlers[key]({body},res,e=>err=e);if(err)throw err;return {status,result};}};
}
const form={username:'Blue Eyes',email:'test@example.com',password:'testpass123'};
test('cadastro com espaço e indicação real no serviço: vínculo por ID, login por nome e e-mail',async()=>{const h=authHarness();const r=await h.call('POST /register',{...form,referralCode:h.code});assert.equal(r.status,201);assert.equal(r.result.user.username,form.username);assert.equal(r.result.starterChoicePending,true);assert.equal(h.links.get(88),7);assert.equal(h.stats().committed,1);for(const login of [form.username,form.email]){const result=await h.call('POST /login',{login,password:form.password});assert.equal(result.status,200);assert.equal(result.result.user.username,form.username);assert.equal(result.result.token,'id:88');}});
test('cadastro com espaço respeita bloqueio, duplicidade e rollback de código inválido',async()=>{for(const [opts,code,status] of [[{closed:true},'a'.repeat(32),403],[{duplicate:true},'a'.repeat(32),409],[{},'b'.repeat(32),400]]){const h=authHarness(opts);assert.equal((await h.call('POST /register',{...form,referralCode:code})).status,status);assert.equal(h.rows.size,0);assert.equal(h.links.size,0);assert.equal(h.stats().rolledBack,1);}});
test('cadastro administrativo aceita espaço e mantém validações',()=>{const s=require('../src/services/admin-account-create.service');const body={...form,confirmPassword:form.password,adminPassword:'admin-password',reason:'Cadastro autorizado',authorized:true};assert.equal(s.validate(body).username,form.username);assert.throws(()=>s.validate({...body,username:'Blue  Eyes'}),{status:400});});
test('tag de clã por nickname com espaços e ID; mantém legado e rejeita controles',async()=>{const result=await tags.getClanTags({execute:async(sql,args)=>{assert.deepEqual(args,[7,'blue eyes','blue_eyes']);return [[{id:7,username:'Blue Eyes',tag:'DRG'},{id:8,username:'Blue_Eyes',tag:'ABC'}]]}},['i:7','n:blue eyes','n:blue_eyes']);assert.deepEqual(result,{'i:7':'DRG','n:blue eyes':'DRG','n:blue_eyes':'ABC'});for(const name of ['n:a  b','n:a\tb','n:a b\n','n: a','n:a b '])assert.throws(()=>tags.normalizeKeys([name]),{status:400});const source=read('frontend/src/components/shared/player-name/PlayerName.tsx');const match=source.match(/return \/(\^\(\?=\[a-z0-9_ \].*?)\/i\.test\(name\)/);assert.ok(match);assert.equal(new RegExp(match[1],'i').test('Blue Eyes'),true);});
test('troca paga real de nickname preserva ID, link e comissões',async()=>{
 const wallet={coins:0,diamonds:500}, user={id:7,username:'Blue Eyes'},receipts=new Set(),routes={};let code,commits=0;
 const db={beginTransaction:async()=>{},commit:async()=>{commits++},rollback:async()=>{},release(){},execute:async(sql,args)=>{
 if(sql.startsWith('SELECT id,username,diamonds FROM users'))return [[{...user,diamonds:wallet.diamonds}]];
 if(sql.startsWith('SELECT id FROM users WHERE username='))return [[]];
 if(sql.startsWith('UPDATE users SET username=')){assert.equal(args[2],7);user.username=args[0];wallet.diamonds-=args[1];return [{affectedRows:1}];}
 if(sql.startsWith('INSERT INTO game_nickname_change_log')){assert.deepEqual(args,[7,'Blue Eyes','Farao Azul',125]);return [{}];}
 if(sql.startsWith('SELECT id,username,coins,diamonds'))return [[{...user,...wallet}]];
 if(sql.startsWith('SELECT item_key')||sql.startsWith('SELECT deckbox_key'))return [[]];
 if(sql.startsWith('SELECT code'))return [code?[{code}]:[]];
 if(sql.startsWith('INSERT INTO referral_codes')){assert.equal(args[0],7);code=args[1];return [{}];}
 if(sql.startsWith('SELECT referrer_id'))return [[{referrer_id:7}]];
 if(sql.startsWith('INSERT INTO referral_rewards')){const key=args.slice(0,4).join(':');if(receipts.has(key))throw Object.assign(Error('duplicate'),{code:'ER_DUP_ENTRY'});receipts.add(key);return [{}];}
 if(sql.startsWith('UPDATE users SET')){assert.equal(args[1],7);wallet[sql.includes('diamonds=')?'diamonds':'coins']+=args[0];return [{affectedRows:1}];}
 if(sql.startsWith('INSERT INTO user_economy_log'))return [{}];throw Error(sql);}};
 const first=await referrals.getOrCreateCode(db,7);
 const router={use(){},get(){},put(){},post(p,fn){routes[p]=fn;}};
 const mocks={express:{Router:()=>router},'../config/database':{pool:{getConnection:async()=>db,execute:db.execute}},'../middleware/auth':{requireAuth(){},signToken:u=>`${u.id}:${u.username}`,setAuthCookie(){}},'../game/cosmetics.catalog':{EQUIPMENT_COLUMNS:{},listItems:async()=>[],validKey:()=>true},'../game/cosmetics.appearance':{},'../game/nickname-economy':{getRenamePrice:async()=>125}};
 const req=Module.createRequire(path.join(__dirname,'../src/routes/cosmetics.routes.js'));Function('require','module',read('src/routes/cosmetics.routes.js'))(id=>mocks[id]??req(id),{exports:{}});
 let result,err;await routes['/rename']({user:{id:7},body:{username:'Farao Azul'}},{json:x=>result=x,status(){return this}},e=>err=e);
 assert.equal(err,undefined);assert.equal(result.username,'Farao Azul');assert.equal(result.token,'7:Farao Azul');assert.equal(user.id,7);assert.equal(commits,1);assert.equal(wallet.diamonds,375);assert.equal(await referrals.getOrCreateCode(db,7),first);
 for(const [type,base,reward] of [['diamond_purchase',2500,250],['ranked_pvp',300,3],['ranked_bot',200,2]]){const event={referredId:88,type,sourceId:'event-1',base};assert.equal(await referrals.credit(db,event),reward);assert.equal(await referrals.credit(db,event),0);}assert.deepEqual(wallet,{coins:5,diamonds:625});
});
