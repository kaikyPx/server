'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const source = fs.readFileSync(path.join(root,'src/sockets/duel.socket.js'),'utf8');
const janken = require('../src/game/janken');

function harness() {
 const events=[],started=[],module={exports:{}};
 const requireMock = name => {
   if(name==='../game/janken')return janken;
   if(name==='node:crypto')return require(name);
   if(name==='../config/database')return {pool:{execute:async()=>[[]]}};
   if(name==='../middleware/auth')return {verifyToken:()=>({sub:1,username:'Alice'})};
   if(name==='../game/ocgcore.engine')return {createGame:()=>({}),applyAction:()=>({ok:true}),completePendingActivationReveal:()=>{},viewFor:()=>({}),PHASE_LABELS:{},ACTIVATION_REVEAL_DELAY_MS:700};
   if(name==='../game/match-rewards')return {};
   if(name==='../services/game-catalog.service')return {};
   if(name==='../services/tournament-banlist.service')return {loadTournamentBanlist:async()=>null};
   if(name==='../game/tournament-banlist')return {validateTournamentDeck:()=>({ok:true})};
   if(name==='../game/banlist')return {};
   if(name==='./duel-clock')return {syncDuelClock:()=>{},clockExpired:()=>false};
   if(name==='./socket-auth')return {socketSessionToken:h=>h?.auth?.token||''};
   if(name==='../services/tournament.service')return {};
   throw Error('Unexpected dependency '+name);
 };
 const sandbox={module,exports:module.exports,require:requireMock,setTimeout:(fn,ms)=>setTimeout(fn,ms===1100?0:ms),clearTimeout,Date,console};
 vm.runInNewContext(`${source}\nstartResolvedMatch=async(_io,pending,firstPlayerId)=>{module.exports.started.push({matchId:pending.id,firstPlayerId});};\nmodule.exports.started=[];\nmodule.exports.private={pendingMatches,playerToPendingMatch,settleJankenRound,handleJankenTurnDecision,expireJankenTurnDecision,resumePendingJanken,clearPendingMatch};`,sandbox);
 const socketA={id:'a',data:{userId:1},connected:true,emit:(event,payload)=>events.push({userId:1,event,payload})};
 const socketB={id:'b',data:{userId:2},connected:true,emit:(event,payload)=>events.push({userId:2,event,payload})};
 const io={sockets:{sockets:new Map([['a',socketA],['b',socketB]])}};
 const pending={id:'janken-169',status:'choosing',round:1,choices:{1:'rock',2:'scissors'},
  players:[{userId:1,username:'Alice',socketId:'a',deckboxKey:'deckbox_pharaoh',avatarUrl:'/uploads/avatars/abcd.png',rating:1100},
   {userId:2,username:'Bob',socketId:'b',deckboxKey:'deckbox_obsidian',rating:1300}]};
 const t=module.exports.private;t.pendingMatches.set(pending.id,pending);
 t.playerToPendingMatch.set(1,pending.id);t.playerToPendingMatch.set(2,pending.id);
 return {t,io,pending,events,started:module.exports.started,socketA,socketB,cleanup:()=>t.clearPendingMatch(pending.id)};
}
const step=()=>new Promise(r=>setTimeout(r,10));

test('o vencedor escolhe jogar segundo; o primeiro turno é do adversário',async()=>{
 const h=harness();try{
  await h.t.settleJankenRound(h.io,h.pending);
  assert.equal(h.pending.status,'deciding');
  assert.equal(h.pending.jankenWinnerId,1);
  assert.ok(h.pending.deadlineAt > Date.now());
  assert.equal(h.started.length,0);
  let response;
  await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'second'},value=>response=value);
  await step();
  assert.equal(response.ok,true);
  assert.equal(h.started.length,1);
  assert.equal(h.started[0].firstPlayerId,2);
  assert.equal(h.pending.status,'resolved');
  assert.equal(h.pending.winnerTurnChoice,'second');
  assert.equal(h.events.filter(e=>e.event==='duel:janken:turn-selected').length,2);
  assert.equal(h.events.find(e=>e.event==='duel:janken:turn-selected').payload.firstPlayerId,2);
 }finally{h.cleanup()}
});

test('o vencedor também pode escolher começar; clique duplicado não reinicia o duelo',async()=>{
 const h=harness();try{
  await h.t.settleJankenRound(h.io,h.pending);
  let ack;await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'first'},x=>ack=x);
  await step();
  assert.equal(ack.ok,true);assert.equal(h.started.length,1);assert.equal(h.started[0].firstPlayerId,1);
  await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'second'},x=>ack=x);
  assert.equal(ack.ok,false);assert.equal(h.started.length,1);
 }finally{h.cleanup()}
});

test('perdedor, sessões antigas e escolhas inválidas não definem a ordem',async()=>{
 const h=harness();try{
  await h.t.settleJankenRound(h.io,h.pending);
  let ack;
  await h.t.handleJankenTurnDecision(h.io,h.socketB,{matchId:h.pending.id,order:'second'},x=>ack=x);
  assert.match(ack.error,/Somente o vencedor/);
  await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'random'},x=>ack=x);
  assert.match(ack.error,/Escolha começar/);
  await h.t.handleJankenTurnDecision(h.io,{id:'old',data:{userId:1}},{matchId:h.pending.id,order:'first'},x=>ack=x);
  assert.match(ack.error,/sessão atual/);
  assert.equal(h.pending.status,'deciding');assert.equal(h.started.length,0);
 }finally{h.cleanup()}
});

test('prazo de 25s escolhe começar por padrão e ignora decisão atrasada',async()=>{
 const h=harness();try{
  await h.t.settleJankenRound(h.io,h.pending);
  assert.equal(janken.JANKEN_TURN_DECISION_MS,25000);
  h.pending.deadlineAt=Date.now()-1;
  assert.equal(await h.t.expireJankenTurnDecision(h.io,h.pending),true);
  await step();
  assert.equal(h.started.length,1);assert.equal(h.started[0].firstPlayerId,1);
  assert.equal(h.events.find(e=>e.event==='duel:janken:turn-selected').payload.automatic,true);
  let ack; await h.t.handleJankenTurnDecision(h.io,h.socketA,{matchId:h.pending.id,order:'second'},x=>ack=x);
  assert.equal(ack.ok,false);assert.equal(h.started.length,1);
 }finally{h.cleanup()}
});

test('reconexão preserva as fotos e deckboxes e a escolha de quem começa',async()=>{
 const h=harness();try{
  await h.t.settleJankenRound(h.io,h.pending);
  const resumed={id:'a2',data:{userId:1},emit:(event,payload)=>h.events.push({userId:1,event,payload})};
  h.io.sockets.sockets.set('a2',resumed);
  let ack;assert.equal(h.t.resumePendingJanken(h.io,resumed,value=>ack=value),true);
  assert.equal(ack.pendingJanken,true);
  const ready=h.events.filter(e=>e.event==='match:ready').at(-1).payload;
  assert.equal(ready.me.deckboxKey,'deckbox_pharaoh');
  assert.equal(ready.opponent.deckboxKey,'deckbox_obsidian');
  assert.equal(ready.me.avatarUrl,'/uploads/avatars/abcd.png');
  assert.equal(ready.result.winnerId,1);
  assert.equal(ready.deadlineAt,h.pending.deadlineAt);
  let reply;await h.t.handleJankenTurnDecision(h.io,resumed,{matchId:h.pending.id,order:'second'},x=>reply=x);
  await step();assert.equal(reply.ok,true);assert.equal(h.started[0].firstPlayerId,2);
 }finally{h.cleanup()}
});

test('o adversário só vê que o jogador escolheu, nunca a mão antes da revelação',()=>{
 assert.match(source,/publicJankenPlayer\(entry\)/);
 assert.match(source,/deckboxKey: entry\.deckboxKey \|\| null/);
 assert.match(source,/opponentReady: Boolean\(opponent && pending\.choices\[opponent\.userId\]\)/);
 assert.match(source,/winnerTurnChoice: pending\.winnerTurnChoice/);
 assert.doesNotMatch(source,/playerSocket\.emit\('duel:janken:update',[\s\S]{0,350}choices: pending\.choices/);
});
