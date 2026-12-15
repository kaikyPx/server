'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {createRequire}=require('node:module');
const {RANK_TIERS}=require('../src/game/rank-tiers');
const {normalizeRequiredPatent,patentEligibility,assertTournamentPatent}=require('../src/game/tournament-patent');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function load(relative,pool){
 const file=path.join(root,relative), m={exports:{}}, req=createRequire(file);
 const fake=id=>id==='../config/database'?{pool}:id==='./tournament-banlist.service'?{ensureTournamentBanlist:async()=>{},loadTournamentBanlist:async()=>null}:id==='./tournament.service'?{broadcastTournamentUpdate:()=>{}}:id==='./competitive-seasons-016141.service'?{}:req(id);
 vm.runInThisContext(`(function(require,module,exports){${read(relative)}\n})`,{filename:file})(fake,m,m.exports);
 return m.exports;
}
test('all six conventional patents use exact tier boundaries, not Pantheon or minimum rating',()=>{
 for(let i=0;i<RANK_TIERS.length;i++){
  const t=RANK_TIERS[i];assert.equal(normalizeRequiredPatent(t.color),t.color);
  assert.equal(patentEligibility(t.color,t.min).patentEligible,true);
  assert.equal(patentEligibility(t.color,t.min).viewerPatent,t.name);
  if(i>0)assert.equal(patentEligibility(t.color,t.min-1).patentEligible,false);
  if(i<RANK_TIERS.length-1)assert.equal(patentEligibility(t.color,RANK_TIERS[i+1].min).patentEligible,false);
 }
 assert.equal(patentEligibility('novice',0).patentEligible,true);
 assert.equal(patentEligibility('gold',3500).patentEligible,true);
 assert.equal(patentEligibility('gold',3501).patentEligible,false);
 assert.equal(patentEligibility('gold',null).patentEligible,false);
});
test('legacy and unrestricted tournaments allow all patents; invalid configuration fails closed',()=>{
 for(const v of [null,undefined,'']){assert.equal(normalizeRequiredPatent(v),null);assert.equal(patentEligibility(v,2200).patentEligible,true);}
 for(const v of ['Ouro','divine','__proto__',[],{},1,false,'gold,diamond'])assert.throws(()=>normalizeRequiredPatent(v),{status:400});
 assert.throws(()=>assertTournamentPatent('gold',3501),{status:403,message:/Campeão.*Mestre/});
});
function registration(required,rating,options={}){
 const log=[];const state={commits:0,rollbacks:0,inserts:0};
 const c={beginTransaction:async()=>{},commit:async()=>state.commits++,rollback:async()=>state.rollbacks++,release:()=>{},execute:async(sql,params)=>{
  log.push([sql,params]);
  if(sql.includes('AS signup_open'))return [[{id:7,status:'scheduled',max_players:8,signup_open:1,required_patent:required}]];
  if(sql==='SELECT rating FROM users WHERE id=? FOR UPDATE')return [rating==null?[]:[{rating}]];
  if(sql.includes('FROM decks d'))return [[{id:5,name:'Deck',main_count:40,extra_count:0,side_count:0,disabled_count:0}]];
  if(sql.includes('FROM deck_cards dc'))return [[]];
  if(sql.includes('SELECT user_id FROM tournament_participants'))return [options.registered?[{user_id:9}]:[]];
  if(sql.includes('COUNT(*) AS amount'))return [[{amount:0}]];
  if(sql.includes('INSERT INTO tournament_participants')){state.inserts++;return [{affectedRows:1}];}
  throw Error(sql);
 }};
 const svc=load('src/services/tournament.service.js',{getConnection:async()=>c});
 return {log,state,run:()=>svc.registerForTournament(9,7,5)};
}
test('registration verifies locked tournament and authoritative user rating before checking deck or inserting',async()=>{
 const r=registration('gold',2001);assert.equal((await r.run()).ok,true);assert.equal(r.state.inserts,1);assert.equal(r.state.commits,1);
 assert.match(r.log[0][0],/FOR UPDATE/);assert.match(r.log[1][0],/rating.*FOR UPDATE/);assert.deepEqual(r.log[1][1],[9]);
});
test('direct service registration blocks lower, higher and absent account ratings; rollback leaves no entry',async()=>{
 for(const rating of [0,2000,3501,8001,null]){const r=registration('gold',rating);await assert.rejects(r.run,{status:rating==null?404:403});assert.deepEqual(r.state,{commits:0,rollbacks:1,inserts:0});assert.equal(r.log.length,2);}
});
test('unrestricted legacy registration preserves path and duplicate protection',async()=>{
 const r=registration(null,1000);assert.equal((await r.run()).ok,true);assert.ok(!r.log.some(([q])=>q.includes('SELECT rating')));
 const dup=registration('gold',2500,{registered:true});await assert.rejects(dup.run,/já está inscrito/);assert.equal(dup.state.inserts,0);
});
function editing(required,body,participants){
 const log=[];const state={commits:0,rollbacks:0};const c={beginTransaction:async()=>{},commit:async()=>state.commits++,rollback:async()=>state.rollbacks++,release:()=>{},execute:async(sql,params)=>{
  log.push([sql,params]);if(sql.startsWith('SELECT * FROM tournaments'))return [[{id:7,status:'scheduled',starts_at:new Date(Date.now()+3600000),category:'weekly',required_patent:required}]];
  if(sql.includes('COUNT(*) AS total'))return [[{total:participants}]];
  return [{affectedRows:1}];
 }};
 const svc=load('src/services/tournament-hub-016153.service.js',{getConnection:async()=>c});
 return {log,state,run:()=>svc.updateTournament(7,{title:'Copa Ouro',category:'weekly',maxPlayers:8,startsAt:new Date(Date.now()+3600000).toISOString(),...body},9)};
}
test('Pegasus can set or clear a patent before enrollment; omission preserves existing restriction',async()=>{
 for(const [before,body,after] of [[null,{requiredPatent:'gold'},'gold'],['gold',{requiredPatent:null},null],['gold',{},'gold']]){
  const r=editing(before,body,0);await r.run();const update=r.log.find(([s])=>s.startsWith('UPDATE tournaments SET title'));assert.equal(update[1].at(-2),after);assert.equal(r.state.commits,1);
  const audit=r.log.find(([s])=>s.includes('INSERT INTO tournament_admin_actions'));assert.equal(JSON.parse(audit[1][3]).requiredPatent,after);
 }
});
test('existing participants prevent changing restrictions; unchanged edit remains allowed',async()=>{
 const r=editing(null,{requiredPatent:'gold'},1);await assert.rejects(r.run,{status:409});assert.equal(r.state.rollbacks,1);assert.ok(!r.log.some(([s])=>s.startsWith('UPDATE')));
 const same=editing('gold',{requiredPatent:'gold'},1);await same.run();assert.equal(same.state.commits,1);
 const bad=editing(null,{requiredPatent:'fake'},0);await assert.rejects(bad.run,{status:400});assert.equal(bad.state.commits,0);
});
test('creation saves required patent independently of category and attribute',async()=>{
 let args;let count=0;
 const c={beginTransaction:async()=>{},commit:async()=>count++,rollback:async()=>{},release:()=>{},execute:async(sql,params)=>{
  if(sql.includes('SELECT id FROM users'))return [[{id:1}]];
  if(sql.includes('COUNT(*) AS amount'))return [[{amount:0}]];
  if(sql.includes('SELECT id FROM cards'))return [[{id:10},{id:11},{id:12}]];
  if(sql.includes('INSERT INTO tournaments')){args=params;return [{insertId:123}];}
  if(sql.includes('SELECT id,name,is_in_game'))return [[10,11,12].map(id=>({id,name:String(id),is_in_game:1}))];
  return [{affectedRows:1}];
 }};
 const svc=load('src/services/tournament.service.js',{getConnection:async()=>c});
 const base={title:'Copa Ouro',startsAt:new Date(Date.now()+3600000).toISOString(),maxPlayers:8,firstPlaceCardId:10,secondPlaceCardId:11,thirdPlaceCardId:12};
 for(const category of ['weekly','monthly','flash','special']){await svc.createTournament(1,{...base,category,requiredPatent:'gold'});assert.equal(args.at(-1),'gold');}
 await svc.createTournament(1,base);assert.equal(args.at(-1),null);
 await assert.rejects(()=>svc.createTournament(1,{...base,requiredPatent:'INVALID'}),{status:400});assert.equal(count,5);
});
test('list and detail expose current eligibility from database, not client-provided rating',async()=>{
 const row={id:7,title:'Copa',required_patent:'gold',viewer_rating:3501};
 const pool={execute:async(sql,params)=>{if(sql.includes('SELECT t.id,t.title')){assert.match(sql,/viewer.rating AS viewer_rating/);assert.equal(params[0],9);assert.equal(params[1],9);return [[row]];}return [[]];}};
 const svc=load('src/services/tournament.service.js',pool);
 const [item]=await svc.listTournaments(9);const detail=await svc.getTournamentDetails(7,9);
 for(const t of [item,detail.tournament]){assert.equal(t.requiredPatent,'gold');assert.equal(t.viewerPatent,'Mestre');assert.equal(t.patentEligible,false);}
});
test('migration is additive, defaults old tournaments to unrestricted; frontend shares rank definitions',()=>{
 assert.match(read('database/migrations/087_tournament_required_patent.sql'),/ADD COLUMN required_patent VARCHAR\(24\) NULL DEFAULT NULL/);
 for(const tier of RANK_TIERS)assert.ok(read('frontend/src/lib/rankTiers.ts').includes(`color: '${tier.color}'`));
 const admin=read('frontend/src/features/admin/tabs/TournamentsTab.tsx');assert.match(admin,/id="tour-required-patent"/);assert.match(admin,/id="tc-admin-patent"/);
 const detail=read('frontend/src/features/tournaments/components/TournamentDetailPanel.tsx');assert.match(detail,/patentBlocked \|\| !selectedDeckId/);
});
