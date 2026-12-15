'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ai=require('../src/game/casual-ai');const {readIndex,playable}=require('../engine/ocgcore/catalog');const {createGame,viewFor,applyAction,closeGame}=require('../src/game/ocgcore.engine');
const {encodeResponse}=require('../engine/ocgcore/dist/responses');const index=readIndex();
const names=['Gemini Elf','Mechanicalchaser','La Jinn the Mystical Genie of the Lamp','Summoned Skull','Sangan','Witch of the Black Forest','Mystic Tomato','Man-Eater Bug','Magician of Faith','Penguin Soldier','Wall of Illusion','Goblin Attack Force','Harpie\'s Brother','Dark Hole','Heavy Storm','Mystical Space Typhoon','Monster Reborn','Swords of Revealing Light','Axe of Despair','Fissure','Mirror Force','Trap Hole','Magic Cylinder','Call of the Haunted','Dust Tornado','Waboku'];
const rows=[...index.values()].filter(c=>names.includes(c.name)).map(c=>({id:c.id,name:c.name}));
const deck=ai.makeDeck(rows,index,playable);
test('casual only, exact threshold; never tournament',()=>{assert(!ai.eligibleWait({ranked:false,queuedAt:0},19999));assert(ai.eligibleWait({ranked:false,queuedAt:0},20000));assert(!ai.eligibleWait({ranked:true,queuedAt:0},999999));assert(!ai.eligibleWait({ranked:false,queuedAt:0,tournamentId:1},999999));});
test('legal 40-card curated deck',()=>{assert.equal(deck.cards.length,40);assert(deck.cards.every(c=>rows.some(r=>r.id===c.id)));});
test('battle evaluator values lethal and penalizes losing combat',()=>{assert(ai.battleValue({atk:2000},null,1500)>100);assert(ai.battleValue({atk:1000},{atk:2500,position:'attack',id:1},8000)<0);assert(ai.battleValue({atk:2500},{atk:1000,position:'attack',id:1},8000)>0);});
test('native AI vs AI: legal decisions, no hidden opposing hand, 12 games',()=>{let done=0,steps=0,maxMs=0;const outcomes={};for(let i=0;i<12;i++){const game=createGame({duelId:9000+i,user1:{id:1,username:'a'},user2:{id:2,username:'b'},deck1:deck.cards,deck2:deck.cards});try{const memory={};for(let k=0;k<1500&&game.status==='active';k++){const actor=game.waitingPlayerId,v=viewFor(game,actor),other=v.players[actor===1?2:1];if(memory[actor]?.turn===v.turn)v.aiContext=memory[actor];assert.equal(other.hand.length,0);const start=performance.now();const r=ai.choose(v,index);maxMs=Math.max(maxMs,performance.now()-start);assert(r,JSON.stringify({turn:game.turn,prompt:v.ocgPrompt}));encodeResponse(v.ocgPrompt,r,()=>true);const result=applyAction(game,actor,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response:r});assert(result.ok,JSON.stringify({r,kind:v.ocgPrompt.kind}));assert.notEqual(game.winCondition,'ENGINE_ABORT');memory[actor]=ai.remember(v,r,memory[actor]);steps++;}assert.equal(game.status,'finished','AI game did not terminate');done++;outcomes[game.winCondition]=(outcomes[game.winCondition]||0)+1;}finally{closeGame(game);}}console.log('AI self-play',JSON.stringify({done,steps,maxMs,outcomes}));});

// Real native core + real matchmaking/socket lifecycle, with SQL fixtures only.
// No production DB, real auth sessions, or private opponent deck fed to the bot.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const filename=path.resolve(__dirname,'../src/sockets/duel.socket.js'),req=createRequire(filename);
function harness({config= require('../src/game/bot-config').defaults({METADUEL_CASUAL_AI:'1'})}={}){
 // Matchmaking uses a fixture catalog, so it must also use fixture profiles.
 // Never read or modify runtime/bots.json or the production environment.
 const configFixture=structuredClone(config);
 const realConfig=require('../src/game/bot-config');
 const queries=[],events=[],handlers={},pairs=[];let gate=null;
 const humanCards=deck.cards;
 const rowsWithQty=[...new Set(humanCards.map(c=>c.id))].map(id=>{const c=humanCards.find(x=>x.id===id);return {card_id:id,quantity:humanCards.filter(x=>x.id===id).length,deck_section:'main',name:c.name,card_type:c.type,description:c.description,atk:c.atk,def:c.def,level_value:c.level};});
 const pool={execute:async(sql,args=[])=>{queries.push([sql,args]);if(gate&&sql.includes('SELECT id, name FROM decks'))await gate;
  if(sql.includes('SELECT id, name FROM decks'))return [[{id:args[0],name:'Fixture'}]];
  if(sql.includes('LEFT JOIN cards c ON'))return [[]];
  if(sql.includes('AS owned_quantity'))return [[]];
  if(sql.includes('FROM deck_cards dc JOIN cards c'))return [rowsWithQty];
  if(sql.includes("first_tcg_date<='2002-12-31'"))return [rows];
  if(sql.includes('SELECT id,username,avatar_url,rating FROM users'))return [[{id:args[0],username:'Humano',rating:1000}]];
  if(sql.includes('SELECT id FROM cards WHERE is_in_game=TRUE'))return [rows];
  if(sql.includes('SELECT rating FROM users'))return [[{rating:1000}]];
  if(sql.includes('SELECT deckbox_key'))return [[]];
  throw Error('Unexpected SQL: '+sql);
 },getConnection:async()=>{throw Error('AI must never write SQL');}};
 const mod={exports:{}};
 const rankedReceipts=[];
 const fakeRequire=id=>id==='../services/competitive-seasons-016141.service'?{checkRankedAvailability:async()=>({id:7})}:id==='../services/ranked-bot.service'?{start:async x=>{rankedReceipts.push(x);return x;},finish:async(id,uid,won,duelId)=>({duelId,applied:true,ranked:true,...require('../src/game/ranked-bot-policy').rewards(won),ratingAfter:won?1010:980}),abandon:async()=>{}}:id==='../game/bot-config'?{getConfig:()=>configFixture,active:realConfig.active}:
  // Authentication is outside this harness: connections are pre-authenticated.
  id==='../middleware/auth'?{verifyToken:()=>{throw Error('Unexpected authentication in queue fixture');}}:
  id==='./socket-auth'?{socketSessionToken:()=>{throw Error('Unexpected handshake in queue fixture');}}:
  id==='../services/tournament-banlist.service'?{loadTournamentBanlist:async()=>{throw Error('Unexpected tournament in casual fixture');}}:
  id==='../config/database'?{pool}:id==='../services/game-catalog.service'?{ensureGameCatalog:async()=>{}}:id==='../services/tournament.service'?{resetTournamentMatchToReady:async()=>{},markTournamentMatchActive:async()=>{},broadcastTournamentUpdate:()=>{}}:id==='../game/cosmetics.appearance'?{getPublicEquipment:async()=>({}),publicEquipment:()=>({})}:req(id);
 const timers=new Set();
 const setT=(fn,ms)=>{const t=setTimeout(()=>{timers.delete(t);fn();},ms===1100||ms===900?1:ms===350?5:ms);timers.add(t);return t;};
 const clearT=t=>{timers.delete(t);clearTimeout(t);};
 const context={module:mod,exports:mod.exports,require:fakeRequire,setTimeout:setT,clearTimeout:clearT,setInterval:()=>({unref(){}}),clearInterval:()=>{},Date,Promise,console,process:{env:{METADUEL_CASUAL_AI:'1'}}};
 vm.runInNewContext(fs.readFileSync(filename,'utf8')+`\nmodule.exports._test={queue,games,pendingMatches,playerToDuel,playerToPendingMatch,aiPreparing,drainWaitingQueue,prepareBotMatch,handleJankenChoice,handleJankenTurnDecision,clearPendingMatch,persistDuelResult,clearDuelClockTimer,overrideHumanPair(fn){prepareMatch=fn;}};`,context,{filename});
 const io={sockets:{sockets:new Map()},use:()=>{},on:(e,fn)=>handlers[e]=fn,to:()=>({emit:()=>{}}),emit:()=>{}};mod.exports.registerDuelSocketHandlers(io);const t=mod.exports._test;
 function connect(id,userId){const ev={};const s={id,data:{userId,username:`U${userId}`},connected:true,join:()=>{},on:(e,fn)=>ev[e]=fn,emit:(e,p)=>events.push({id,e,p})};io.sockets.sockets.set(id,s);handlers.connection(s);return {s,ev};}
 function add(userId,ranked=false,wait=20001){const {s,ev}=connect('s'+userId,userId);const entry={userId,socketId:s.id,deckId:userId+100,ranked,rating:1000,queuedAt:Date.now()-wait};t.queue.push(entry);return {s,ev,entry};}
 async function flush(){for(let i=0;i<200&&t.aiPreparing.size;i++)await new Promise(r=>setTimeout(r,5));assert.equal(t.aiPreparing.size,0);}
 return {t,io,queries,events,pairs,rankedReceipts,connect,add,flush,gate(p){gate=p;},close(){for(const timer of timers)clearTimeout(timer);timers.clear();for(const game of t.games.values())closeGame(game);for(const p of t.pendingMatches.values())t.clearPendingMatch(p.id);}};
}
test('queue: real players win even when both waited 20s; ranked never falls back',async()=>{const h=harness();try{h.t.overrideHumanPair(async(_io,a,b)=>h.pairs.push([a.userId,b.userId]));h.add(11);h.add(22);h.add(33,true);h.add(44,false,1000);await h.t.drainWaitingQueue(h.io);await h.flush();assert.deepEqual(h.pairs,[[11,22]]);assert.equal(h.t.pendingMatches.size,0);assert.equal(h.t.queue.length,2);}finally{h.close();}});
test('queue: cancel while async deck validation runs never creates a bot match',async()=>{const h=harness();try{const human=h.add(11);let release;h.gate(new Promise(r=>release=r));await h.t.drainWaitingQueue(h.io);assert.equal(h.t.aiPreparing.size,1);human.ev['match:cancel'](()=>{});release();await h.flush();assert.equal(h.t.pendingMatches.size,0);assert.equal(h.t.queue.length,0);}finally{h.close();}});
test('queue: human arrives during AI preparation; human is preferred',async()=>{const h=harness();try{h.t.overrideHumanPair(async(_io,a,b)=>h.pairs.push([a.userId,b.userId]));h.add(11);let release;h.gate(new Promise(r=>release=r));await h.t.drainWaitingQueue(h.io);h.add(22);await h.t.drainWaitingQueue(h.io);release();await h.flush();assert.deepEqual(h.pairs,[[11,22]]);assert.equal(h.t.pendingMatches.size,0);}finally{h.close();}});
test('queue: real OCGCore, bot janken, bot worker action, reconnect and no SQL rewards',async()=>{const h=harness();try{const human=h.add(11);await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.queue.length,0);const p=[...h.t.pendingMatches.values()][0];assert(p?.ai);const bot=p.ai.userId;assert(Number.isSafeInteger(bot)&&bot>=ai.VIRTUAL_ID_BASE);assert(['rock','paper','scissors'].includes(p.choices[bot]));const ready=h.events.find(x=>x.e==='match:ready');assert(ready.p.opponent.username.includes('IA'));assert(!ready.p.opponent.loadedDeck);assert(!ready.p.choices);
 // deterministic human victory at janken, choose second so bot must play first.
 p.choices[bot]='scissors';await h.t.handleJankenChoice(h.io,human.s,{matchId:p.id,round:1,choice:'rock'},r=>assert(r.ok));assert.equal(p.jankenWinnerId,11);
 await h.t.handleJankenTurnDecision(h.io,human.s,{matchId:p.id,order:'second'},r=>assert(r.ok));const game=[...h.t.games.values()][0];assert(game?.ai);assert.equal(game.ranked,false);assert.equal(game.playerOrder[0],bot);assert(game.duelId>=ai.VIRTUAL_ID_BASE);
 for(let i=0;i<500&&game.duelRevision===0;i++)await new Promise(r=>setTimeout(r,5));assert(game.duelRevision>0);assert.equal(game.status,'active');assert.equal(viewFor(game,11).players[bot].hand.length,0);const start=h.events.find(x=>x.e==='duel:started');assert(start.p.state.aiPractice);assert.equal(start.p.state.players[bot].hand.length,0);
 human.ev.disconnect();const other=h.connect('new',11);let ack;other.ev['duel:resume']({},r=>ack=r);assert(ack.ok);assert.equal(game.players[11].socketId,'new');const fake=h.connect('fake',99);let denied;fake.ev['duel:rejoin']({duelId:game.duelId},r=>denied=r);assert.equal(denied.ok,false);
 await new Promise(resolve=>other.ev['duel:action']({duelId:game.duelId,action:{type:'SURRENDER'}},r=>{assert(r.ok);resolve();}));assert.equal(game.status,'finished');assert.equal(game.winnerId,bot);assert(!h.queries.some(([sql])=>/\b(INSERT|UPDATE|DELETE)\b/i.test(sql)));assert.equal(h.t.playerToDuel.has(11),false);assert(game.aiResultRecorded);
 }finally{h.close();}});

test('tactical evaluation: take direct lethal over ending battle; avoid a losing attack',()=>{
 const monster=(id,atk,position='attack')=>({id,atk,def:1000,position,faceDown:false});
 const me={lifePoints:3000,field:{monsters:[monster(1,1800),null,null,null,null],spells:[]},hand:[],graveyard:[]};
 const opp={lifePoints:1500,field:{monsters:[null,null,null,null,null],spells:[]},hand:[],graveyard:[]};
 const p={kind:'battlePrompt',player:0,activate:[],attack:[{code:1,controller:0,location:4,sequence:0,direct:true}],main2:true,end:true};
 const v={viewerId:1,playerOrder:[1,2],players:{1:me,2:opp},ocgWaitingPlayerId:1,activePlayerId:1,ocgPrompt:p};
 assert.deepEqual(ai.choose(v,index),{kind:'battlePrompt',command:'attack',index:0});
 opp.lifePoints=8000;opp.field.monsters[0]=monster(2,3000);p.attack[0].direct=false;
 assert.deepEqual(ai.choose(v,index),{kind:'battlePrompt',command:'main2'});
});
test('planned attacker retained from own action; hidden DEF not inspected',()=>{
 const p={kind:'battlePrompt',player:0,activate:[],attack:[{code:7,controller:0,location:4,sequence:2,direct:false}],main2:true,end:true};
 const context=ai.remember({turn:4,ocgPrompt:p},{kind:'battlePrompt',command:'attack',index:0});assert.equal(context.attacker.sequence,2);assert.equal(context.turn,4);
 const hidden={hidden:true,faceDown:true,position:'defense',id:0};
 assert.equal(ai.battleValue({atk:2000},hidden,8000),ai.battleValue({atk:2000},{...hidden,def:999999},8000));
});
test('queue cap: at most two bot preparations by default; no extra virtual opponents',async()=>{const h=harness();try{const a=h.add(11);await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.pendingMatches.size,1);h.add(22);await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.pendingMatches.size,2);h.add(33);await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.pendingMatches.size,2);assert.equal(h.t.queue.length,1);a.ev['match:cancel'](()=>{});await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.pendingMatches.size,2);assert.equal(h.t.queue.length,0);}finally{h.close();}});

// A custom fixture profile still exercises real deck validation and rotation.
test('queue: configured fixture deck and difficulty are honored',async()=>{
 const config=require('../src/game/bot-config').defaults({METADUEL_CASUAL_AI:'1'});
 config.bots[0]={...config.bots[0],name:'Kaiba fixture',difficulty:'hard',main:deck.cards.map(c=>c.id)};
 const h=harness({config});try{h.add(11);await h.t.drainWaitingQueue(h.io);await h.flush();const p=[...h.t.pendingMatches.values()][0];assert(p?.ai);assert.equal(p.ai.difficulty,'hard');const bot=p.players.find(x=>x.userId===p.ai.userId);assert.equal(bot.username,'IA • Kaiba fixture');assert.deepEqual(bot.loadedDeck.cards.map(c=>c.id),config.bots[0].main);}finally{h.close();}
});
test('queue: unavailable configured card fails closed',async()=>{
 const config=require('../src/game/bot-config').defaults({METADUEL_CASUAL_AI:'1'});
 config.bots[0]={...config.bots[0],main:[55144522,...deck.cards.slice(1).map(c=>c.id)]};
 const h=harness({config});try{h.add(11);await h.t.drainWaitingQueue(h.io);await h.flush();assert.equal(h.t.pendingMatches.size,0);assert.equal(h.t.queue.length,1);assert(h.t.queue[0].aiRetryAt>Date.now());}finally{h.close();}
});

test('ranked: button only after 30s; no automatic match; opt-in and real native duel',async()=>{
 const config={...require('../src/game/bot-config').defaults({METADUEL_CASUAL_AI:'1'}),rankedEnabled:true};
 const h=harness({config});try{const human=h.add(11,true,1000);const request=()=>new Promise(resolve=>human.ev['match:ranked-bot']({},resolve));
 await h.t.drainWaitingQueue(h.io);assert.equal((await request()).ok,false);human.entry.queuedAt=Date.now()-30001;
 await h.t.drainWaitingQueue(h.io);assert(h.events.some(x=>x.e==='match:bot-offer'&&x.p.available));assert.equal(h.t.pendingMatches.size,0);
 assert.equal((await request()).ok,true);const p=[...h.t.pendingMatches.values()][0];assert.equal(p.ranked,true);assert.equal(h.t.queue.length,0);
 p.choices[p.ai.userId]='scissors';await h.t.handleJankenChoice(h.io,human.s,{matchId:p.id,round:1,choice:'rock'},r=>assert(r.ok));
 await h.t.handleJankenTurnDecision(h.io,human.s,{matchId:p.id,order:'first'},r=>assert(r.ok));const game=[...h.t.games.values()][0];assert(game.ranked);assert.equal(h.rankedReceipts.length,1);assert(h.events.find(x=>x.e==='duel:started').p.state.aiRanked);
 await new Promise(resolve=>human.ev['duel:action']({duelId:game.duelId,action:{type:'SURRENDER'}},r=>{assert(r.ok);resolve();}));assert.equal(game.resultRewards[11].ratingChange,-20);assert.equal(game.resultRewards[11].coinsEarned,100);
 }finally{h.close();}
});
test('ranked: disabled or human available prevents bot request',async()=>{
 const config={...require('../src/game/bot-config').defaults({METADUEL_CASUAL_AI:'1'}),rankedEnabled:true};const h=harness({config});try{const a=h.add(11,true,40000);h.add(22,true,40000);h.t.overrideHumanPair(async(_io,x,y)=>h.pairs.push([x.userId,y.userId]));assert.equal((await new Promise(r=>a.ev['match:ranked-bot']({},r))).ok,false);await h.t.drainWaitingQueue(h.io);assert.deepEqual(h.pairs,[[11,22]]);assert.equal(h.t.pendingMatches.size,0);}finally{h.close();}
 const off=harness();try{const a=off.add(11,true,40000);assert.equal((await new Promise(r=>a.ev['match:ranked-bot']({},r))).ok,false);}finally{off.close();}
});
