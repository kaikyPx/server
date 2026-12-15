'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
function service(db={execute:async()=>[[]]}){
 const mod={exports:{}};
 vm.runInNewContext(read('src/services/clan-missions-016152.service.js'),{module:mod,
   require:id=>id==='../config/database'?{pool:db}:assert.fail('Módulo inesperado: '+id),
   Number,String,Object,Array,Math,RegExp,Error,JSON,console
 },{filename:'clan-missions-016152.service.js'});
 return mod.exports;
}
const mission=()=>({key:'missao_especial',title:'Glória do clã',description:'Conquistem vitórias na arena',metric:'ranked_wins',target:7,rewardCoins:800,sortOrder:35,active:true});
const dbRow=m=>({mission_key:m.key,title:m.title,description:m.description,metric:m.metric,target:m.target,reward_coins:m.rewardCoins,sort_order:m.sortOrder,active:m.active?1:0});
function fakeDb(initial=[]){
 const rows=new Map(initial.map(x=>[x.key,{...x}]));const queries=[];
 const db={queries,rows,async execute(sql,args=[]){
  queries.push({sql,args});
  if(sql.includes('FROM clan_mission_definitions')){
   let data=[...rows.values()];
   if(sql.includes('WHERE mission_key=?')) data=data.filter(x=>x.key===args[0]);
   if(sql.includes('WHERE active=1'))data=data.filter(x=>x.active);
   return [data.map(dbRow)];
  }
  if(sql.includes('INSERT INTO clan_mission_definitions')){
   const [key,title,description,metric,target,rewardCoins,sortOrder,active]=args;
   if(rows.has(key))throw Object.assign(new Error('duplicated'),{code:'ER_DUP_ENTRY'});
   rows.set(key,{key,title,description,metric,target,rewardCoins,sortOrder,active:!!active});
   return [{affectedRows:1}];
  }
  if(sql.includes('UPDATE clan_mission_definitions')){
   const [title,description,metric,target,rewardCoins,sortOrder,active,key]=args;
   const old=rows.get(key);if(!old)return [{affectedRows:0}];
   rows.set(key,{key,title,description,metric,target,rewardCoins,sortOrder,active:!!active});return [{affectedRows:1}];
  }
  throw new Error('SQL não esperado: '+sql);
 }};
 return db;
}

test('0.16.152: valida identificadores estáveis, campos e limites do prêmio',()=>{
 const s=service();const good=mission();
 assert.equal(s.normalize(good,{newMission:true}).rewardCoins,800);
 for(const key of ['abc-1',' x','a', '1teste', 'A_mai', 'x'.repeat(33),'a/b'])
  assert.throws(()=>s.normalize({...good,key},{newMission:true}),/Identificador/);
 for(const payload of [{target:0},{target:10001},{target:3.5},{target:'3'},
  {rewardCoins:0},{rewardCoins:1000001},{rewardCoins:-1},{rewardCoins:'10'},
  {metric:'boosters'},{metric:'ranked_loss'},{active:'false'},{sortOrder:1.2},
  {title:' '},{description:''},{description:'a\0b'},{title:'x'.repeat(101)}])
  assert.throws(()=>s.normalize({...good,...payload},{newMission:true}),/./);
 assert.equal(s.normalize({...good,target:10000,active:false,sortOrder:-10000},{newMission:true}).active,false);
});

test('0.16.152: criar, editar, listar e desativar missão sem deletar identificador',async()=>{
 const db=fakeDb();const s=service(db),m=mission();
 const created=await s.create(m,db);assert.equal(created.key,m.key);
 const copy=await s.get(db,m.key);assert.equal(copy.rewardCoins,800);
 const updated=await s.update(m.key,{...m,target:12,rewardCoins:1200,active:false},db);
 assert.equal(updated.target,12);assert.equal(updated.key,m.key);
 assert.equal((await s.list(db)).length,0);
 const all=await s.list(db,{includeInactive:true});assert.equal(all.length,1);
 assert.equal(all[0].active,false);assert.equal(all[0].rewardCoins,1200);
 assert.equal(db.queries.filter(q=>q.sql.includes('UPDATE clan_mission_definitions')).length,1);
 await assert.rejects(s.create(m,db),e=>e.status===409);
 await assert.rejects(s.update('inexistente',{...m},db),e=>e.status===404);
});

test('0.16.152: migração obrigatória é identificada sem mascarar falha de banco',async()=>{
 const err=Object.assign(new Error('table does not exist'),{code:'ER_NO_SUCH_TABLE'});
 const db={execute:async()=>{throw err;}};const s=service(db);
 await assert.rejects(s.list(db),e=>e.status===503&&/076_clan_mission_editor/.test(e.message));
 await assert.rejects(s.get(db,'ranked_five'),e=>e.status===503);
 await assert.rejects(s.create(mission(),db),e=>e.status===503);
});

test('0.16.152: métricas aprovadas combinam resultados ranqueados da semana',()=>{
 const s=service();
 assert.equal(s.progress('ranked_duels',{wins:5,losses:3}),8);
 assert.equal(s.progress('ranked_wins',{wins:5,losses:3}),5);
 assert.equal(s.progress('other',{wins:5,losses:3}),0);
});

test('0.16.152: SQL aditivo mantém os resgates anteriores e carrega exatamente as três missões padrão',()=>{
 const sql=read('database/migrations/076_clan_mission_editor_016152.sql');
 assert.match(sql,/CREATE TABLE IF NOT EXISTS clan_mission_definitions/);
 assert.match(sql,/INSERT IGNORE INTO clan_mission_definitions/);
 assert.doesNotMatch(sql,/DROP TABLE|TRUNCATE|DELETE FROM clan_mission_claims|UPDATE clan_mission_claims/i);
 for(const key of ['ranked_five','wins_three','wins_ten'])assert.ok(sql.includes("('"+key+"'"));
 assert.match(sql,/mission_key VARCHAR\(32\)/);
 assert.match(sql,/metric ENUM\('ranked_duels','ranked_wins'\)/);
});

test('0.16.152: consulta e resgate utilizam a mesma fonte do banco, travam a missão e mantêm proteção antifraude',()=>{
 const route=read('src/routes/clan-center.routes.js');
 assert.match(route,/clanMissions\.list\(db\)/);
 assert.match(route,/clanMissions\.get\(cn,req\.params\.key,\{lock:true\}\)/);
 assert.match(route,/clanMissions\.progress\(spec\.metric/);
 assert.match(route,/if\(!spec\|\|!spec\.active\)throw err\(404/);
 assert.match(route,/INSERT IGNORE INTO clan_mission_claims/);
 assert.match(route,/if\(!claim\.affectedRows\)throw err\(409/);
 assert.match(route,/cn\.commit\(\)/);
});

test('0.16.152: rotas Pegasus de missões herdam autenticação e verificação de Origin',()=>{
 const s=read('src/routes/admin.routes.js');
 const auth=s.indexOf('router.use(requireAuth);'),acl=s.indexOf('router.use((req,res,next) => isRarityAdmin'),origin=s.indexOf('if (!isAllowedAdminWriteOrigin(req))');
 const api=s.indexOf("router.get('/clan-missions'");
 assert.ok(auth>=0&&auth<acl&&acl<origin&&origin<api);
 assert.match(s,/router\.post\('\/clan-missions'/);
 assert.match(s,/router\.put\('\/clan-missions\/:key'/);
 assert.match(s,/clanMissionAdmin\(\)\.update\(req\.params\.key,req\.body,pool\)/);
});

test('0.16.152: resgate usa meta e prêmio editados no Pegasus, respeita desativação e resgate único',async()=>{
 const source=read('src/routes/clan-center.routes.js');
 async function scenario({active=true,target=3,rewardCoins=750,already=false,wins=4}={}){
  let handler,credit=0,commit=0,rollback=0,locked=false;
  const queries=[];
  const db={async execute(sql,args=[]){queries.push({sql,args});
   if(sql.includes('FROM clan_members WHERE user_id='))return [[{clan_id:9,role:'member'}]];
   if(sql.includes('SELECT id FROM clans WHERE id=? FOR UPDATE'))return [[{id:9}]];
   if(sql.includes('FROM clan_activities')&&sql.includes('GROUP BY event_type'))return [[{event_type:'ranked_win',total:wins}]];
   if(sql.includes('INSERT IGNORE INTO clan_mission_claims'))return [{affectedRows:already?0:1}];
   if(sql.includes('UPDATE clans SET coins_vault=')){credit+=args[0];return [{affectedRows:1}];}
   return [[]];
  },async beginTransaction(){},async commit(){commit++;},async rollback(){rollback++;},release(){},async getConnection(){return this;}};
  const mocks={
   express:{Router:()=>({use(){},get(){},delete(){},post(url,...callbacks){if(url==='/:id/missions/:key/claim')handler=callbacks.at(-1)}}),raw:()=>()=>{}},
   '../config/database':{pool:db},'../middleware/auth':{requireAuth:()=>{}},
   '../game/clan.rules':require('../src/game/clan.rules'),
   '../game/clan-command.rules':require('../src/game/clan-command.rules'),
   '../services/clan-missions-016152.service':{
    keyOk:()=>true,
    get:async(db,key,opt)=>{locked=opt.lock===true;return {key,title:'Missão editada',target,rewardCoins,active,metric:'ranked_wins'}},
    list:async()=>[],progress:(metric,{wins})=>wins
   },
   '../middleware/admin-origin':{isAllowedAdminWriteOrigin:()=>true},
   '../services/clan-logo-upload.service':{MAX_CLAN_LOGO_BYTES:999,storeClanLogo:async()=>''},
   '../services/chat-presence.service':{safeAvatar:()=>null,connectedUserIds:()=>[]},
   '../game/clan-activity-feed':{buildClanActivityFeed:()=>[]}
  };
  vm.runInNewContext(source,{module:{exports:{}},require:name=>mocks[name]||assert.fail('unexpected require '+name),Number,String,Object,Date,Math,Set,JSON,RegExp,console});
  let json,error;
  await handler({params:{id:'9',key:'missao_especial'},user:{id:11}},
    {json(v){json=v;return this;},status(){return this;}},e=>{error=e});
  return {json,error,credit,commit,rollback,locked,queries};
 }
 const yes=await scenario();
 assert.equal(yes.credit,750);assert.equal(yes.json.coinsAwarded,750);assert.equal(yes.commit,1);assert.equal(yes.locked,true);
 const inactive=await scenario({active:false});assert.equal(inactive.error.status,404);assert.equal(inactive.credit,0);assert.equal(inactive.rollback,1);
 const short=await scenario({target:10});assert.equal(short.error.status,409);assert.equal(short.credit,0);
 const duplicate=await scenario({already:true});assert.equal(duplicate.error.status,409);assert.equal(duplicate.credit,0);
});
