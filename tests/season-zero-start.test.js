'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const {DatabaseSync}=require('node:sqlite');
const load=Module._load;
Module._load=function(id,parent,...args){if(id==='../config/database'&&parent?.filename.endsWith('competitive-seasons-016141.service.js'))return {pool:{}};return load.call(this,id,parent,...args);};
let service;try{service=require('../src/services/competitive-seasons-016141.service');}finally{Module._load=load;}
const {defaultPrizes}=require('../src/game/season-rules-016141');
const {tierForRating}=require('../src/game/rank-tiers');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
test('abertura da nova temporada grava base zero e zera contas existentes no mesmo commit',async()=>{
 const calls=[];let committed=false;
 const c={beginTransaction:async()=>calls.push(['BEGIN']),commit:async()=>{committed=true;calls.push(['COMMIT']);},rollback:async()=>calls.push(['ROLLBACK']),release(){},execute:async(sql,args)=>{calls.push([sql,args]);if(sql.includes('SELECT active_season_id'))return [[{active_season_id:null}]];if(sql.includes('INSERT INTO competitive_seasons'))return [{insertId:123}];return [{affectedRows:1}];}};
 const r=await service.startSeason({title:'Nova temporada',theme:'arcane',prizes:defaultPrizes()},1,{getConnection:async()=>c});assert.equal(r.id,123);assert.ok(committed);
 const q=calls.find(([s])=>s.includes('INSERT INTO competitive_seasons'))[0];assert.match(q,/initial_points/);assert.match(q,/\?,0\)/);assert.ok(calls.some(([s])=>s==='UPDATE users SET rating=0 WHERE rating<>0'));assert.ok(calls.findIndex(([s])=>s.includes('UPDATE users SET rating=0'))<calls.findIndex(([s])=>s.includes('UPDATE competitive_season_control SET active_season_id')));
});
test('temporada usa o rating oficial, mantém estatísticas e nunca fica negativa',async()=>{
 const sql=new DatabaseSync(':memory:');sql.function('IF',(a,b,c)=>a?b:c);sql.function('GREATEST',(a,b)=>Math.max(a,b));
 sql.exec(`CREATE TABLE users(id INT,username TEXT,avatar_url TEXT,rating INT);CREATE TABLE game_cosmetic_equipment(user_id INT,nickname_color TEXT);CREATE TABLE duels(player1_id INT,player2_id INT,winner_id INT,ranked INT,status TEXT,result_applied INT,rating_change_p1 INT,rating_change_p2 INT,started_at TEXT);CREATE TABLE ranked_bot_matches(user_id INT,won INT,rating_change INT,season_id INT,status TEXT,started_at TEXT);
 INSERT INTO users VALUES(1,'A',NULL,40),(2,'B',NULL,-20);INSERT INTO duels VALUES(1,2,1,1,'finished',1,30,-20,'2026-11-02 00:00:00');INSERT INTO ranked_bot_matches VALUES(1,1,10,9,'finished','2026-11-03 00:00:00');`);
 const db={execute:async(q,params)=>[sql.prepare(q).all(...params)]};const season={id:9,startAt:'2026-11-01T00:00:00Z',endAt:'2026-12-01T00:00:00Z'};
 try{for(const base of [undefined,1000,0]){const expected=base??1000;sql.exec(`UPDATE users SET rating=CASE WHEN id=1 THEN ${expected+40} ELSE ${Math.max(0,expected-20)} END`);const r=await service.liveStandings(db,{...season,initial_points:base});assert.deepEqual(r.map(p=>[p.id,p.seasonPoints,p.games]),[[1,expected+40,2],[2,Math.max(0,expected-20),1]]);assert.equal((await service.liveStandings(db,{...season,initial_points:base},{playerId:2}))[0].rank,2);}sql.exec('UPDATE users SET rating=0 WHERE id=1');assert.equal((await service.liveStandings(db,season,{playerId:1}))[0].seasonPoints,0);}finally{sql.close();}
});
test('zero preservado no retorno da autenticação, HUD, fila e resultado; negativo continua Aprendiz',()=>{
 assert.equal(tierForRating(0).name,'Aprendiz');assert.equal(tierForRating(-20).name,'Aprendiz');assert.equal(tierForRating(0).points,0);
 assert.match(read('src/routes/auth.routes.js'),/rating: Number\(row.rating \?\? 0\)/);assert.match(read('src/routes/auth.routes.js'),/SELECT s.initial_points FROM competitive_season_control/);
 assert.match(read('frontend/src/features/duel/components/DuelResultCeremony.tsx'),/ratingAfter \?\? user\?\.rating \?\? 0/);assert.match(read('src/game/ranked-matchmaking.js'),/a.rating\?\? 0/);
 for(const name of ['ShellTopbar','MobileBottomNav','MobileLandscapeSidebar'])assert.doesNotMatch(read('frontend/src/components/layout/'+name+'.tsx'),/rating[^\n]*1000/);
 const ddl=read('database/migrations/089_season_zero_start.sql');assert.match(ddl,/initial_points INT NOT NULL DEFAULT 1000/);assert.match(ddl,/rating SET DEFAULT 0/);assert.doesNotMatch(ddl,/UPDATE|DELETE|TRUNCATE/i);
});
