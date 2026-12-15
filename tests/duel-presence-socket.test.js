'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const engine=require('../src/game/ocgcore.engine');
const {createGame}=engine;
const {readIndex}=require('../engine/ocgcore/catalog');
const clock=require('../src/sockets/duel-clock');

// Presença de duelo: toda guia da conta sabe do jokenpô/duelo em andamento sem
// assumir o vínculo do duelo (isso continua sendo papel do duel:resume).
function harness() {
  const source=fs.readFileSync(path.join(__dirname,'../src/sockets/duel.socket.js'),'utf8');
  const emitted=[];
  const roomEmits=[];
  const fakeRequire=id=>{
    if(id==='node:crypto') return require(id);
    if(id==='./duel-clock') return clock;
    if(id==='../config/database') return {pool:{execute:async()=>[[]],getConnection:async()=>{throw Error('DB mock not used')}}};
    if(id==='../middleware/auth') return {verifyToken:()=>({sub:1,username:'Jogador1'})};
    if(id==='./socket-auth') return require('../src/sockets/socket-auth');
    if(id==='../game/ocgcore.engine') return engine;
    if(id==='../game/cosmetics.appearance') return require('../src/game/cosmetics.appearance');
    if(id==='../game/match-rewards') return {rankedPointsForMatch:()=>0,coinsForMatch:()=>0,tournamentChipsForMatch:()=>0,patentForRating:()=>''};
    if(id==='../services/game-catalog.service') return {ensureGameCatalog:async()=>{}};
    if(id==='../services/tournament-banlist.service') return {loadTournamentBanlist:async()=>null};
    if(id==='../game/tournament-banlist') return {validateTournamentDeck:()=>({ok:true})};
    if(id==='../game/banlist') return {validateDeckCardLimits:()=>({ok:true})};
    if(id==='../game/janken') return {isJankenChoice:()=>true,resolveJanken:()=>1};
    if(id==='../services/tournament.service') return {applyTournamentMatchResult:async()=>{},markTournamentMatchActive:async()=>{},resetTournamentMatchToReady:async()=>{},broadcastTournamentUpdate:()=>{}};
    throw Error(`not stubbed ${id}`);
  };
  const mod={exports:{}};
  const ctx={require:fakeRequire,module:mod,exports:mod.exports,setTimeout,clearTimeout,setInterval,clearInterval,Date,Promise,console:{...console,warn:()=>{},error:()=>{}},process};
  vm.runInNewContext(source+`\nmodule.exports._test={games,playerToDuel,pendingMatches,playerToPendingMatch,clearPendingMatch};`,ctx,{filename:'duel.socket.js'});
  const observers={};
  const io={sockets:{sockets:new Map()},use:fn=>observers.auth=fn,on:(type,fn)=>{observers[type]=fn},
    to:room=>({emit:(event,payload)=>roomEmits.push({room,event,payload})})};
  mod.exports.registerDuelSocketHandlers(io);
  function socket(id,userId) {
    const events={};
    const s={id,connected:true,data:{userId,username:`Jogador${userId}`},join:()=>{},on:(event,fn)=>{events[event]=fn},emit:(event,payload)=>emitted.push({id,event,payload}),handshake:{auth:{token:'test'}}};
    io.sockets.sockets.set(id,s);
    observers.connection(s);
    return {s,events};
  }
  return {socket,io,emitted,roomEmits,t:mod.exports._test};
}

function seedActiveDuel(h) {
  const cards=[...readIndex().values()].filter(c=>c.type===17&&c.alias===0&&c.level<=4).slice(0,40);
  const g=createGame({duelId:555,user1:{id:1,username:'Jogador1'},user2:{id:2,username:'Rival',avatarUrl:'/a.png'},
    deck1:cards,deck2:cards,ranked:true,ratingBefore:{1:1200,2:1340}});
  h.t.games.set(555,g);
  for(const id of [1,2]) h.t.playerToDuel.set(id,555);
  return g;
}

function seedPendingJanken(h) {
  const pending={id:'match-1',status:'choosing',round:1,ranked:false,tournamentMatchId:null,deadlineAt:Date.now()+45000,
    choices:{1:'rock'},players:[
      {userId:1,username:'Jogador1',socketId:'s1',avatarUrl:null,rating:1000,deckId:10},
      {userId:2,username:'Rival',socketId:'s2',avatarUrl:'/r.png',rating:1100,deckId:20,loadedDeck:{cards:[{id:1}]}}]};
  h.t.pendingMatches.set(pending.id,pending);
  for(const entry of pending.players) h.t.playerToPendingMatch.set(entry.userId,pending.id);
  return pending;
}

const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('conexão recebe a presença do duelo ativo com o adversário, sem vincular a guia',async(t)=>{
  const h=harness();
  const g=seedActiveDuel(h);
  t.after(()=>engine.closeGame(g));
  g.players[1].socketId='guia-jogo';
  h.socket('outra-guia',1);
  const sent=h.emitted.find(x=>x.id==='outra-guia'&&x.event==='duel:presence');
  assert.equal(sent.payload.status,'active');
  assert.equal(sent.payload.duelId,555);
  assert.equal(sent.payload.ranked,true);
  assert.deepEqual(JSON.parse(JSON.stringify(sent.payload.opponent)),{id:2,username:'Rival',avatarUrl:'/a.png',rating:1340});
  assert.equal(g.players[1].socketId,'guia-jogo');
  assert.equal(h.emitted.some(x=>x.event==='duel:session-moved'),false);
});

test('duel:presence:get responde o jokenpô pendente sem revelar escolhas nem deck do adversário',async()=>{
  const h=harness();
  seedPendingJanken(h);
  const {events}=h.socket('consulta',1);
  let ack;
  events['duel:presence:get']({},answer=>ack=answer);
  assert.equal(ack.status,'janken');
  assert.equal(ack.matchId,'match-1');
  assert.equal(ack.opponent.username,'Rival');
  assert.equal(ack.opponent.avatarUrl,'/r.png');
  assert.equal('choices' in ack,false);
  assert.equal('loadedDeck' in ack.opponent,false);
  assert.equal('socketId' in ack.opponent,false);
  assert.equal(h.t.pendingMatches.get('match-1').players[0].socketId,'s1');
});

test('sem duelo nem jokenpô a presença é none',async()=>{
  const h=harness();
  h.socket('livre',3);
  const sent=h.emitted.find(x=>x.id==='livre'&&x.event==='duel:presence');
  assert.equal(sent.payload.status,'none');
  assert.equal(sent.payload.opponent,null);
});

test('início e fim do duelo publicam a presença na room de cada conta, uma vez por tick',async(t)=>{
  const h=harness();
  seedPendingJanken(h);
  await flush();
  const jankenPush=h.roomEmits.filter(x=>x.room==='user:1');
  assert.equal(jankenPush.length,1);
  assert.equal(jankenPush.at(-1).payload.status,'janken');
  h.roomEmits.length=0;

  // Jokenpô vira duelo no mesmo tick: só o estado final é publicado.
  h.t.clearPendingMatch('match-1');
  const g=seedActiveDuel(h);
  t.after(()=>engine.closeGame(g));
  await flush();
  for(const room of ['user:1','user:2']){
    const pushes=h.roomEmits.filter(x=>x.room===room);
    assert.equal(pushes.length,1);
    assert.equal(pushes[0].payload.status,'active');
  }
  h.roomEmits.length=0;

  h.t.games.get(555).status='finished';
  for(const id of [1,2]) h.t.playerToDuel.delete(id);
  await flush();
  assert.equal(h.roomEmits.find(x=>x.room==='user:1').payload.status,'none');
  assert.equal(h.roomEmits.find(x=>x.room==='user:2').payload.status,'none');
  assert.equal(h.roomEmits.every(x=>x.event==='duel:presence'),true);
});

test('cancelar a disputa publica none para os dois duelistas',async()=>{
  const h=harness();
  seedPendingJanken(h);
  await flush();
  h.roomEmits.length=0;
  h.t.clearPendingMatch('match-1');
  await flush();
  assert.deepEqual(h.roomEmits.map(x=>[x.room,x.payload.status]).sort(),[['user:1','none'],['user:2','none']]);
});
