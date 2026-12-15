'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const src=name=>fs.readFileSync(path.join(root,name),'utf8');
const rules=require('../src/game/clan-command.rules');

function makeRouter({role='member',already=false,stats={ranked_win:5,ranked_loss:2},clanRow=null}={}){
 const handlers=new Map(),queries=[];
 let coins=0,committed=0,rolled=0;
 const db={
  async execute(sql,args=[]){
   queries.push({sql,args});
   if(sql.includes('SELECT experience,banner_url FROM clans'))return [clanRow?[clanRow]:[]];
   if(sql.includes('FROM clan_members WHERE user_id='))return [[{clan_id:9,role}]];
   if(sql.includes('SELECT id FROM clans WHERE id=? FOR UPDATE'))return [[{id:9}]];
   if(sql.includes('FROM clan_activities')&&sql.includes('GROUP BY event_type'))return [Object.entries(stats).map(([event_type,total])=>({event_type,total}))];
   if(sql.includes('INSERT IGNORE INTO clan_mission_claims'))return [{affectedRows:already?0:1}];
   if(sql.includes('UPDATE clans SET coins_vault=')){coins+=Number(args[0]);return [{affectedRows:1}];}
   if(sql.includes('INSERT INTO clan_announcements'))return [{insertId:6}];
   if(sql.includes('DELETE FROM clan_announcements'))return [{affectedRows:1}];
   if(sql.includes('SELECT id FROM clans WHERE id IN'))return [[{id:9},{id:10}]];
   if(sql.includes('FROM clan_wars WHERE status IN'))return [[]];
   if(sql.includes('INSERT INTO clan_wars'))return [{insertId:12}];
   if(sql.includes('SELECT * FROM clan_wars'))return [[{id:12,status:'pending',challenger_clan_id:10,defender_clan_id:9,created_at:new Date()}]];
   return [[]];
  },
  async beginTransaction(){queries.push({sql:'BEGIN'});},
  async commit(){committed++;queries.push({sql:'COMMIT'});},
  async rollback(){rolled++;queries.push({sql:'ROLLBACK'});},
  release(){},
  async getConnection(){return this;}
 };
 const router={use(){},get(url,...h){handlers.set('GET '+url,h.at(-1));},post(url,...h){handlers.set('POST '+url,h.at(-1));},delete(url,...h){handlers.set('DELETE '+url,h.at(-1));}};
 const mocks={
  express:{Router:()=>router,raw:()=>()=>{}},
  '../config/database':{pool:db},
  '../middleware/auth':{requireAuth:()=>{}},
  '../game/clan.rules':require('../src/game/clan.rules'),
  '../game/clan-command.rules':rules,
  '../services/clan-missions-016152.service':{
    keyOk:key=>/^[a-z][a-z0-9_]{2,31}$/.test(key),
    list:async()=>rules.CLAN_MISSIONS.map((m,i)=>({...m,metric:m.key==='ranked_five'?'ranked_duels':'ranked_wins',active:true,sortOrder:i*10})),
    get:async(_db,key)=>{const m=rules.CLAN_MISSIONS.find(x=>x.key===key);return m?{...m,metric:m.key==='ranked_five'?'ranked_duels':'ranked_wins',active:true}:null;},
    progress:(metric,{wins=0,losses=0})=>metric==='ranked_duels'?wins+losses:wins
  },
  '../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
  '../services/clan-logo-upload.service':{MAX_CLAN_LOGO_BYTES:2097152,storeClanLogo:async()=>'/uploads/clan-logos/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp'},
  '../services/chat-presence.service':{safeAvatar:x=>x,connectedUserIds:()=>[1,2]},
  '../game/clan-activity-feed':require('../src/game/clan-activity-feed')
 };
 vm.runInNewContext(src('src/routes/clan-center.routes.js'),{
  module:{exports:{}},require:n=>{if(n==='express')return mocks.express;const r=mocks[n];if(!r)throw Error(`unexpected ${n}`);return r;},
  Number,String,Object,Date,Math,Set,JSON,RegExp,console
 },{filename:'clan-center.routes.js'});
 async function send(method,url,{id='9',key='ranked_five',warId='12',announcementId='6',body={}}={}){
  let returned,status=200,error;
  const req={params:{id,key,warId,announcementId},body,user:{id:1,username:'Mago'},headers:{'content-type':'image/png'},app:{get:()=>null}};
  const res={status(n){status=n;return this;},json(v){returned=v;return this;},setHeader(){}};
  const handler=handlers.get(`${method} ${url}`);assert.ok(handler,`Missing route ${method} ${url}`);
  await handler(req,res,e=>{error=e;});return {returned,status,error};
 }
 return {send,queries,stats,get coins(){return coins;},get committed(){return committed;},get rolled(){return rolled;}};
}

test('0.16.147: progressão é monotônica, incrementa níveis e tem alvo finito',()=>{
 for(const [xp,level] of [[0,1],[499,1],[500,2],[1999,2],[2000,3],[4500,4],[18000,7]]){
  const result=rules.levelForXP(xp);assert.equal(result.level,level);assert.ok(result.percentage>=0&&result.percentage<=100);
  assert.equal(result.progressXP+result.levelStart,xp);
 }
 assert.equal(rules.levelForXP(-500).level,1);
 assert.equal(rules.RANKED_WIN_XP,35);assert.equal(rules.RANKED_LOSS_XP,15);
});
test('0.16.147: semana de Fortaleza começa segunda-feira 00h no fuso -03',()=>{
 assert.equal(rules.weekStartUtc(new Date('2026-11-20T17:00:00Z')).toISOString(),'2026-11-16T03:00:00.000Z');
 assert.equal(rules.weekStartUtc(new Date('2026-11-16T02:59:59Z')).toISOString(),'2026-11-09T03:00:00.000Z');
});
test('0.16.147: textos e IDs inválidos não são aceitos',()=>{
 assert.equal(rules.clanText('  mensagem  ',400),'mensagem');
 for(const bad of ['',null,'x'.repeat(401),'Olá\0'])assert.equal(rules.clanText(bad,400),null);
 for(const bad of [0,-3,'abc',1.5])assert.equal(rules.clanId(bad),0);
});
test('0.16.147: membro comum não publica avisos, liderança publica com transação',async()=>{
 const outsider=makeRouter();const deny=await outsider.send('POST','/:id/announcements',{body:{message:'Aviso da diretoria'}});
 assert.equal(deny.error?.status,403);assert.equal(outsider.committed,0);assert.equal(outsider.rolled,1);
 assert.ok(!outsider.queries.some(q=>q.sql.includes('INSERT INTO clan_announcements')));
 const lead=makeRouter({role:'leader'});const written=await lead.send('POST','/:id/announcements',{body:{message:'Aviso legítimo!',pinned:true}});
 assert.equal(written.status,201);assert.equal(lead.committed,1);
 assert.ok(lead.queries.some(q=>q.sql.includes('INSERT INTO clan_announcements')&&q.args.at(-1)===1));
});
test('0.16.147: resgate coletivo só credita uma vez e é rollback em duplicidade',async()=>{
 const first=makeRouter();const ok=await first.send('POST','/:id/missions/:key/claim',{key:'ranked_five'});
 assert.equal(ok.returned?.coinsAwarded,500);assert.equal(first.coins,500);assert.equal(first.committed,1);
 const second=makeRouter({already:true});const again=await second.send('POST','/:id/missions/:key/claim');
 assert.equal(again.error?.status,409);assert.equal(second.coins,0);assert.equal(second.committed,0);assert.equal(second.rolled,1);
 const tooEarly=makeRouter({stats:{ranked_win:0,ranked_loss:1}});const blocked=await tooEarly.send('POST','/:id/missions/:key/claim');
 assert.equal(blocked.error?.status,409);assert.equal(tooEarly.coins,0);
});
test('0.16.147: guerra não é autorizada a membros comuns; liderança registra convite',async()=>{
 const bad=makeRouter();const denied=await bad.send('POST','/:id/wars',{body:{rivalClanId:10}});
 assert.equal(denied.error?.status,403);assert.ok(!bad.queries.some(q=>q.sql.includes('INSERT INTO clan_wars')));
 const good=makeRouter({role:'vice_leader'});const created=await good.send('POST','/:id/wars',{body:{rivalClanId:10}});
 assert.equal(created.status,201);assert.equal(created.returned?.id,12);assert.equal(good.committed,1);
 const accepted=await good.send('POST','/:id/wars/:warId/respond',{body:{decision:'accept'}});
 assert.equal(accepted.returned?.status,'active');assert.ok(good.queries.some(q=>q.sql.includes("SET status='active'")));
});
test('0.16.147: SQL é aditivo, interface mantém cofre e não substitui desafios existentes',()=>{
 const sql=src('database/migrations/075_clan_command_center_016147.sql');
 for(const table of ['clan_announcements','clan_activities','clan_wars','clan_war_results','clan_mission_claims'])
  assert.match(sql,new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
 assert.doesNotMatch(sql,/DROP TABLE|TRUNCATE|DELETE FROM clans/i);
 const duel=src('src/sockets/duel.socket.js');
 assert.match(duel,/UPDATE clans SET experience=experience\+\?/);
 assert.match(duel,/INSERT IGNORE INTO clan_war_results/);
 assert.match(duel,/UPDATE clan_wars SET \$\{field\}=\$\{field\}\+1/);
});
test('hub do clã lê banner e experiência da linha do clã (não do array de linhas)',async()=>{
 const banner='/uploads/clan-logos/0123456789abcdef0123456789abcdef.jpg';
 const hub=makeRouter({role:'leader',clanRow:{experience:2600,banner_url:banner}});
 const {returned,error}=await hub.send('GET','/mine');
 assert.equal(error,undefined);
 assert.equal(returned.center.bannerUrl,banner);
 assert.equal(returned.center.experience.totalXP,2600);
 assert.equal(returned.center.experience.level,3);
 const unsafe=makeRouter({clanRow:{experience:0,banner_url:'https://evil.example/x.jpg'}});
 assert.equal((await unsafe.send('GET','/mine')).returned.center.bannerUrl,null);
 const gone=makeRouter({clanRow:null});
 const missing=await gone.send('GET','/:id',{id:'9'});
 assert.equal(missing.error?.status,404);
});
