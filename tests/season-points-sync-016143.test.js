'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const previous=Module._load;
Module._load=function(id,parent,isMain){
 if(parent?.filename?.replace(/\\/g,'/').endsWith('/src/services/competitive-seasons-016141.service.js') && id==='../config/database') return {pool:{}};
 return previous.call(this,id,parent,isMain);
};
let service;
try{service=require('../src/services/competitive-seasons-016141.service');}finally{Module._load=previous;}
const migrationFile=toolingFile('scripts/migrate-016143.js');
const {migrate,buildSeasonPointQuery}=migrationFile.exists?require('../scripts/migrate-016143'):{};
function mockedMigration({active=true,previousApplied=false,ongoing=0,failAt='' }={}){
 let marked=previousApplied;
 const commands=[],state={commits:0,rollbacks:0},seasonId=active?7:null;
 const conn={
  query:async sql=>{commands.push(['DDL',sql]);return [{}];},
  beginTransaction:async()=>commands.push(['BEGIN']),
  commit:async()=>{state.commits++;commands.push(['COMMIT']);},
  rollback:async()=>{state.rollbacks++;commands.push(['ROLLBACK']);},
  release:()=>commands.push(['RELEASE']),
  execute:async(sql,params=[])=>{
   commands.push([sql,params]);if(failAt&&sql.includes(failAt))throw Error('database failure');
   if(sql.includes('FROM competitive_season_control'))return [[{active_season_id:seasonId}]];
   if(sql.includes('FROM competitive_season_score_sync_016143')&&sql.includes('FOR UPDATE'))return [[marked?{id:1,season_id:seasonId}:undefined].filter(Boolean)];
   if(sql.includes('FROM competitive_seasons WHERE id=? FOR UPDATE'))return [[{id:7,status:'active',startDate:'2026-11-01 00:00:00',endDate:'2026-12-01 00:00:00'}]];
   if(sql.includes("FROM duels\n     WHERE ranked=1 AND status='active'"))return [[{amount:ongoing}]];
   if(sql.includes('INSERT INTO competitive_season_score_sync_016143'))marked=true;
   return [{affectedRows:1}];
  }
 };
 return {db:{getConnection:async()=>conn},commands,state};
}
test('0.16.143: novas temporadas iniciam todas as contas em zero, no mesmo COMMIT da abertura',()=>{
 const source=read('src/services/competitive-seasons-016141.service.js');
 assert.match(source,/UPDATE users SET rating=0 WHERE rating<>0/);
 assert.ok(source.indexOf("UPDATE users SET rating=0")<source.indexOf('UPDATE competitive_season_control SET active_season_id=?'));
 assert.match(source,/GREATEST\(0,u\.rating\) AS seasonPoints/);
 assert.match(source,/GREATEST\(0,u\.rating\)/);
});
test('0.16.143: ranking utiliza rating persistido com piso zero e preserva registros encerrados',()=>{
 const source=read('src/services/competitive-seasons-016141.service.js');
 assert.match(source,/GREATEST\(0,u\.rating\) AS seasonPoints/);
 assert.match(source,/s\.season_points AS seasonPoints/);
 if(!migrationFile.exists)return;
 const migration=migrationFile.read();
 assert.match(migration,/1000\+COALESCE\(season\.earned,0\)/);
 assert.match(migration,/s\.season_points=s\.season_points\+1000/);
 assert.match(migration,/rating_change_p1/);
 assert.match(migration,/rating_change_p2/);
 assert.match(migration,/started_at>=\? AND d\.started_at<\?/);
 assert.match(buildSeasonPointQuery(),/GROUP BY results\.user_id/);
});
test('0.16.143: migração aplica apenas uma vez, com trava, sem perder dados atuais',{skip:migrationFile.skip},async()=>{
 const {db,commands,state}=mockedMigration();
 const outcome=await migrate(db);
 assert.equal(outcome.synchronized,true);assert.equal(outcome.seasonId,7);
 assert.equal(state.commits,1);assert.equal(state.rollbacks,0);
 assert.ok(commands.some(c=>c[0].includes('UPDATE users u LEFT JOIN')));
 assert.ok(commands.some(c=>c[0].includes('UPDATE competitive_season_standings')));
 assert.ok(commands.some(c=>c[0].includes('INSERT INTO competitive_season_score_sync_016143')));
 assert.ok(commands.findIndex(c=>c[0].includes('UPDATE users u LEFT JOIN'))<commands.findIndex(c=>c[0].includes('INSERT INTO competitive_season_score_sync_016143')));
});
test('0.16.143: reexecutar migração não altera ratings ou snapshots',{skip:migrationFile.skip},async()=>{
 const {db,commands,state}=mockedMigration({previousApplied:true});
 const outcome=await migrate(db);
 assert.equal(outcome.alreadyApplied,true);assert.equal(state.commits,1);
 assert.ok(!commands.some(c=>c[0].includes('UPDATE users')));
 assert.ok(!commands.some(c=>c[0].includes('UPDATE competitive_season_standings')));
});
test('0.16.143: partida ranqueada ativa impede migração financeira',{skip:migrationFile.skip},async()=>{
 const {db,commands,state}=mockedMigration({ongoing:1});
 await assert.rejects(migrate(db),/duelos ranqueados ativos/);
 assert.equal(state.rollbacks,1);assert.equal(state.commits,0);
 assert.ok(!commands.some(c=>c[0].includes('UPDATE users')));
});
test('0.16.143: falha no banco desfaz migração e não registra recibo',{skip:migrationFile.skip},async()=>{
 const {db,commands,state}=mockedMigration({failAt:'UPDATE users u LEFT JOIN'});
 await assert.rejects(migrate(db),/database failure/);
 assert.equal(state.rollbacks,1);assert.equal(state.commits,0);
 assert.ok(!commands.some(c=>c[0].includes('INSERT INTO competitive_season_score_sync_016143')));
});
test('0.16.143: sem temporada ativa conserva pontos resultantes do reset anterior',{skip:migrationFile.skip},async()=>{
 const {db,commands,state}=mockedMigration({active:false});
 const outcome=await migrate(db);
 assert.equal(outcome.seasonId,null);assert.equal(state.commits,1);
 assert.ok(!commands.some(c=>c[0].includes('UPDATE users')));
 assert.ok(commands.some(c=>c[0].includes('UPDATE competitive_season_standings')));
});
test('0.16.143: não altera as regras de recompensas +30/-20 ou 11 faixas',()=>{
 const rewards=read('src/game/match-rewards.js');
 const rules=read('src/game/season-rules-016141.js');
 assert.match(rewards,/win: 30, loss: -20/);
 assert.match(rules,/\['151-200',151,200\]/);
 assert.match(rules,/resetForRating\(_rating\)\{return 0;\}/);
});
