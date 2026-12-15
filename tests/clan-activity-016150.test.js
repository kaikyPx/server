'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const {buildClanActivityFeed} = require('../src/game/clan-activity-feed');

test('0.16.150: remove dos resultados todos os registros automáticos de ranqueadas',()=>{
 const feed = buildClanActivityFeed({activities:[
  {id:1,event_type:'ranked_win',description:'Vitória',created_at:'2026-11-20T16:00:00Z'},
  {id:2,event_type:'ranked_loss',description:'Derrota',created_at:'2026-11-20T16:01:00Z'},
  {id:3,event_type:'mission_claim',description:'Missão cumprida',created_at:'2026-11-20T16:02:00Z'},
  {id:4,event_type:'war_updated',description:'Guerra iniciada',created_at:'2026-11-20T16:03:00Z'}
 ],deposits:[
  {id:10,transaction_type:'ranked_contribution',currency:'coins',amount:50,username:'Player',created_at:'2026-11-20T16:04:00Z'},
  {id:11,transaction_type:'member_donation',currency:'diamonds',amount:5,username:'Player',created_at:'2026-11-20T16:05:00Z'}
 ]});
 assert.deepEqual(feed.map(row=>row.type),['diamond_donation','war_updated','mission_claim']);
 assert.ok(feed.every(row=>!row.description.includes('ranqueado')));
});

test('0.16.150: entrega da liderança a integrantes mostra autor, destino, moeda e valor exatos',()=>{
 const feed=buildClanActivityFeed({deposits:[
  {id:51,transaction_type:'distribution',username:'Blue_Eyes',actor_user_id:1,target_user_id:7,target_username:'Duel',currency:'diamonds',amount:500,created_at:'2026-11-20T13:00:00Z'},
  {id:52,transaction_type:'distribution',username:'Líder',actor_user_id:1,target_user_id:8,target_username:'Kaiba7',currency:'coins',amount:12500,created_at:'2026-11-20T14:00:00Z'},
  {id:53,transaction_type:'distribution',username:'Vice',actor_user_id:3,target_user_id:8,target_username:'Kaiba7',currency:'tournament_chips',amount:4,created_at:'2026-11-20T15:00:00Z'}
 ]});
 assert.deepEqual(feed.map(x=>x.description),[
  'Vice distribuiu 4 fichas de torneio do cofre para Kaiba7.',
  'Líder distribuiu 12.500 Ouro do cofre para Kaiba7.',
  'Blue_Eyes distribuiu 500 Diamantes do cofre para Duel.'
 ]);
 assert.deepEqual(feed.map(x=>x.type),['vault_distribution','vault_distribution','vault_distribution']);
 assert.equal(feed[2].targetUserId,7);
 assert.equal(feed[2].targetUsername,'Duel');
 assert.equal(feed[2].amount,500);
});

test('0.16.150: operações malformadas não aparecem como repasse e nomes são escapados na UI',()=>{
 const feed=buildClanActivityFeed({deposits:[
  {id:1,transaction_type:'distribution',currency:'diamonds',amount:0,username:'Leader'},
  {id:2,transaction_type:'distribution',currency:'diamonds',amount:-5,username:'Leader'},
  {id:3,transaction_type:'admin_adjustment',currency:'coins',amount:50,username:'Leader'},
  {id:4,transaction_type:'distribution',currency:'bananas',amount:50,username:'Leader'},
  {id:5,transaction_type:'distribution',currency:'diamonds',amount:20,username:'<script>',target_username:'<i>',target_user_id:9}
 ]});
 assert.equal(feed.length,1);
 assert.equal(feed[0].description,'<script> distribuiu 20 Diamantes do cofre para <i>.');
});

test('0.16.150: consultas do feed excluem vitórias e perdas e incluem as distribuições com destinatário',()=>{
 const source=read('src/routes/clan-center.routes.js');
 assert.match(source,/a\.event_type NOT IN \('ranked_win','ranked_loss'\)/);
 assert.match(source,/v\.transaction_type IN \('member_donation','tournament_contribution','distribution'\)/);
 assert.match(source,/t\.username AS target_username/);
 assert.match(source,/t\.id=v\.target_user_id/);
 assert.match(source,/WHERE v\.clan_id=\?/);
 const clans=read('src/routes/clans.routes.js');
 assert.match(clans,/INSERT INTO clan_vault_transactions \(clan_id,actor_user_id,target_user_id,currency,amount,transaction_type,note\)/);
 assert.match(clans,/\?,'distribution',\?/);
});

test('0.16.150: endpoint /mine entrega transferência real sem alterar saldos nem exigir migração',async()=>{
 const handlers={}, queries=[];
 const db={async execute(sql,args=[]){
  queries.push({sql,args});
  if(sql.startsWith('UPDATE clan_wars'))return [{affectedRows:0}];
  if(sql.startsWith('SELECT clan_id FROM clan_members WHERE user_id='))return [[{clan_id:44}]];
  if(sql.startsWith('SELECT clan_id,role FROM clan_members WHERE user_id='))return [[{clan_id:44,role:'member'}]];
  if(sql.startsWith('SELECT experience,banner_url FROM clans'))return [[{experience:900,banner_url:null}]];
  if(sql.includes('FROM clan_announcements'))return [[]];
  if(sql.includes('FROM clan_activities') && sql.includes('GROUP BY event_type'))return [[]];
  if(sql.includes('FROM clan_activities'))return [[{id:8,event_type:'ranked_win',description:'Vitória automatica',created_at:'2026-11-20T12:10:00Z'}]];
  if(sql.includes('FROM clan_members cm JOIN users'))return [[{user_id:2,username:'Duel',joined_at:'2026-11-01T12:00:00Z'}]];
  if(sql.includes('FROM clan_vault_transactions'))return [[{id:104,actor_user_id:1,username:'Blue_Eyes',target_user_id:2,target_username:'Duel',currency:'diamonds',amount:500,transaction_type:'distribution',created_at:'2026-11-20T15:00:00Z'}]];
  if(sql.includes('FROM clan_wars'))return [[]];
  if(sql.includes('FROM clan_mission_claims'))return [[]];
  throw Error('Unexpected query '+sql);
 }};
 const router={use(){},get(p,...args){handlers[p]=args.at(-1);},post(){},delete(){}};
 const mocks={'express':{Router:()=>router,raw:()=>()=>{}},'../config/database':{pool:db},
 '../middleware/auth':{requireAuth:()=>{}},'../game/clan.rules':require('../src/game/clan.rules'),
 '../game/clan-command.rules':require('../src/game/clan-command.rules'),
 '../services/clan-missions-016152.service':{
  list:async()=>[],get:async()=>null,keyOk:()=>true,progress:()=>0
 },
 '../game/clan-activity-feed':{buildClanActivityFeed},
 '../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
 '../services/clan-logo-upload.service':{MAX_CLAN_LOGO_BYTES:2e6,storeClanLogo:()=>''},
 '../services/chat-presence.service':{safeAvatar:x=>x,connectedUserIds:()=>[]}};
 vm.runInNewContext(read('src/routes/clan-center.routes.js'),{module:{exports:{}},require:name=>{
  assert.ok(mocks[name],name);return mocks[name];
 },Number,String,Object,Math,Date,JSON,Set,console},{filename:'clan-center.routes.js'});
 let reply;
 await handlers['/mine']({user:{id:2},app:{get:()=>null}},{setHeader(){},json(data){reply=data;}},err=>{throw err;});
 assert.equal(reply.center.clanId,44);
 assert.deepEqual(Array.from(reply.center.activities.map(x=>x.type)),['vault_distribution','member_joined']);
 assert.equal(reply.center.activities[0].description,'Blue_Eyes distribuiu 500 Diamantes do cofre para Duel.');
 assert.equal(queries.filter(q=>q.sql.includes('FROM clan_vault_transactions'))[0].args[0],44);
 assert.ok(queries.every(q=>/^SELECT|^UPDATE clan_wars/.test(q.sql.trim())));
});
