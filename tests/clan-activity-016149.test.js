'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {buildClanActivityFeed}=require('../src/game/clan-activity-feed');

test('0.16.149: entradas históricas e depósitos exibem autor, montante e moeda',()=>{
 const feed=buildClanActivityFeed({
  activities:[{id:21,event_type:'ranked_win',description:'Partida vencida',actor_user_id:5,created_at:'2026-11-20T14:00:00Z',username:'Rita'}],
  joins:[{user_id:9,username:'Alice <script>',joined_at:'2026-11-18T12:00:00Z'}, {user_id:5,username:'Rita',joined_at:'2026-11-20T10:00:00Z'}],
  deposits:[{id:11,actor_user_id:5,username:'Rita',currency:'diamonds',amount:220,transaction_type:'member_donation',created_at:'2026-11-20T15:00:00Z'},
    {id:12,actor_user_id:9,username:'Alice',currency:'coins',amount:1350,transaction_type:'ranked_contribution',created_at:'2026-11-19T15:00:00Z'},
    {id:13,actor_user_id:9,username:'Alice',currency:'tournament_chips',amount:3,transaction_type:'tournament_contribution',created_at:'2026-11-17T15:00:00Z'}]
 });
 assert.equal(feed.length,4);
 assert.deepEqual(feed.map(x=>x.type),['diamond_donation','member_joined','member_joined','tournament_contribution']);
 assert.match(feed[0].description,/Rita depositou 220 Diamantes/);
 assert.match(feed[3].description,/Alice contribuiu com 3 fichas de torneio/);
 assert.match(feed[2].description,/Alice <script> entrou no clã/);
 assert.equal(feed[0].amount,220);assert.equal(feed[0].currency,'diamonds');
 assert.equal(feed[1].id,'joined:5');assert.equal(feed[2].id,'joined:9');
});

test('0.16.149: eventos contábeis inválidos, zero e distribuições não viram doação',()=>{
 const feed=buildClanActivityFeed({deposits:[
  {id:1,transaction_type:'distribution',currency:'diamonds',amount:100,username:'Jogador',target_user_id:6,target_username:'Alvo'},
  {id:2,transaction_type:'admin_adjustment',currency:'coins',amount:500},
  {id:3,transaction_type:'member_donation',currency:'diamonds',amount:-1},
  {id:4,transaction_type:'member_donation',currency:'diamonds',amount:4,username:'Bruna'},
  {id:5,transaction_type:'ranked_contribution',currency:'diamonds',amount:1}
 ]});
 assert.equal(feed.length,2);
 assert.deepEqual(feed.map(x=>x.description).sort(),[
  'Jogador distribuiu 100 Diamantes do cofre para Alvo.',
  'Bruna depositou 4 Diamantes no cofre do clã.'
 ].sort());
 assert.deepEqual(buildClanActivityFeed({joins:[{user_id:1,username:'A',joined_at:'2026-11-20T14:00:00Z'}],limit:0}).length,1);
});

test('0.16.149: origem do histórico no servidor é restrita ao clã e não modifica cofre',()=>{
 const routerSrc=read('src/routes/clan-center.routes.js');
 assert.match(routerSrc,/FROM clan_members cm JOIN users u ON u\.id=cm\.user_id\s+WHERE cm\.clan_id=\?/);
 assert.match(routerSrc,/FROM clan_vault_transactions v\s+LEFT JOIN users u ON u\.id=v\.actor_user_id\s+LEFT JOIN users t ON t\.id=v\.target_user_id\s+WHERE v\.clan_id=\?/);
 assert.match(routerSrc,/v\.transaction_type IN \('member_donation','tournament_contribution','distribution'\)/);
 assert.match(routerSrc,/await member\(db,userId\)/);
 assert.doesNotMatch(routerSrc,/INSERT INTO clan_activities.*member_joined/);
});

test('0.16.149: GET /mine combina eventos reais do clã e mantém autenticação',async()=>{
 const queries=[]; const handlers={};
 const db={async execute(sql,args=[]){
  queries.push({sql,args});
  if(sql.startsWith('SELECT clan_id FROM clan_members WHERE user_id='))return [[{clan_id:9}]];
  if(sql.startsWith('SELECT clan_id,role FROM clan_members WHERE user_id='))return [[{clan_id:9,role:'member'}]];
  if(sql.startsWith('SELECT experience,banner_url FROM clans'))return [[{experience:25,banner_url:null}]];
  if(sql.includes('FROM clan_announcements'))return [[]];
  if(sql.includes('FROM clan_activities')&&sql.includes('GROUP BY event_type'))return [[]];
  if(sql.includes('FROM clan_activities'))return [[{id:5,actor_user_id:14,username:'Bruna',event_type:'ranked_win',description:'Vitória do clã',created_at:'2026-11-20T14:12:00Z'}]];
  if(sql.includes('FROM clan_members cm JOIN users'))return [[{user_id:14,username:'Bruna',joined_at:'2026-11-20T13:00:00Z'}]];
  if(sql.includes('FROM clan_vault_transactions'))return [[{id:22,actor_user_id:14,username:'Bruna',currency:'diamonds',amount:175,transaction_type:'member_donation',created_at:'2026-11-20T14:30:00Z'}]];
  if(sql.includes('FROM clan_wars'))return [[]];
  if(sql.includes('FROM clan_mission_claims'))return [[]];
  return [{affectedRows:0}];
 }};
 const fakeRouter={use(){},get(url,...args){handlers[url]=args.at(-1);},post(){},delete(){}};
 const rules=require('../src/game/clan-command.rules');
 const mocks={'express':{Router:()=>fakeRouter,raw:()=>()=>{}},'../config/database':{pool:db},
 '../middleware/auth':{requireAuth:()=>{}},'../game/clan.rules':require('../src/game/clan.rules'),
 '../game/clan-command.rules':rules,
 '../services/clan-missions-016152.service':{
  list:async()=>[],get:async()=>null,keyOk:()=>true,progress:()=>0
 },'../game/clan-activity-feed':{buildClanActivityFeed},
 '../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
 '../services/clan-logo-upload.service':{MAX_CLAN_LOGO_BYTES:2e6,storeClanLogo:()=>''},
 '../services/chat-presence.service':{safeAvatar:x=>x,connectedUserIds:()=>[]}};
 vm.runInNewContext(read('src/routes/clan-center.routes.js'),{module:{exports:{}},require:name=>{
  assert.ok(mocks[name],`Unexpected dependency ${name}`);return mocks[name];
 },Number,String,Object,Math,Date,JSON,Set,console},{filename:'clan-center.routes.js'});
 let result;
 await handlers['/mine']({user:{id:2},app:{get:()=>null}},
  {setHeader(){},json(data){result=data;}},error=>{throw error;});
 assert.equal(result.center.clanId,9);
 assert.equal(result.center.activities.length,2);
 assert.deepEqual(Array.from(result.center.activities.map(x=>x.type)),['diamond_donation','member_joined']);
 assert.equal(result.center.activities[0].description,'Bruna depositou 175 Diamantes no cofre do clã.');
 assert.ok(queries.some(q=>q.sql.includes('FROM clan_vault_transactions')&&q.args[0]===9));
 assert.ok(queries.some(q=>q.sql.includes('FROM clan_members cm JOIN users')&&q.args[0]===9));
 assert.ok(queries.every(q=>/^SELECT|^UPDATE clan_wars/.test(q.sql.trim())));
});
