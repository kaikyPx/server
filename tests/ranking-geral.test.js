'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const Module=require('node:module');
const load=Module._load;
Module._load=function(id,parent,...rest){if(id==='../config/database'&&parent?.filename.endsWith('competitive-seasons-016141.service.js'))return {pool:{}};return load.call(this,id,parent,...rest);};
let service;try{service=require('../src/services/competitive-seasons-016141.service');}finally{Module._load=load;}
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.function('GREATEST',(a,b)=>Math.max(a,b));sql.function('LEAST',(a,b)=>Math.min(a,b));
 sql.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,avatar_url TEXT,rating INT);
 CREATE TABLE game_cosmetic_equipment(user_id INTEGER PRIMARY KEY,nickname_color TEXT);
 CREATE TABLE competitive_score_floor_control(id INT,activated_at TEXT);INSERT INTO competitive_score_floor_control VALUES(1,'2026-12-01 00:00:00');
 CREATE TABLE duels(player1_id INT,player2_id INT,winner_id INT,ranked INT,status TEXT,result_applied INT,rating_change_p1 INT,rating_change_p2 INT);
 CREATE TABLE ranked_bot_matches(user_id INT,season_id INT,won INT,rating_change INT,status TEXT);
 INSERT INTO users VALUES(1,'A','/a.gif',900),(2,'B',NULL,2200),(3,'C',NULL,1000),(4,'D',NULL,1000),(5,'E',NULL,1000),(6,'F',NULL,1000);
 INSERT INTO game_cosmetic_equipment VALUES(1,'gold');
 INSERT INTO duels VALUES(1,2,1,1,'finished',1,30,-20),(1,2,2,1,'finished',1,-20,30),(2,3,3,1,'finished',1,-20,30),
 (1,4,1,0,'finished',1,1000,-1000),(1,4,1,1,'active',0,1000,-1000),(1,4,1,1,'finished',0,1000,-1000),(1,4,NULL,1,'finished',1,1000,-1000),(1,4,3,1,'finished',1,1000,-1000);
 INSERT INTO ranked_bot_matches VALUES(1,1,1,10,'finished'),(1,2,1,10,'finished'),(1,3,0,-20,'finished'),(4,1,1,10,'finished'),(4,2,1,10,'finished'),(5,1,0,-20,'finished'),(6,1,1,500,'abandoned'),(6,1,NULL,NULL,'finished');
 ALTER TABLE duels ADD COLUMN id INT; ALTER TABLE duels ADD COLUMN finished_at TEXT; UPDATE duels SET id=rowid,finished_at='2026-11-30 00:00:00';
 ALTER TABLE ranked_bot_matches ADD COLUMN history_id INT; ALTER TABLE ranked_bot_matches ADD COLUMN finished_at TEXT; UPDATE ranked_bot_matches SET history_id=rowid,finished_at='2026-11-30 00:00:00';`);
 return {sql,db:{execute:async(query,params)=>[sql.prepare(query).all(...params)]}};
}
test('geral soma recibos PvP e bots de todas as temporadas, sem bônus de reset ou partidas inválidas',async()=>{const {sql,db}=fixture();try{const r=await service.generalLeaderboard({db});assert.equal(r.total,5);assert.deepEqual(r.players.map(p=>[p.id,p.generalPoints,p.games,p.wins,p.losses]),[[3,30,1,1,0],[4,20,2,2,0],[1,10,5,3,2],[2,0,3,1,2],[5,0,1,0,1]]);assert.equal(r.players[2].rating,900);assert.equal(r.players[2].nicknameColor,'gold');assert.equal(r.players[2].winRate,60);sql.exec('UPDATE users SET rating=1000');assert.deepEqual((await service.generalLeaderboard({db})).players.map(p=>p.generalPoints),r.players.map(p=>p.generalPoints));}finally{sql.close();}});
test('posição individual fora do limite, total e ausência de partidas',async()=>{const {sql,db}=fixture();try{const r=await service.generalLeaderboard({db,limit:2,playerId:5});assert.deepEqual(r.players.map(p=>p.id),[3,4]);assert.equal(r.total,5);assert.equal(r.standing.rank,5);assert.equal(r.standing.generalPoints,0);assert.equal((await service.generalLeaderboard({db,playerId:6})).standing,null);sql.exec('DELETE FROM duels; DELETE FROM ranked_bot_matches');assert.deepEqual(await service.generalLeaderboard({db,playerId:1}),{players:[],standing:null,total:0});}finally{sql.close();}});
test('empate de pontos usa vitórias, partidas e id de forma estável',async()=>{const {sql,db}=fixture();try{sql.exec("INSERT INTO ranked_bot_matches(user_id,season_id,won,rating_change,status,history_id,finished_at) VALUES(6,1,1,10,'finished',20,'2026-11-30'),(6,2,1,10,'finished',21,'2026-11-30')");const r=await service.generalLeaderboard({db});assert.deepEqual(r.players.map(p=>p.id),[3,4,6,1,2,5]);}finally{sql.close();}});

test('cutover preserves positive historical balances, clears negative ones and floors each new result independently of seasonal receipt',async()=>{const {sql,db}=fixture();try{
  // Player 1 has 10 lifetime points but can be at zero in the current season.
  sql.exec(`INSERT INTO duels VALUES(2,1,2,1,'finished',1,30,0,90,'2026-12-01 00:00:01');
  INSERT INTO ranked_bot_matches VALUES(1,4,0,0,'finished',90,'2026-12-01 00:00:02'),(1,4,1,10,'finished',91,'2026-12-01 00:00:03');
  INSERT INTO ranked_bot_matches VALUES(5,4,0,0,'finished',92,'2026-12-01 00:00:01'),(5,4,1,10,'finished',93,'2026-12-01 00:00:02');`);
  let r=await service.generalLeaderboard({db});assert.equal(r.players.find(p=>p.id===1).generalPoints,10);assert.equal(r.players.find(p=>p.id===2).generalPoints,30);assert.equal(r.players.find(p=>p.id===5).generalPoints,10);
  sql.exec(`INSERT INTO duels VALUES(1,4,1,1,'finished',1,30,-20,91,'2026-12-01 00:00:04');`);r=await service.generalLeaderboard({db});assert.equal(r.players.find(p=>p.id===1).generalPoints,40);assert.equal(r.players.find(p=>p.id===4).generalPoints,0);
 }finally{sql.close();}});
