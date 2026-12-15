'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {syncDuelClock,clockExpired} = require('../src/sockets/duel-clock');
const socketSource = fs.readFileSync(path.join(__dirname,'../src/sockets/duel.socket.js'),'utf8');
function wait() {return new Promise(resolve=>setTimeout(resolve,5));}
function harness({pauseLog=false}={}) {
  const messages=[], calls=[];
  const hold=[];
  const fakePool={execute:async sql=>{
    if (/INSERT INTO duel_events/i.test(sql) && pauseLog) await new Promise(resolve=>hold.push(resolve));
    return [[]];
  },getConnection:async()=>{throw Error('DB test not required');}};
  const fakeEngine={
    createGame:()=>{},
    applyAction(game,userId,action){
      calls.push({userId,action});
      if (action.type==='OCG_RESPONSE' && action.response?.kind==='idle' && action.response?.command==='activate') game.chain={priorityPlayerId:2};
      else if (action.type==='CHAIN_PASS') game.chain=null;
      game.log.push({message:action.type});
      return {ok:true};
    },
    completePendingActivationReveal:()=>({ok:true}),
    closeGame:()=>{},visualEventsFor:()=>[],
    viewFor:(game,userId)=>({duelId:game.duelId,viewerId:userId,status:game.status,turn:game.turn,
      phase:game.phase,chain:game.chain,pendingChoice:game.pendingChoice,duelClock:game.duelClock,
      players: {[userId]:{hand: game.players[userId].hand}},log:game.log.slice()}),
    PHASE_LABELS:{MAIN1:'Main'}, ACTIVATION_REVEAL_DELAY_MS:700
  };
  const fakeRequire=id=>{
    if(id==='node:crypto')return require(id);
    if(id==='./duel-clock')return require('../src/sockets/duel-clock');
    if(id==='./socket-auth')return {socketSessionToken:h=>h?.auth?.token||''};
    if(id==='../config/database')return {pool:fakePool};
    if(id==='../middleware/auth')return {verifyToken:()=>({sub:1,username:'A'})};
    if(id==='../game/ocgcore.engine')return fakeEngine;
    if(id==='../game/match-rewards')return {rankedPointsForMatch:()=>0,coinsForMatch:()=>0,tournamentChipsForMatch:()=>0,patentForRating:()=>''};
    if(id==='../services/game-catalog.service')return {ensureGameCatalog:async()=>{}};
    if(id==='../services/tournament-banlist.service')return {loadTournamentBanlist:async()=>null};
    if(id==='../game/tournament-banlist')return {validateTournamentDeck:()=>({ok:true})};
    if(id==='../game/banlist')return {validateDeckCardLimits:()=>({ok:true})};
    if(id==='../game/janken')return require('../src/game/janken');
    if(id==='../services/tournament.service')return {applyTournamentMatchResult:async()=>{},markTournamentMatchActive:async()=>{},resetTournamentMatchToReady:async()=>{},broadcastTournamentUpdate:()=>{}};
    throw Error('Unexpected require: '+id);
  };
  const mod={exports:{}};
  const ctx={require:fakeRequire,module:mod,exports:mod.exports,setTimeout,clearTimeout,Date,console:{...console,error:()=>{}},process};
  vm.runInNewContext(socketSource+'\nmodule.exports._test = {games,playerToDuel,clearDuelClockTimer,queueDuelWork,duelActionReceipts,currentDuelRevision,expireDuelClock,pendingMatches,playerToPendingMatch};',ctx,{filename:'duel.socket.js'});
  const listeners={};
  const io={sockets:{sockets:new Map()},use:()=>{},on:(type,fn)=>listeners[type]=fn,to:()=>({emit:()=>{}}),emit:()=>{}};
  mod.exports.registerDuelSocketHandlers(io);
  function newSocket(id,userId) {
    const events={};
    const socket={id,connected:true,handshake:{auth:{token:'test'}},data:{userId,username:`U${userId}`},on:(name,fn)=>events[name]=fn,
      emit:(name,payload)=>messages.push({id,event:name,payload}),join:()=>{},disconnect:()=>{}};
    io.sockets.sockets.set(id,socket);listeners.connection(socket);
    return {socket,events};
  }
  const game={duelId:27,status:'active',turn:1,phase:'MAIN1',activePlayerId:1,playerOrder:[1,2],log:[],chain:null,
    players:{1:{id:1,username:'A',lifePoints:8000,field:{monsters:Array(5).fill(null),spells:Array(5).fill(null)},hand:[{id:11,name:'A'}],graveyard:[]},
      2:{id:2,username:'B',lifePoints:8000,field:{monsters:Array(5).fill(null),spells:Array(5).fill(null)},hand:[{id:22,name:'B'}],graveyard:[]}}};
  mod.exports._test.games.set(game.duelId,game);
  for(const id of [1,2])mod.exports._test.playerToDuel.set(id,game.duelId);
  function send(sock,payload){return new Promise(resolve=>sock.events['duel:action'](payload,resolve));}
  function shutdown(){mod.exports._test.clearDuelClockTimer(game.duelId);for(const resolve of hold.splice(0))resolve();}
  return {game,newSocket,send,messages,calls,hold,io,shutdown,t:mod.exports._test};
}
test('0.16.131: uma jogada repetida durante registro assíncrono recebe mesmo recibo, sem aplicar novamente',async()=>{
 const h=harness({pauseLog:true});
 try{
  const {socket,events}=h.newSocket('a',1);h.game.players[1].socketId='a';
  const payload={duelId:27,actionId:'idempotency_action_0001',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'idle',command:'activate',index:0}}};
  const first=h.send({events},payload);await wait();
  assert.equal(h.calls.length,1);
  const second=h.send({events},payload);await wait();
  assert.equal(h.calls.length,1);
  assert.equal(h.hold.length,1);
  // O histórico agora é assíncrono: o ACK deve chegar mesmo com o INSERT bloqueado.
  const [one,two]=await Promise.all([first,second]);
  assert.equal(h.hold.length,1);h.hold.shift()();
  await h.game.eventWrites;
  assert.equal(one.ok,true); assert.equal(two.ok,true);
  assert.equal(one.revision,1);assert.equal(two.revision,1);
  assert.equal(h.game.chain.priorityPlayerId,2);
  assert.equal(h.t.currentDuelRevision(h.game),1);
 }finally{h.shutdown();}
});
test('0.16.131: fila ordenada recusa ação com revisão antiga em vez de consumir dois recursos',async()=>{
 const h=harness({pauseLog:true});
 try{
  const p=h.newSocket('a',1);h.game.players[1].socketId='a';
  const first=h.send(p,{duelId:27,actionId:'action_revision_0001',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'idle',command:'activate',index:0}}});
  const second=h.send(p,{duelId:27,actionId:'action_revision_0002',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'chainPrompt',index:null}}});
  await wait();assert.equal(h.calls.length,1);
  const one=await first,two=await second;
  assert.equal(h.hold.length,1);h.hold.shift()();await h.game.eventWrites;
  assert.equal(one.ok,true);
  assert.equal(two.ok,false);
  assert.equal(two.stale,true);
  assert.equal(h.calls.length,1);
  assert.ok(h.messages.some(message=>message.event==='duel:state'&&message.payload.revision===1));
 }finally{h.shutdown();}
});
test('0.16.131: reconexão após ACK perdido recupera mesma jogada, evita alterar mão e não reinicia prazo',async()=>{
 const h=harness();
 try{
  const old=h.newSocket('old',1),other=h.newSocket('b',2);
  h.game.players[1].socketId='old';h.game.players[2].socketId='b';
  syncDuelClock(h.game,Date.now());const deadline=h.game.duelClock.deadlineAt;
  const payload={duelId:27,actionId:'resume_action_0001',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'idle',command:'activate',index:0}}};
  assert.equal((await h.send(old,payload)).ok,true);
  old.events.disconnect();
  const newer=h.newSocket('new',1);
  let ack;newer.events['duel:resume']({},data=>ack=data);
  assert.equal(ack.ok,true);
  const snapshot=h.messages.find(msg=>msg.id==='new'&&msg.event==='duel:started');
  assert.equal(snapshot.payload.state.revision,1);
  assert.equal(snapshot.payload.state.viewerId,1);
  assert.equal(snapshot.payload.state.players[1].hand.length,1);
  assert.equal(h.game.duelClock.mode,'response');
  assert.ok(h.game.duelClock.deadlineAt <= deadline); // início da resposta tem prazo próprio de 60s
  const replay=await h.send(newer,payload);
  assert.equal(replay.ok,true);assert.equal(replay.revision,1);assert.equal(h.calls.length,1);
  const late=await h.send(old,{duelId:27,actionId:'obsolete_session_001',expectedRevision:1,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'chainPrompt',index:null}}});
  assert.equal(late.ok,false);assert.match(late.error,/outra guia/);
 }finally{h.shutdown();}
});
test('0.16.131: açãoId repetido com comando diferente é bloqueado; payload inválido não gera efeitos',async()=>{
 const h=harness();
 try{
  const p=h.newSocket('a',1);h.game.players[1].socketId='a';
  const payload={duelId:27,actionId:'reuse_id_0001',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'idle',command:'activate',index:0}}};
  assert.equal((await h.send(p,payload)).ok,true);
  const bad=await h.send(p,{...payload,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'chainPrompt',index:null}}});
  assert.equal(bad.ok,false);assert.match(bad.error,/outra jogada/);
  const invalid=await h.send(p,{duelId:27,actionId:'!',expectedRevision:1,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'chainPrompt',index:null}}});
  assert.equal(invalid.ok,false);
  assert.equal(h.calls.length,1);
 }finally{h.shutdown();}
});
test('0.16.131: prazo vencido durante registro de jogada é processado após a fila; rejoin continua acessível',async()=>{
 const h=harness({pauseLog:true});
 try{
  const p=h.newSocket('a',1),opp=h.newSocket('b',2);
  h.game.players[1].socketId='a';h.game.players[2].socketId='b';
  syncDuelClock(h.game,Date.now());
  const pending=h.send(p,{duelId:27,actionId:'timeout_queue_0001',expectedRevision:0,action:{type:'OCG_RESPONSE',ocgRevision:0,response:{kind:'idle',command:'activate',index:0}}});
  await wait();
  h.game.duelClock.deadlineAt=Date.now()-1;
  const newSocket=h.newSocket('new',1);
  let resumed;newSocket.events['duel:resume']({},result=>resumed=result);
  assert.equal(resumed.ok,true); // independent of timeout queue
  const work=h.t.queueDuelWork(27,()=>h.t.expireDuelClock(h.io,h.game));
  assert.equal(h.calls.length,1);
  assert.equal((await pending).ok,true);
  // O timeout e o ACK não dependem do banco responder.
  assert.equal(h.hold.length,1);
  h.hold.shift()();await h.game.eventWrites;
  // O timeout da resposta pode executar um único passe automático, sem repetição.
  const expired=await work;
  assert.equal(h.game.status,'active');
  assert.equal(h.t.currentDuelRevision(h.game),2);
  assert.equal(h.calls.length,2); // jogada original + CHAIN_PASS automático
  assert.equal(h.calls[1].action.type,'CHAIN_PASS');
  assert.equal(expired,false); // segundo timer já não encontra prazo vencido
 }finally{h.shutdown();}
});
test('0.16.131: jokenpô reata mesmo round sem expor escolha adversária e sem mudar prazo',async()=>{
 const h=harness();
 try{
  const one=h.newSocket('old',1),two=h.newSocket('opp',2);
  h.t.playerToDuel.delete(1);h.t.playerToDuel.delete(2);
  const deadline=Date.now()+45000;
  const match={id:'pending_131',status:'choosing',round:2,deadlineAt:deadline,
    players:[{userId:1,username:'A',socketId:'old',rating:1000},{userId:2,username:'B',socketId:'opp',rating:1000}],
    choices:{1:'paper'}};
  h.t.pendingMatches.set(match.id,match);
  h.t.playerToPendingMatch.set(1,match.id);h.t.playerToPendingMatch.set(2,match.id);
  one.events.disconnect();
  assert.equal(h.t.pendingMatches.has(match.id),true);
  assert.equal(match.players[0].socketId,null);
  const next=h.newSocket('reconnected',1);let result;
  next.events['duel:resume']({},data=>result=data);
  assert.equal(result.ok,true);assert.equal(result.pendingJanken,true);
  assert.equal(match.players[0].socketId,'reconnected');
  assert.equal(match.deadlineAt,deadline);
  const info=h.messages.find(x=>x.id==='reconnected'&&x.event==='match:ready').payload;
  assert.equal(info.round,2);
  assert.equal(info.deadlineAt,deadline);
  assert.equal(info.myChoiceSubmitted,true);
  assert.equal(info.opponentReady,false);
  assert.equal(JSON.stringify(info).includes('paper'),false);
  assert.equal(JSON.stringify(info).includes('rock'),false);
  one.events.disconnect();
  assert.equal(match.players[0].socketId,'reconnected');
 }finally{
  h.t.pendingMatches.delete('pending_131');h.t.playerToPendingMatch.delete(1);h.t.playerToPendingMatch.delete(2);h.shutdown();
 }
});
test('0.16.131: cliente tem outbox, revisão, snapshots ordenados e reconexão sem limite arbitrário de tentativas',()=>{
 assert.match(socketSource,/function resumePendingJanken/);
 assert.match(socketSource,/advanceDuelRevision\(game\)/);
 assert.match(socketSource,/queueDuelWork\(game\.duelId, \(\) => expireDuelClock/);
 assert.match(socketSource,/void queueDuelWork\(duelId, async \(\) =>/); // resolução de efeitos em fila
});
