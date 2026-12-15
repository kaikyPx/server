'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {DURATION_DAYS,resetForRating,PRIZE_BRACKETS,bracketForPosition}=require('../src/game/season-rules-016141');
const {rankedWinStreak,summaryFromRows,detailedMatch}=require('../src/game/competitive-statistics');
const {pickOpponent,pickWaitingPair,canPair,pairScore}=require('../src/game/ranked-matchmaking');
const root=path.join(__dirname,'..');
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const entry=(id,ranked,rating,queuedAt)=>({userId:id,ranked,rating,queuedAt});

test('0.16.141: temporadas duram 30 dias e todos retornam a zero',()=>{
  assert.equal(DURATION_DAYS,30);
  assert.deepEqual([0,801,2001,3501,5001,8001].map(resetForRating),[0,0,0,0,0,0]);
  assert.equal(PRIZE_BRACKETS.length,11);
  assert.equal(bracketForPosition(200).code,'151-200');
  assert.equal(bracketForPosition(201),null);
});
test('0.16.134: aproveitamento e sequência ignoram partidas não ranqueadas',()=>{
  const rows=[{ranked:1,winner_id:3},{ranked:0,winner_id:4},{ranked:1,winner_id:3},{ranked:1,winner_id:4},{ranked:1,winner_id:3}];
  assert.deepEqual(rankedWinStreak(rows,3),{current:2,bestRecent:2,sampleLimit:5});
  assert.equal(summaryFromRows([{ranked:1,games:3,wins:2,losses:1,avg_minutes:12.25}],{current:2}).ranked.winRate,66.7);
  assert.equal(summaryFromRows([],{current:0}).casual.winRate,0);
  assert.equal(summaryFromRows([{ranked:1,games:4,wins:2,losses:1,draws:1}],{current:0}).ranked.draws,1);
  assert.equal(rankedWinStreak([{ranked:1,winner_id:3},{ranked:1,winner_id:null},{ranked:1,winner_id:3}],3).current,1);
});
test('0.16.134: histórico individual mostra pontos reais e não entrega informações privadas',()=>{
  const first=detailedMatch({id:7,player1Id:1,winnerId:1,ranked:1,resultApplied:1,ratingChangeP1:30,
    ratingBeforeP1:1050,opponentId:2,opponentName:'Teste',durationMinutes:4,finishedAt:'2026-11-17T12:00:00Z',internalToken:'secret'},1);
  assert.equal(first.pointsChange,30);assert.equal(first.ratingBefore,1050);assert.equal(first.result,'win');
  assert.equal(first.internalToken,undefined);assert.ok(!JSON.stringify(first).includes('secret'));
  const second=detailedMatch({id:8,player1Id:3,winnerId:3,ranked:1,resultApplied:1,ratingChangeP2:-20,
    ratingBeforeP2:1110,opponentId:3,opponentName:'Teste'},1);
  assert.equal(second.pointsChange,-20);assert.equal(second.result,'loss');assert.equal(second.ratingBefore,1110);
});
test('0.16.134: pareamento privilegia pontuação próxima com tempo de espera semelhante',()=>{
  const now=1_000_000;
  const queue=[entry(1,true,2500,now-1000),entry(2,true,1130,now-2000)];
  assert.equal(pickOpponent(queue,entry(3,true,1100,now),now),1);
  assert.equal(pickWaitingPair([entry(1,true,1200,now-1000),entry(2,true,4000,now-1000),entry(3,true,1220,now-1000)],now).j,2);
  assert.equal(canPair(entry(1,true,500,now),entry(2,true,3200,now),now),false);
});
test('0.16.134: bônus de espera crescente impede abandono indefinido; filas casual/ranqueada não se misturam',()=>{
  const now=1_000_000;
  assert.ok(pairScore(entry(1,true,1400,now-90_000),entry(2,true,1600,now),now)<pairScore(entry(3,true,1400,now),entry(4,true,1500,now),now));
  assert.equal(canPair(entry(1,true,1000,now),entry(2,false,1000,now),now),false);
  assert.equal(canPair(entry(1,false,0,now),entry(2,false,1000,now),now),true);
  assert.equal(canPair(entry(1,true,1000,now),entry(1,true,1000,now),now),false);
  assert.ok(pairScore(entry(1,true,1500,now-190_000),entry(2,true,1900,now),now) < pairScore(entry(3,true,1200,now-1000),entry(4,true,1202,now),now));
});
test('0.16.134: trava contra find simultâneo e restauração de reconexão coexistem',()=>{
  const socket=read('src/sockets/duel.socket.js');
  for(const part of ['pendingMatchSearches.has(finderId)','pendingMatchSearches.add(finderId)',
    'pendingMatchSearches.delete(finderId)','resumeActiveDuel','resumePendingJanken','const queue = [];'])assert.ok(socket.includes(part),part);
  assert.match(socket,/socket\.on\('disconnect'/);
});

// Endpoint tests without express/mysql2 installed: mock the router and database,
// then invoke actual handlers for pagination, authorization and correct SQL.
const handlers=new Map(),calls=[];
const router={get:(url,cb)=>handlers.set(url,cb),use:(middleware)=>{router.auth=middleware;}};
const seasonal={
  listSeasons:async()=>[{id:3,name:'Eclipse',title:'Eclipse',status:'active'}],
  seasonLeaderboard:async(id,options)=>{calls.push({sql:'seasonLeaderboard',params:[id,options.limit]});return {season:{id,title:'Eclipse',name:'Eclipse'},limit:options.limit,players:[{rank:1,username:'Duelista',seasonPoints:1500,winRate:50}],total:1};},
  getPrizes:async()=>[],playerAwards:async()=>[]
};
const db={execute:async(sql,params)=>{calls.push({sql,params});
  if(sql.includes('FROM users WHERE id=? LIMIT 1'))return [[{id:3,username:'Duelista',rating:1020}]];
  if(sql.includes('AVG(CASE'))return [[{ranked:1,games:5,wins:3,losses:1,draws:1,avg_minutes:8}]];
  if(sql.includes('SELECT ranked,winner_id'))return [[{ranked:1,winner_id:3}]];
  if(sql.includes('FROM duels d JOIN users rival'))return [[{id:123,player1Id:3,winnerId:3,ranked:1,resultApplied:1,ratingBeforeP1:1000,ratingChangeP1:30,
    opponentId:8,opponentName:'Adversário',durationMinutes:9}]];
  if(sql.includes('JOIN users u ON u.id=r.player_id'))return [[{id:3,username:'Duelista',games:2,wins:1,losses:1,seasonPoints:10}]];
  throw new Error('Consulta não reconhecida em mock');
}};
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){
 if(parent?.filename?.replace(/\\/g,'/').endsWith('/src/routes/competitive.routes.js')){
  if(id==='express')return {Router:()=>router};
  if(id==='../config/database')return {pool:db};
  if(id==='../middleware/auth')return {requireAuth:(req,res,next)=>next?.()};
  if(id==='../services/competitive-seasons-016141.service')return seasonal;
 }
 return oldLoad.call(this,id,parent,isMain);
};
try{require('../src/routes/competitive.routes.js');}finally{Module._load=oldLoad;}
function response(){let json=null,code=200,headers={};return {setHeader:(k,v)=>{headers[k]=v;},status(n){code=n;return this;},json(body){json=body;return this;},result:()=>({json,code,headers})};}
async function invoke(route,req){const res=response();let error=null;await handlers.get(route)(req,res,e=>{error=e;});if(error)throw error;return res.result();}

test('0.16.134: rotas competitivas exigem middleware de autenticação',()=>{
  assert.equal(typeof router.auth,'function');
  for(const part of ['/seasons','/seasons/:id/ranking','/players/:id/stats','/me/matches'])assert.equal(typeof handlers.get(part),'function');
});
test('0.16.141: classificação temática limita consultas a 200 e usa temporadas do servidor',async()=>{
  const res=await invoke('/seasons/:id/ranking',{params:{id:'3'},query:{limit:'5000'},user:{id:3}});
  assert.equal(res.code,200);assert.equal(res.json.limit,200);assert.equal(res.json.players[0].seasonPoints,1500);
  assert.equal(res.json.players[0].winRate,50);
  assert.deepEqual(calls.at(-1).params,[3,200]);
});
test('0.16.141: temporada inválida retorna erro 400 sem executar SQL',async()=>{
  const n=calls.length;
  const res=await invoke('/seasons/:id/ranking',{params:{id:'2026-Q4 OR 1=1'},query:{}});
  assert.equal(res.code,400);assert.equal(calls.length,n);
});
test('0.16.134: histórico filtra somente user_id próprio, tamanho e cursor validados',async()=>{
  const res=await invoke('/me/matches',{user:{id:3},query:{limit:'300',mode:'ranked',result:'win',before:'300'}});
  assert.equal(res.code,200);assert.equal(res.json.matches[0].result,'win');assert.equal(res.json.matches.length,1);
  const {sql,params}=calls.at(-1);
  assert.match(sql,/\(d\.player1_id=\? OR d\.player2_id=\?\)/);
  assert.match(sql,/c\.id=\?/);assert.deepEqual(params.slice(0,5),[3,3,3,3,3]);assert.equal(params[5],300);
  assert.equal(params.at(-1),51);
  const invalid=await invoke('/me/matches',{user:{id:3},query:{result:"loss OR 1=1"}});
  assert.equal(invalid.code,400);
});
test('0.16.134: estatísticas públicas expõem apenas totais e identidade autorizada',async()=>{
  const res=await invoke('/players/:id/stats',{user:{id:7},params:{id:'3'},query:{}});
  assert.equal(res.code,200);assert.equal(res.json.stats.ranked.games,5);
  assert.equal(res.json.stats.ranked.draws,1);
  assert.equal(res.json.stats.ranked.avgMinutes,8);
  assert.ok(!JSON.stringify(res.json).includes('password_hash'));
  assert.ok(!JSON.stringify(res.json).includes('diamonds'));
  const invalid=await invoke('/players/:id/stats',{params:{id:'abc'}});assert.equal(invalid.code,400);
});
