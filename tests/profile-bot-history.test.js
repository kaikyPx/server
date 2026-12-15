'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {detailedMatch}=require('../src/game/competitive-statistics');
const {serializeRecentDuel}=require('../src/game/duel-lobby-summary');
const root=path.join(__dirname,'..');
function harness(){
 const db=new DatabaseSync(':memory:');
 db.function('TIMESTAMPDIFF',(_unit,a,b)=>(Date.parse(b)-Date.parse(a))/1000);
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT);
 INSERT INTO users VALUES(1,'Humano'),(2,'Rival'),(3,'Outro');
 CREATE TABLE duels(id INTEGER PRIMARY KEY,player1_id INT,player2_id INT,winner_id INT,ranked INT,result_applied INT,rating_before_p1 INT,rating_before_p2 INT,rating_change_p1 INT,rating_change_p2 INT,started_at TEXT,finished_at TEXT,status TEXT);
 CREATE TABLE ranked_bot_matches(history_id INTEGER PRIMARY KEY,user_id INT,won INT,rating_before INT,rating_change INT,started_at TEXT,finished_at TEXT,bot_name TEXT,status TEXT);`);
 const duel=db.prepare('INSERT INTO duels VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
 const bot=db.prepare('INSERT INTO ranked_bot_matches VALUES(?,?,?,?,?,?,?,?,?)');
 for(let i=1;i<=25;i++){
  const end=`2026-12-01 12:${String(i).padStart(2,'0')}:00`;
  duel.run(i,1,2,i%3===0?null:2,i%2,1,100,120,-20,30,'2026-12-01 12:00:00',end,'finished');
  bot.run(i,1,i%2,100,i%2?10:-20,'2026-12-01 12:00:00',end,'IA Kaiba','finished');
 }
 bot.run(26,1,0,0,0,'2026-12-01 12:00:00','2026-12-01 13:00:00','IA Piso','finished');
 bot.run(27,1,1,0,10,'2026-12-01 12:00:00','2026-12-01 14:00:00','Ativo','active');
 bot.run(28,1,null,0,0,'2026-12-01 12:00:00','2026-12-01 15:00:00','Sem resultado','finished');
 bot.run(29,1,0,0,0,'2026-12-01 12:00:00','2026-12-01 16:00:00','Abandonado','abandoned');
 bot.run(30,3,1,100,10,'2026-12-01 12:00:00','2026-12-01 17:00:00','Bot alheio','finished');
 const handlers={},router={use(){},get(route,cb){handlers[route]=cb;}};
 const pool={execute:async(sql,args)=>[db.prepare(sql.replaceAll('TIMESTAMPDIFF(SECOND,',"TIMESTAMPDIFF('SECOND',").replaceAll(' COLLATE utf8mb4_unicode_ci','')).all(...args)]};
 const reqs={'express':{Router:()=>router},'../config/database':{pool},'../middleware/auth':{requireAuth(){}},'../services/competitive-seasons-016141.service':{},'../game/competitive-statistics':require('../src/game/competitive-statistics')};
 vm.runInNewContext(fs.readFileSync(path.join(root,'src/routes/competitive.routes.js'),'utf8'),{require:id=>{if(!(id in reqs))throw Error(id);return reqs[id];},module:{exports:{}}});
 async function query(q,userId=1){let result,status=200;const res={setHeader(){},status(v){status=v;return this;},json(v){result=v;return this;}};await handlers['/me/matches']({user:{id:userId},query:q},res,e=>{throw e;});return {status,...result};}
 return {db,query};
}
test('histórico paginado intercala PvP e bot por data e desempate estável, sem omissões ou duplicatas',async()=>{const h=harness();try{const all=[];let before;do{const r=await h.query({limit:'7',...(before?{before:String(before)}:{})});assert.equal(r.status,200);all.push(...r.matches);before=r.nextCursor;}while(before);assert.equal(all.length,51);assert.equal(new Set(all.map(m=>m.id)).size,51);assert.equal(all[0].opponentName,'IA Piso');assert.equal(all[0].pointsChange,0);assert.equal(all[0].opponentId,null);assert.equal(all[1].id,1000000000025);assert.equal(all[2].id,25);assert.equal(all[1].durationMinutes,25);assert.equal(all.filter(m=>m.isBot).length,26);assert.ok(all.every(m=>!['Ativo','Sem resultado','Abandonado','Bot alheio'].includes(m.opponentName)));}finally{h.db.close();}});
test('filtros bot, vitória, derrota, casual, empate e ranqueada preservam significado',async()=>{const h=harness();try{for(const [mode,result,expected] of [['bot','all',26],['bot','win',13],['bot','loss',13],['bot','draw',0],['casual','all',12],['ranked','all',39],['all','draw',8]]){const r=await h.query({mode,result,limit:'50'});assert.equal(r.matches.length,expected,`${mode}/${result}`);if(mode==='bot')assert.ok(r.matches.every(m=>m.isBot&&m.opponentId===null));}}finally{h.db.close();}});
test('cursor alheio não revela partidas; filtros e cursor inválidos rejeitados',async()=>{const h=harness();try{assert.equal((await h.query({before:'1000000000030'})).matches.length,0);assert.equal((await h.query({mode:'invalido'})).status,400);assert.equal((await h.query({before:'-1'})).status,400);const other=await h.query({},3);assert.equal(other.matches.length,1);assert.equal(other.matches[0].opponentName,'Bot alheio');}finally{h.db.close();}});
test('serializadores não vinculam bot a perfil humano e preservam desconto efetivo zero',()=>{const row={id:1000000000001,player1Id:1,winnerId:0,ranked:1,resultApplied:1,ratingChangeP1:0,ratingBeforeP1:0,isBot:1,opponentId:99,opponentName:'IA'};for(const serialize of [serializeRecentDuel,detailedMatch]){const m=serialize(row,1);assert.equal(m.isBot,true);assert.equal(m.opponentId,null);assert.equal(m.result,'loss');assert.equal(m.pointsChange,0);assert.equal(m.opponentName,'IA');}});
test('interface distingue IA de jogador, permite filtro e evita consulta de tag de clã para bot',()=>{const p=fs.readFileSync(path.join(root,'frontend/src/features/profile/pages/ProfilePage.tsx'),'utf8');const arena=fs.readFileSync(path.join(root,'frontend/src/features/duel/components/DuelLobbyView.tsx'),'utf8');assert.match(p,/<option value="bot">Contra bots<\/option>/);assert.match(p,/group\.isBot \? 'Adversário IA'/);assert.match(p,/m\.isBot \? `\$\{m\.opponentName\} · Bot` : <PlayerName/);assert.match(arena,/item\.isBot \? `\$\{item\.opponentName\} · Bot` : <PlayerName/);assert.doesNotMatch(p,/Histórico público de partidas PvP\./);});
