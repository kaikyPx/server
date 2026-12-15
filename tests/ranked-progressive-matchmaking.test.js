'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const mm=require('../src/game/ranked-matchmaking');
const bot=require('../src/game/ranked-bot-policy');
const now=1_000_000;
const e=(userId,rating,wait=0,ranked=true)=>({userId,rating,queuedAt:now-wait,ranked,socketId:`s${userId}`});
const ratings=[0,801,2001,3501,5001,8001];
const expected=(i,j)=>Math.abs(i-j)<=1||(i>=3&&j>=3);
test('Todas as 36 combinações de patentes: imediata e limite máximo permanente',()=>{
 for(let i=0;i<6;i++)for(let j=0;j<6;j++){
  assert.equal(mm.canPair(e(1,ratings[i]),e(2,ratings[j]),now),i===j,`${i}/${j} inicial`);
  assert.equal(mm.canPair(e(1,ratings[i],900_000),e(2,ratings[j],900_000),now),expected(i,j),`${i}/${j} limite`);
 }
});
test('15s exatos liberam vizinhos próximos (600 pontos inclusivos)',()=>{
 assert.equal(mm.canPair(e(1,800,14999),e(2,1400,14999),now),false);
 assert.equal(mm.canPair(e(1,800,15000),e(2,1400,15000),now),true);
 assert.equal(mm.canPair(e(1,800,15000),e(2,1401,15000),now),false);
});
test('30s exatos liberam qualquer pontuação nas patentes adjacentes',()=>{
 assert.equal(mm.canPair(e(1,0,29999),e(2,2000,29999),now),false);
 assert.equal(mm.canPair(e(1,0,30000),e(2,2000,30000),now),true);
 assert.equal(mm.canPair(e(1,0,30000),e(2,2001,30000),now),false);
});
test('60s exatos liberam Mestre/Faraó, sem limite de pontos no grupo avançado',()=>{
 assert.equal(mm.canPair(e(1,3501,59999),e(2,50000,59999),now),false);
 assert.equal(mm.canPair(e(1,3501,60000),e(2,50000,60000),now),true);
 assert.equal(mm.canPair(e(1,3500,900000),e(2,50000,900000),now),false);
 assert.equal(mm.canPair(e(1,8001),e(2,50000),now),true);
});
test('Expansão bilateral: a espera de um jogador não força o recém-chegado',()=>{
 for(const [a,b,t] of [[800,801,15000],[0,2000,30000],[3501,8001,60000]]){
  assert.equal(mm.canPair(e(1,a,900000),e(2,b,t-1),now),false);
  assert.equal(mm.canPair(e(1,a,t-1),e(2,b,900000),now),false);
  assert.equal(mm.canPair(e(1,a,900000),e(2,b,t),now),true);
 }
});
test('Mesmo jogador, modos diferentes e pontos inválidos não passam',()=>{
 assert(!mm.canPair(e(1,100),e(1,100),now));assert(!mm.canPair(e(1,100),e(2,100,0,false),now));
 for(const bad of [null,undefined,NaN,Infinity,-1,''])assert(!mm.canPair(e(1,bad),e(2,0),now));
 assert(mm.canPair(e(1,0,0,false),e(2,30000,0,false),now));
});
test('Mesma patente preferida; espera antiga só prioriza pares permitidos',()=>{
 const player=e(4,800,60000);
 assert.equal(mm.pickOpponent([e(1,801,60000),e(2,700,60000),e(3,8001,900000)],player,now),1);
 assert.equal(mm.pickOpponent([e(1,801,190000),e(2,700,60000),e(3,8001,900000)],player,now),0);
 assert.equal(mm.pickOpponent([e(3,8001,900000)],player,now),-1);
 assert.equal(mm.pickWaitingPair([e(1,0,900000),e(2,8001,900000)],now),null);
});
test('Bot opcional aos 30s continua independente da patente e da expansão',()=>{
 const config={enabled:true,rankedEnabled:true,bots:[{enabled:true}]};
 assert(!bot.canOffer(e(1,8001,29999),config,now));assert(bot.canOffer(e(1,8001,30000),config,now));
 assert(!bot.canOffer(e(1,8001,60000),{...config,rankedEnabled:false},now));
 assert.deepEqual(bot.rewards(true),{ratingChange:10,coinsEarned:200});
});
const source=fs.readFileSync(path.join(__dirname,'../src/sockets/duel.socket.js'),'utf8');
test('Reavaliação real da fila com relógio e sockets simulados, sem chegada de novo jogador',async()=>{
 const queue=[e(1,3501),e(2,8001),e(3,0),e(4,8001)];
 // Separar o outro Faraó: a dupla Faraó/Faraó é escolhida imediatamente.
 const pairs=[],offers=[];let time=now;
 const sockets=new Map(queue.map(p=>[p.socketId,{connected:true,data:{userId:p.userId},emit(){}}]));
 const start=source.indexOf('async function drainWaitingQueue(io){'),end=source.indexOf('function registerDuelSocketHandlers(io)',start);
 assert(start>=0&&end>start);
 const drain=vm.runInNewContext(source.slice(start,end)+'\ndrainWaitingQueue',{queue,Date:{now:()=>time},require:id=>{assert.equal(id,'../game/ranked-matchmaking');return mm;},prepareMatch:async(_io,a,b)=>pairs.push([a.userId,b.userId]),offerRankedBot:(_io,a)=>offers.push(a.userId),botConfig:()=>({}),aiEnabled:()=>false});
 const io={sockets:{sockets}};
 await drain(io);assert.deepEqual(pairs,[[2,4]]);
 queue.push({...e(5,8001),queuedAt:now});sockets.set('s5',{connected:true,data:{userId:5},emit(){}});
 time=now+59999;await drain(io);assert.equal(pairs.length,1);
 time=now+60000;await drain(io);assert.deepEqual(pairs,[[2,4],[1,5]]);assert.equal(queue.length,1);assert.equal(queue[0].userId,3);assert(offers.includes(3));
});
test('A preparação do jokenpô revalida os pontos lidos do servidor',async()=>{
 const start=source.indexOf('async function prepareMatch(io, entry1, entry2)'),end=source.indexOf('async function startResolvedMatch(',start);assert(start>=0&&end>start);
 const emitted=[];const a=e(1,800,60000),b=e(2,801,60000);a.deckId=b.deckId=1;
 const prepare=vm.runInNewContext(source.slice(start,end)+'\nprepareMatch',{Date:{now:()=>now},loadDeckForDuel:async()=>({cards:[]}),pool:{execute:async()=>[[{id:1,username:'A',rating:0},{id:2,username:'B',rating:8001}]]},require:id=>{assert.equal(id,'../game/ranked-matchmaking');return mm;}});
 const sockets=new Map([a,b].map(p=>[p.socketId,{emit:(event,data)=>emitted.push({event,data})}]));
 const result=await prepare({sockets:{sockets}},a,b);assert.equal(result.ok,false);assert.match(result.error,/patentes mudaram/);assert.equal(emitted.length,2);assert(emitted.every(x=>x.event==='match:error'));
});
