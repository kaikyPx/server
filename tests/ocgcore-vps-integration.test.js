'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');const {createRequire}=require('node:module');
const sourceFile=path.resolve(__dirname,'../src/sockets/duel.socket.js');const realRequire=createRequire(sourceFile);
const engine=require('../src/game/ocgcore.engine');const clock=require('../src/sockets/duel-clock');const {readIndex}=require('../engine/ocgcore/catalog');
const cards=[...readIndex().values()].filter(c=>c.type===17&&c.alias===0&&c.level<=4).slice(0,80);
function harness(ranked=false){
 const messages=[],handlers={},writes=[],rows={11:{id:11,rating:1000,coins:1000,tournament_chips:0},22:{id:22,rating:1000,coins:1000,tournament_chips:0}};let applied=false,commits=0;
 const conn={beginTransaction:async()=>{},commit:async()=>{commits++},rollback:async()=>{},release:()=>{},execute:async(sql,args=[])=>{
   writes.push([sql,args]);if(sql.includes('FROM duels WHERE id='))return [[{player1_id:11,player2_id:22,ranked:Number(ranked),result_applied:Number(applied),tournament_match_id:null}]];
   if(sql.includes('FROM users WHERE id IN'))return [[{...rows[11]},{...rows[22]}]];
   if(sql.startsWith('UPDATE users SET rating=')){const [rating,coins,chips,id]=args;rows[id].rating=rating;rows[id].coins+=coins;rows[id].tournament_chips+=chips;return [{}];}
   if(sql.includes('FROM clan_members'))return [[]];if(sql.startsWith('UPDATE duels SET status='))applied=true;return [[]];
 }};
 const pool={execute:async(sql,args=[])=>{writes.push([sql,args]);return [[]]},getConnection:async()=>conn};
 const fakeRequire=id=>id==='../config/database'?{pool}:id==='../services/tournament.service'?{resetTournamentMatchToReady:async()=>{},applyTournamentMatchResult:async()=>{},broadcastTournamentUpdate:()=>{}}:realRequire(id);
 const mod={exports:{}};vm.runInNewContext(fs.readFileSync(sourceFile,'utf8')+'\nmodule.exports._test={games,playerToDuel,clearDuelClockTimer,expireDuelClock,persistDuelResult};',{module:mod,exports:mod.exports,require:fakeRequire,setTimeout,clearTimeout,setInterval,clearInterval,Date,process,console},{filename:sourceFile});
 const io={sockets:{sockets:new Map()},use:()=>{},on:(e,fn)=>handlers[e]=fn,to:()=>({emit:()=>{}}),emit:()=>{}};mod.exports.registerDuelSocketHandlers(io);
 const g=engine.createGame({duelId:812,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:cards.slice(0,40),deck2:cards.slice(40),ranked});
 const t=mod.exports._test;t.games.set(812,g);for(const id of g.playerOrder)t.playerToDuel.set(id,812);clock.syncDuelClock(g);
 function connect(id,user){const events={};const s={id,data:{userId:user,username:`U${user}`},connected:true,join:()=>{},on:(e,fn)=>events[e]=fn,emit:(e,p)=>messages.push({id,e,p})};io.sockets.sockets.set(id,s);handlers.connection(s);return {s,events};}
 const a=connect('a',11),b=connect('b',22),other=connect('other',33);g.players[11].socketId='a';g.players[22].socketId='b';
 const send=(s,p)=>new Promise(resolve=>s.events['duel:action'](p,resolve));const make=(id,cmd)=>({duelId:812,actionId:id,expectedRevision:g.duelRevision,action:{type:'OCG_RESPONSE',ocgRevision:engine.viewFor(g,11).ocgRevision,response:cmd}});
 return {a,b,other,g,t,io,send,make,connect,messages,writes,rows,commits:()=>commits,close:()=>{t.clearDuelClockTimer(812);engine.closeGame(g)}};
}
test('VPS: ação nativa pelo handler, duplicata, revisão, privacidade e reconexão',async()=>{const h=harness();try{
 const p=h.make('native_action_001',{kind:'idle',command:'summon',index:0});
 assert.equal((await h.send(h.other,p)).ok,false);assert.equal((await h.send(h.b,p)).ok,false);
 const [a,b]=await Promise.all([h.send(h.a,p),h.send(h.a,p)]);assert.equal(a.ok,true);assert.equal(b.ok,true);assert.equal(h.g.duelRevision,1);
 assert.equal((await h.send(h.a,{...p,actionId:'native_stale_001'})).stale,true);
 const old=await h.send(h.a,{duelId:812,actionId:'legacy_summon_01',expectedRevision:1,action:{type:'SUMMON',handIndex:0}});assert.equal(old.ok,false);
 const before=h.g.duelClock.deadlineAt;h.a.events.disconnect();const next=h.connect('new',11);let ack;next.events['duel:resume']({},r=>ack=r);assert.equal(ack.ok,true);assert.equal(h.g.duelClock.deadlineAt,before);
 const state=h.messages.find(x=>x.id==='new'&&x.e==='duel:started').p.state;assert.equal(state.viewerId,11);assert.equal(state.players[22].hand.length,0);assert.equal(state.players[22].handCount,5);assert.equal(state.revision,1);assert.ok(!h.messages.some(x=>x.id==='other'&&x.e==='duel:state'));
 }finally{h.close()}});
test('VPS: desistência ranqueada aplica recompensa uma vez; recibo duplicado e persistência repetida',async()=>{const h=harness(true);try{
 const p={duelId:812,actionId:'surrender_native_01',expectedRevision:0,action:{type:'SURRENDER'}};assert.equal((await h.send(h.a,p)).ok,true);assert.equal((await h.send(h.a,p)).ok,true);assert.equal(h.g.winnerId,22);assert.equal(h.g.resultPersistenceError,false);assert.equal(h.g.resultRewards[22].applied,true);assert.equal(h.writes.filter(([q])=>q.startsWith('UPDATE users SET rating=')).length,2);const coins=h.rows[22].coins;await h.t.persistDuelResult(h.g,812,h.io);assert.equal(h.rows[22].coins,coins);assert.equal(h.writes.filter(([q])=>q.startsWith('UPDATE users SET rating=')).length,2);assert.equal(h.t.playerToDuel.has(11),false);
 }finally{h.close()}});
test('VPS: partida abortada não concede recompensas nem pontuação',async()=>{const h=harness(true);try{h.g.status='finished';h.g.winCondition='ENGINE_ABORT';h.g.winnerId=null;await h.t.persistDuelResult(h.g,812,h.io);assert.equal(h.rows[11].coins,1000);assert.equal(h.rows[22].rating,1000);assert.equal(h.writes.length,1);assert.match(h.writes[0][0],/abandoned/);}finally{h.close()}});
