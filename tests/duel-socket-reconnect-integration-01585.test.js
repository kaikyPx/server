'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const engine=require('../src/game/ocgcore.engine');
const {createGame,applyAction,viewFor,closeGame}=engine;
const {readIndex}=require('../engine/ocgcore/catalog');
const {driver}=require('../engine/ocgcore/driver');
const clock=require('../src/sockets/duel-clock');

function harness() {
  const source=fs.readFileSync(path.join(__dirname,'../src/sockets/duel.socket.js'),'utf8');
  const emitted=[];
  const fakeRequire=id=>{
    if (id === '../game/competitive-score-floor' || id === '../game/tournament-attribute' || id === '../game/ranked-bot-policy') return require(id.replace('../','../src/'));
    if(id==='node:crypto') return require(id);
    if(id==='./duel-clock') return clock;
    if(id==='../config/database') return {pool:{execute:async()=>[[]],getConnection:async()=>{throw Error('DB mock not used')}}};
    if(id==='../middleware/auth') return {verifyToken:()=>({sub:1,username:'Jogador1'})};
    if(id==='./socket-auth') return require('../src/sockets/socket-auth');
    if(id==='../game/ocgcore.engine') return engine;
    if(id==='../game/match-rewards') return {rankedPointsForMatch:()=>0,coinsForMatch:()=>0,tournamentChipsForMatch:()=>0,patentForRating:()=>''};
    if(id==='../services/game-catalog.service') return {ensureGameCatalog:async()=>{}};
    if(id==='../services/tournament-banlist.service') return {loadTournamentBanlist:async()=>null};
    if(id==='../game/tournament-banlist') return {validateTournamentDeck:()=>({ok:true})};
    if(id==='../game/banlist') return {validateDeckCardLimits:()=>({ok:true})};
    if(id==='../game/janken') return require('../src/game/janken');
    if(id==='../services/tournament.service') return {applyTournamentMatchResult:async()=>{},markTournamentMatchActive:async()=>{},resetTournamentMatchToReady:async()=>{},broadcastTournamentUpdate:()=>{}};
    throw Error(`not stubbed ${id}`);
  };
  const mod={exports:{}};
  const ctx={require:fakeRequire,module:mod,exports:mod.exports,setTimeout,clearTimeout,Date,console:{...console,warn:()=>{},error:()=>{}},process};
  vm.runInNewContext(source+`\nmodule.exports._test={games,playerToDuel,syncDuelClock,expireDuelClock,clearDuelClockTimer};`,ctx,{filename:'duel.socket.js'});
  const observers={};
  const io={sockets:{sockets:new Map()},use:fn=>observers.auth=fn,on:(type,fn)=>{observers[type]=fn},to:()=>({emit:()=>{}})};
  mod.exports.registerDuelSocketHandlers(io);
  function socket(id,userId) {
    const events={};
    const s={id,connected:true,data:{userId,username:`Jogador${userId}`},join:()=>{},on:(event,fn)=>{events[event]=fn},emit:(event,payload)=>emitted.push({id,event,payload}),handshake:{auth:{token:'test'}}};
    io.sockets.sockets.set(id,s);
    observers.connection(s);
    return {s,events};
  }
  const index=readIndex();
  const cards=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
  const trap=index.get(74701381);
  const native={...driver,createDuel(a,e,b,f){return driver.createDuel([...a].sort((x,y)=>Number(x===trap.id)-Number(y===trap.id)),e,b,f);}};
  const g=createGame({duelId:998,user1:{id:1,username:'Jogador1'},user2:{id:2,username:'Jogador2'},deck1:[trap,...cards.slice(0,39)],deck2:cards},native);
  mod.exports._test.games.set(998,g);
  for(const id of [1,2]) mod.exports._test.playerToDuel.set(id,998);
  return {socket,io,emitted,g,t:mod.exports._test,close(){mod.exports._test.clearDuelClockTimer(998);closeGame(g);}};
}

test('refresh: desconectar não dá derrota; a mesma conta recupera a mão sem reiniciar o relógio',async()=>{
  const h=harness();
  const old=h.socket('old',1),opp=h.socket('opp',2);
  h.g.players[1].socketId='old';h.g.players[2].socketId='opp';
  h.t.syncDuelClock(h.g,Date.now());
  const initialDeadline=h.g.duelClock.deadlineAt;
  const initialHand=viewFor(h.g,1).players[1].hand.map(c=>c.id);
  old.events.disconnect();
  assert.equal(h.g.status,'active');
  assert.equal(h.g.players[1].socketId,null);
  assert.equal(h.g.duelClock.deadlineAt,initialDeadline);
  const next=h.socket('new',1);
  let ack;
  next.events['duel:resume']({},answer=>ack=answer);
  assert.equal(ack.ok,true);
  assert.equal(h.g.players[1].socketId,'new');
  const start=h.emitted.find(x=>x.id==='new' && x.event==='duel:started');
  assert.equal(start.payload.resumed,true);
  assert.equal(start.payload.state.duelClock.deadlineAt,initialDeadline);
  assert.equal(start.payload.state.viewerId,1);
  assert.deepEqual(start.payload.state.players[1].hand.map(c=>c.id),initialHand);
  assert.equal(start.payload.state.players[2].hand.length,0);
  old.events.disconnect(); // guia antiga não pode derrubar sessão reatada
  assert.equal(h.g.status,'active');
  h.close();
});

test('prazo do turno: vitória por tempo independe do socket conectado e encerra jogo',async()=>{
  const h=harness();
  h.socket('opp',2);
  h.g.players[2].socketId='opp';
  h.t.syncDuelClock(h.g,Date.now());
  h.g.duelClock.deadlineAt=Date.now()-3;
  await h.t.expireDuelClock(h.io,h.g);
  assert.equal(h.g.status,'finished');
  assert.equal(h.g.winnerId,2);
  assert.equal(h.g.winCondition,'TIMEOUT');
  assert.match(h.g.finishReason,/tempo do turno/);
  assert.equal(h.t.playerToDuel.has(1),false);
  const ended=h.emitted.find(x=>x.id==='opp'&&x.event==='duel:ended');
  assert.equal(ended.payload.winnerId,2);
  h.close();
});

test('janela de resposta vencida passa automaticamente sem conceder derrota por tempo',async()=>{
  const h=harness();
  const player=h.socket('p1',1),opponent=h.socket('p2',2);
  h.g.players[1].socketId='p1';h.g.players[2].socketId='p2';
  h.t.syncDuelClock(h.g,Date.now());
  function send(response){const id=h.g.waitingPlayerId,v=viewFor(h.g,id);const r=applyAction(h.g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.equal(r.ok,true,r.reason);}
  const prompt=viewFor(h.g,1).ocgPrompt;
  const index=prompt.setSpellTrap.findIndex(c=>c.code===74701381);assert.ok(index>=0);
  send({kind:'idle',command:'setSpellTrap',index});
  send({kind:'place',zones:[{controller:0,location:8,sequence:0}]});
  send({kind:'idle',command:'end'});
  assert.equal(viewFor(h.g,1).ocgPrompt.kind,'chainPrompt');
  h.t.syncDuelClock(h.g,Date.now());
  assert.equal(h.g.duelClock.mode,'response');
  assert.equal(h.g.duelClock.playerId,1);
  const publicClock=viewFor(h.g,1).duelClock;
  assert.equal(publicClock.responseDurationMs,30000);
  assert.ok(publicClock.remainingMs<=30000 && publicClock.remainingMs>29000);
  h.g.duelClock.deadlineAt=Date.now()-2;
  await h.t.expireDuelClock(h.io,h.g);
  assert.equal(h.g.status,'active');
  assert.equal(h.g.turn,2);
  assert.equal(h.g.activePlayerId,2);
  // O motor pode abrir outras janelas legítimas em fases sucessivas.
  for(let i=0;i<8&&h.g.duelClock.mode==='response';i++){
    assert.equal(h.g.duelClock.responseAction,'CHAIN_PASS');
    h.g.duelClock.deadlineAt=Date.now()-2;
    assert.equal(await h.t.expireDuelClock(h.io,h.g),true);
    assert.equal(h.g.status,'active');
  }
  assert.equal(h.g.duelClock.mode,'turn');
  assert.equal(h.g.duelClock.playerId,2);
  assert.ok(h.g.duelClock.deadlineAt>Date.now());
  assert.ok(h.g.log.some(x=>/não respondeu em 30 segundos/.test(x.message)));
  h.close();
});
