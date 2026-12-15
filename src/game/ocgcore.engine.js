'use strict';
// OCGCore is the sole authority for legal moves. The adapter only projects an
// authenticated view into the existing MetaDuel board and preserves match lifecycle.
const {randomInt}=require('node:crypto');
const {DuelSession}=require('../../engine/ocgcore/dist/session');
const {validateDeck}=require('../../engine/ocgcore/dist/deck-validation');
const {readIndex,playable}=require('../../engine/ocgcore/catalog');
const {driver}=require('../../engine/ocgcore/driver');
const {decoratePrompt,maskChoices,descriptionLabel}=require('../../engine/ocgcore/prompt-labels');
const {isDeclarable}=require('../../engine/ocgcore/declare-card');
const {publicVisualEvents,chainView,revealView}=require('./ocgcore-visuals');
const PHASE_LABELS={DRAW:'Fase de Compra',STANDBY:'Fase de Preparação',MAIN1:'Fase Principal 1',BATTLE:'Fase de Batalha',MAIN2:'Fase Principal 2',END:'Fase Final'};
const phases={1:'DRAW',2:'STANDBY',4:'MAIN1',8:'BATTLE',16:'BATTLE',32:'BATTLE',64:'BATTLE',128:'BATTLE',256:'MAIN2',512:'END'};
const sessions=new WeakMap();
// Tokens are created by Lua and never need to be bought or inserted into a deck.
// Use the public passcode of the projected card, not the source spell's ID.
function tokenArt(raw,code){
 if(!raw||!(raw.type&0x4000)||!Number.isSafeInteger(code)||code<=0)return null;
 const sheep=code>=73915052&&code<=73915055;
 return {isToken:true,imageUrl:`/api/deck-share-art/${code}`,fallbackImageUrl:sheep?`/assets/cards/tokens/${code}.svg`:'/assets/cards/tokens/token.svg'};
}
function shuffled(values){const a=[...values];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function lookup(code){const c=readIndex().get(code);return playable(c)?c:undefined;}
function validateLoadedDeck(userId,main,extra,side=[]){return validateDeck({userId,main:main.map(c=>Number(c.id)),extra:extra.map(c=>Number(c.id)),side:side.map(c=>Number(c.id))},lookup);}
function createGame({duelId,user1,user2,deck1,deck2,extraDeck1=[],extraDeck2=[],ranked=false,ratingBefore={},allowedCardIds=null},native=driver){
 const users=[user1,user2];const [a,b]=users.map((u,i)=>validateLoadedDeck(Number(u.id),i?deck2:deck1,i?extraDeck2:extraDeck1));
 const allowed=new Set(allowedCardIds||readIndex().keys());
 const canAnnounce=(code,opcodes)=>allowed.has(code)&&isDeclarable(lookup(code),opcodes);
 const session=new DuelSession({...native,validateAnnounceCard:canAnnounce,onFailure:diagnostic=>console.error('[duel:engine-failure]',JSON.stringify({duelId:Number(duelId),...diagnostic}))},{...a,main:shuffled(a.main)},{...b,main:shuffled(b.main)});
 const g={engine:'ocgcore',duelId:Number(duelId),duelRevision:0,ranked:Boolean(ranked),ratingBefore:{...ratingBefore},playerOrder:users.map(u=>Number(u.id)),players:Object.fromEntries(users.map(u=>[Number(u.id),{id:Number(u.id),username:u.username,avatarUrl:u.avatarUrl||null,cosmetics:u.cosmetics||{},lifePoints:8000,hand:[],field:{monsters:Array(5).fill(null),spells:Array(5).fill(null)}}])),status:'active',turn:0,phase:'DRAW',chain:null,pendingChoice:null,log:[],winnerId:null};
 const metadata=new Map([...deck1,...deck2,...extraDeck1,...extraDeck2].map(c=>[Number(c.id),{...c}]));
 sessions.set(g,{session,metadata,allowed,canAnnounce});try{refresh(g);return g;}catch(e){session.close();throw e;}
}
function getSession(g){const state=sessions.get(g);if(!state)throw Error('Sessão de duelo inválida.');return state;}
function finish(g,winner,condition,reason){g.status='finished';g.winnerId=winner;g.winCondition=condition;g.finishReason=reason;g.chain=null;g.pendingChoice=null;g.waitingPlayerId=null;g.log.push({message:reason});}
function refresh(g){const {session}=getSession(g);const v=session.view(g.playerOrder[0]);
 g.turn=v.turn;g.phase=phases[v.phase]||'DRAW';g.activePlayerId=g.playerOrder[v.turnPlayer??0];g.waitingPlayerId=v.waitingFor===null?null:g.playerOrder[v.waitingFor];
 for(const p of v.field?.players||[])g.players[g.playerOrder[p.seat]].lifePoints=p.lp;
 if(v.status==='aborted'){finish(g,null,'ENGINE_ABORT','Partida interrompida por um erro interno. Sem premiação.');return;}
 if(v.status==='finished'){
  const seat=v.outcome?.winner, reason=v.outcome?.reason;
  const winner=seat===0||seat===1?g.playerOrder[seat]:null;
  // Pinned core processor.cpp: 1=LP, 2=overdraw; constant.lua: Exodia=0x10.
  // Never infer a special win from names, logs, cards in hand or zero LP alone.
  const condition=winner!==null&&reason===0x10?'EXODIA':'DUEL_WIN';
  const detail=reason===1?'por pontos de vida esgotados':reason===2?'por impossibilidade de comprar uma carta':condition==='EXODIA'?'por reunir as cinco partes de Exodia':'';
  finish(g,winner,condition,winner===null?'Empate.':`Vitória de ${g.players[winner].username}${detail?' '+detail:''}.`);

 }
}
function cardView(g,p,zone,c,i,turnCounters=[]){if(!c)return null;const ownerId=g.playerOrder[p.seat];const faceDown=c.faceUp===false||!!((c.position||0)&10);const pose=((c.position||0)&12)?'defense':'attack';const index=c.sequence??i;
 if(!c.code)return {id:0,ownerId,index,hidden:true,faceDown:true,position:pose};
 const turnCounter=!faceDown&&['monsters','spells'].includes(zone)?turnCounters.find(x=>x.card.controller===p.seat&&x.card.location===(zone==='monsters'?4:8)&&x.card.sequence===index)?.count:undefined;
 const raw=readIndex().get(c.code);const meta=getSession(g).metadata.get(c.code)||{};const token=tokenArt(raw,c.code);
 // Only cards disclosed by the projected native snapshot reach this function.
 return {id:c.code,ownerId,index,instanceId:`${ownerId}:${zone}:${index}:${c.code}`,name:meta.name||raw?.name||`Carta #${c.code}`,description:meta.description||raw?.description||'',imageUrl:meta.imageUrl||token?.imageUrl||null,...(token?{isToken:true,fallbackImageUrl:token.fallbackImageUrl}:{}),type:token?'Token Monster':meta.type||((raw?.type&1)?'Monster':(raw?.type&2)?'Spell Card':'Trap Card'),frameType:token?'token':meta.frameType||null,atk:c.attack??meta.atk??raw?.atk??null,def:c.defense??meta.def??raw?.def??null,...(!faceDown&&zone==='monsters'&&Number.isInteger(c.attack)&&c.attack>=0&&Number.isInteger(raw?.atk)&&raw.atk>=0?{originalAtk:raw.atk}:{}),level:c.level??meta.level??null,race:meta.race??null,attribute:meta.attribute??null,position:pose,faceDown,hidden:false,materialCount:c.materialCount,counters:c.counters,...(turnCounter!==undefined?{turnCounter,...((c.code===72302403||raw?.alias===72302403)?{turnCounterLimit:3}:{})}:{})};
}
function publicRef(g,r){if(!r)return null;return {ownerId:g.playerOrder[r.controller],zone:r.location===16?'graveyard':r.location===4?'monster':r.sequence===5?'fieldSpell':'spell',slot:r.sequence};}
function promptNames(g,v){const out={};const add=(code)=>{if(!Number.isSafeInteger(code)||code<=0)return;const m=getSession(g).metadata.get(code),raw=readIndex().get(code),token=tokenArt(raw,code);out[code]={cardId:code,name:m?.name||raw?.name||`Carta #${code}`,description:m?.description||raw?.description||null,imageUrl:m?.imageUrl||`/api/deck-share-art/${code}`,...(token?{fallbackImageUrl:token.fallbackImageUrl}:{})};};const p=v.prompt;if(p){add(p.code);if(p.kind==='selectPosition'&&out[p.code]){const raw=readIndex().get(p.code);if(raw&&(raw.type&1)){out[p.code].atk=raw.atk;out[p.code].def=raw.def;}}for(const k of ['summon','specialSummon','reposition','setMonster','setSpellTrap','activate','attack','options','cards','mandatory','selected','selectable'])if(Array.isArray(p[k]))for(const c of p[k])add(c?.code);}return out;}
function viewFor(g,userId){const id=Number(userId);if(!g.players[id])return null;const v=getSession(g).session.view(id);const players={};
 for(const p of v.field?.players||[]){const ownerId=g.playerOrder[p.seat],u=g.players[ownerId],own=id===ownerId;const map=zone=>(p.zones[zone]||[]).map((c,i)=>cardView(g,p,zone,c,i,v.visual?.turnCounters));const monsters=map('monsters'),spells=map('spells');players[ownerId]={id:ownerId,username:u.username,avatarUrl:u.avatarUrl,cosmetics:u.cosmetics,lifePoints:p.lp,isMe:own,hand:own?map('hand').filter(Boolean):[],...(!own?{revealedHand:(p.revealedHand||[]).map(c=>publicCard(g,c.code))}:{}),handCount:p.counts.hand,deckCount:p.counts.deck,publicDeckTop:p.counts.deck>0&&v.visual.deckTopCodes?.[p.seat]?publicCard(g,v.visual.deckTopCodes[p.seat]):null,extraDeckCount:p.counts.extra,extraDeck:own?map('extra').filter(Boolean):[],graveyard:map('grave').filter(Boolean),banished:map('banished').filter(Boolean),banishedCount:p.counts.banished,field:{monsters:monsters.slice(0,5),spells:spells.slice(0,5),fieldSpell:spells[5]||null},normalSummoned:false};}
 // Abort invalidates raw snapshots; a safe empty board allows the result screen.
 for(const uid of g.playerOrder)if(!players[uid]){const u=g.players[uid];players[uid]={id:uid,username:u.username,avatarUrl:u.avatarUrl,cosmetics:u.cosmetics,lifePoints:u.lifePoints,isMe:uid===id,hand:[],handCount:0,deckCount:0,extraDeckCount:0,extraDeck:[],graveyard:[],banished:[],banishedCount:0,field:{monsters:Array(5).fill(null),spells:Array(5).fill(null),fieldSpell:null}};}
 const visual=v.visual;const targeting=[];
 let projectedPrompt=v.prompt;
 if(projectedPrompt)projectedPrompt=decoratePrompt(projectedPrompt,code=>readIndex().get(code),visual);
 if(projectedPrompt&&v.promptPurpose)projectedPrompt={...projectedPrompt,purpose:v.promptPurpose};
 if(projectedPrompt?.kind==='chainPrompt'&&v.attackResponse)projectedPrompt={...projectedPrompt,attackResponse:v.attackResponse};
 if(projectedPrompt?.kind==='announceCard'){const st=getSession(g);const choices=[...st.allowed].filter(code=>st.canAnnounce(code,projectedPrompt.opcodes)).map(code=>({code,name:st.metadata.get(code)?.name||readIndex().get(code)?.name||String(code)}));projectedPrompt={...projectedPrompt,choices};}
 if(g.status==='active'&&visual?.attack)targeting.push({kind:'attack',source:publicRef(g,visual.attack.attacker),targets:visual.attack.target?[publicRef(g,visual.attack.target)]:[]});
 if(g.status==='active'&&(visual?.targets?.length||visual?.graveTargets?.length))targeting.push({kind:'effect',source:publicRef(g,visual.chains.at(-1)?.source),targets:[...visual.targets,...(visual.graveTargets||[])].map(r=>publicRef(g,r))});
 return {engine:'server',duelId:g.duelId,status:g.status,turn:g.turn,phase:g.phase,phaseLabel:PHASE_LABELS[g.phase],firstPlayerId:g.playerOrder[0],activePlayerId:g.activePlayerId,viewerId:id,playerOrder:g.playerOrder.slice(),players,duelClock:require('../sockets/duel-clock').publicDuelClock(g),ocgPrompt:g.status==='active'?projectedPrompt:null,ocgPromptNames:promptNames(g,v),ocgRevision:v.revision,ocgWaitingPlayerId:g.status==='active'?g.waitingPlayerId:null,ocgVisual:structuredClone(visual),publicTargeting:targeting,chain:g.status==='active'?chainView({visual,uid:seat=>g.playerOrder[seat],card:code=>publicCard(g,code),waitingPlayerId:g.waitingPlayerId,revision:v.revision}):null,pendingPrivateCardReveal:g.status==='active'?revealView({reveals:v.reveals,uid:seat=>g.playerOrder[seat],card:code=>publicCard(g,code),players:g.players,idPrefix:`${g.duelId}-${v.revision}`}):null,pendingChoice:null,ranked:g.ranked,winnerId:g.winnerId,finishReason:g.finishReason||null,winCondition:g.winCondition||null,exodiaReveal:g.status==='finished'&&g.winCondition==='EXODIA'&&g.winnerId!=null?[33396948,44519536,70903634,7902349,8124921].map(code=>{const meta=getSession(g).metadata.get(code),raw=readIndex().get(code);return {id:code,name:meta?.name||raw?.name||String(code),imageUrl:meta?.imageUrl||`/api/deck-share-art/${code}`};}):null,ratingChange:g.ratingChanges?.[id]??null,ratingAfter:g.ratingAfter?.[id]??null,resultReward:g.resultRewards?.[id]??null,resultPersistenceError:!!g.resultPersistenceError,log:g.log.slice(-35)};
}
function responseMode(g){if(g.status!=='active'||g.waitingPlayerId==null||g.waitingPlayerId===g.activePlayerId)return null;const v=getSession(g).session.view(g.waitingPlayerId);return {playerId:g.waitingPlayerId,action:v.prompt?.kind==='chainPrompt'&&!v.prompt.forced?'CHAIN_PASS':'CHOICE_TIMEOUT'};}
function applyAction(g,userId,action){userId=Number(userId);if(g.status!=='active'||!g.players[userId])return {ok:false,reason:'Partida encerrada ou acesso negado.'};const {session}=getSession(g);
 try{if(action?.type==='SURRENDER'){session.forfeit(userId,256);refresh(g);g.winCondition='SURRENDER';g.finishReason='Desistência. Vitória do adversário.';return {ok:true};}
  const v=session.view(userId);let response=action?.response;
  if(action?.type==='CHAIN_PASS'&&v.prompt?.kind==='chainPrompt'&&!v.prompt.forced)response={kind:'chainPrompt',index:null};
  else if(action?.type!=='OCG_RESPONSE'||action.ocgRevision!==v.revision)return {ok:false,reason:'Jogada indisponível ou estado do duelo desatualizado.'};
  session.submit(userId,v.revision,response);refresh(g);
  const after=session.view(userId);for(const [i,event] of after.visual.events.entries()){
   const id=`${g.duelId}-${after.revision}-${i}`;
   if(event.kind==='random'&&event.results.length)g.log.push({message:event.action==='coin'?'Moeda lançada.':'Dado lançado.',chanceRoll:{id,kind:event.action,outcomes:event.action==='coin'?event.results.map(n=>n===1?'heads':'tails'):event.results,playerId:g.playerOrder[event.player],at:Date.now()}});
   if(event.kind==='declaration'){
    const {action,value,player}=event;const playerId=g.playerOrder[player];
    let labels=[],imageUrl=null;
    if(action==='race'||action==='attribute')labels=maskChoices(action,value).map(x=>x.label);
    else if(action==='card'){const code=Number(value),raw=readIndex().get(code);if(raw){labels=[raw.name];imageUrl=`/api/deck-share-art/${code}`;}}
    else if(action==='cardType'){const label=descriptionLabel(value,()=>null);if(label)labels=[label];}
    else if(action==='number')labels=[value];
    if(labels.length){const title=({race:'Tipo de monstro',attribute:'Atributo',card:'Nome da carta',number:'Número',cardType:'Tipo de carta'})[action];g.log.push({message:`${g.players[playerId].username} declarou: ${labels.join(', ')}`,declaration:{id,playerId,title,labels,imageUrl}});}
   }
  }
  return {ok:true,ocgEvents:after.visual.events};
 }catch(e){if(session.view(userId).status==='aborted'){refresh(g);return {ok:true,aborted:true};}return {ok:false,reason:'Jogada não permitida.'};}
}
function closeGame(g){sessions.get(g)?.session.close();}
// Dados públicos de uma carta cujo código já é público (ativação, invocação, revelação).
function publicCard(g,code){const m=getSession(g).metadata.get(code),raw=readIndex().get(code),token=tokenArt(raw,code);return {id:code,name:m?.name||raw?.name||`Carta #${code}`,description:m?.description||raw?.description||'',imageUrl:m?.imageUrl||`/api/deck-share-art/${code}`,...(token?{fallbackImageUrl:token.fallbackImageUrl}:{})};}
// On-demand, ephemeral read. Never append to game.log or persistence payloads.
function duelHistoryFor(g,userId,before){
 const id=Number(userId);if(g.status!=='active'||!g.players[id])return null;
 const page=getSession(g).session.history(id,before);
 const card=c=>{if(!c)return undefined;if(!c.code)return {label:c.label,player:c.player};const m=publicCard(g,c.code);return {label:c.label,player:c.player,id:m.id,name:m.name,imageUrl:m.imageUrl,fallbackImageUrl:m.fallbackImageUrl};};
 return {...page,entries:page.entries.map(({description,...r})=>{const text=description?descriptionLabel(description,code=>readIndex().get(code)):null;const source=r.card?.code?publicCard(g,r.card.code):null;return {...r,card:card(r.card),targets:r.targets?.map(card),...(text?{effect:text.slice(0,1500)}:r.title==='Efeito ativado'&&source?.description?{cardText:source.description.slice(0,1500)}:{})};})};
}
// Eventos visuais (banners, sons, setas) de uma revisão, iguais para os dois jogadores.
function visualEventsFor(g,events,actorId){return publicVisualEvents({events,actorId:Number(actorId),uid:seat=>g.playerOrder[seat],info:code=>{const raw=readIndex().get(code);return raw?{name:getSession(g).metadata.get(code)?.name||raw.name,type:raw.type||0}:null;}});}
module.exports={duelHistoryFor,createGame,applyAction,viewFor,responseMode,closeGame,validateLoadedDeck,visualEventsFor,PHASE_LABELS,ACTIVATION_REVEAL_DELAY_MS:0,completePendingActivationReveal:()=>({ok:false})};
