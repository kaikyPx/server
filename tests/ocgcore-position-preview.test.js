'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readIndex}=require('../engine/ocgcore/catalog');
const {driver}=require('../engine/ocgcore/driver');
const {createGame,applyAction,viewFor,closeGame}=require('../src/game/ocgcore.engine');
const {encodeResponse}=require('../engine/ocgcore/dist/responses');
const index=readIndex(), jar=34124316;
const normals=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,80);
function orderedGame(){
 const a=[index.get(jar),...normals.slice(0,39)],b=normals.slice(40,80);
 const native={...driver,createDuel(_a,e,_b,f){return driver.createDuel(a.map(c=>c.id).reverse(),e,b.map(c=>c.id).reverse(),f);}};
 return createGame({duelId:99,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:a,deck2:b},native);
}
function send(g,response){const id=g.waitingPlayerId,v=viewFor(g,id);const r=applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.equal(r.ok,true,r.reason);assert.equal(g.status,'active',g.finishReason);}
function ordinary(g,p){if(p.kind==='chainPrompt')return {kind:p.kind,index:p.forced?0:null};if(p.kind==='place'){const zones=[];for(const controller of [p.player,1-p.player])for(const location of [4,8])for(let sequence=0;sequence<5;sequence++){const shift=(controller===p.player?0:16)+(location===4?0:8)+sequence;if(!(p.mask&(1<<shift)))zones.push({controller,location,sequence});}return {kind:p.kind,zones:zones.slice(0,p.count)};}if(p.kind==='yesNo'||p.kind==='effectYesNo')return {kind:p.kind,yes:true};throw Error(JSON.stringify(p));}
test('Cyber Jar: native position prompts identify successive monsters to the deciding player only',()=>{
 const g=orderedGame(),choices=[];let stage=0;
 try{for(let i=0;i<120;i++){
  const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;
  assert.ok(p);
  if(p.kind==='selectPosition'){
   const raw=index.get(p.code),m=v.ocgPromptNames[p.code];assert.ok(raw&&m);assert.notEqual(p.code,jar);assert.equal(m.cardId,p.code);assert.equal(m.name,raw.name);assert.equal(m.atk,raw.atk);assert.equal(m.def,raw.def);assert.ok(m.imageUrl);
   const rival=viewFor(g,id===11?22:11);assert.equal(rival.ocgPrompt,null);assert.deepEqual(rival.ocgPromptNames,{});
   assert.equal(p.positions,9,'Cyber Jar only allows face-up attack or face-down defense');
   const position=choices.length%2===0?1:8;
   choices.push({id,code:p.code,position});send(g,{kind:p.kind,position});continue;
  }
  if(p.kind==='idle'){
   if(stage===0){assert.equal(id,11);const n=p.setMonster.findIndex(c=>c.code===jar);assert.ok(n>=0);send(g,{kind:'idle',command:'setMonster',index:n});stage=1;}
   else if(stage===1||stage===2){send(g,{kind:'idle',command:'end'});stage++;}
   else if(stage===3){assert.equal(id,11);const n=p.reposition.findIndex(c=>c.code===jar);assert.ok(n>=0);send(g,{kind:'idle',command:'reposition',index:n});stage=4;}
   else break;
  }else send(g,ordinary(g,p));
 }
 assert.equal(choices.length,10);assert.equal(new Set(choices.map(c=>c.code)).size,10);assert.deepEqual(new Set(choices.map(c=>c.id)),new Set([11,22]));
 const v=viewFor(g,11);for(const id of [11,22])assert.equal(v.players[id].field.monsters.filter(Boolean).length,5);
 }finally{closeGame(g);}
});
test('existing native response contract rejects positions not offered and extra card data',()=>{
 const p={kind:'selectPosition',player:0,code:jar,positions:9};
 assert.equal(encodeResponse(p,{kind:p.kind,position:8}).readInt32LE(),8);
 assert.throws(()=>encodeResponse(p,{kind:p.kind,position:4}));
 assert.throws(()=>encodeResponse(p,{kind:p.kind,position:1,code:jar}));
});
test('Monster Reborn: the selected graveyard monster, not the spell, is identified in the position prompt',()=>{
 const reborn=83764718,raigeki=12580477;
 const a=[index.get(reborn),index.get(raigeki),...normals.slice(0,38)],b=normals.slice(40,80);
 const native={...driver,createDuel(_a,e,_b,f){return driver.createDuel(a.map(c=>c.id).reverse(),e,b.map(c=>c.id).reverse(),f);}};
 const g=createGame({duelId:100,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:a,deck2:b},native);
 let stage=0,monster=0,shown=false;
 try{for(let i=0;i<70;i++){
  const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;assert.ok(p);
  if(p.kind==='idle'){
   if(stage===0||stage===2){send(g,{kind:'idle',command:'end'});stage++;}
   else if(stage===1){assert.equal(id,22);monster=p.summon[0].code;send(g,{kind:'idle',command:'summon',index:0});stage++;}
   else if(stage===3||stage===4){assert.equal(id,11);const code=stage===3?raigeki:reborn;const n=p.activate.findIndex(c=>c.code===code);assert.ok(n>=0);send(g,{kind:'idle',command:'activate',index:n});stage++;}
   else break;
  }else if(p.kind==='selectCard'){const n=p.cards.findIndex(c=>c.code===monster);assert.ok(n>=0);send(g,{kind:p.kind,indices:[n]});}
  else if(p.kind==='selectPosition'){assert.equal(p.code,monster);assert.equal(p.positions,5);assert.equal(v.ocgPromptNames[monster].atk,index.get(monster).atk);assert.equal(v.ocgPromptNames[monster].def,index.get(monster).def);assert.equal(viewFor(g,22).ocgPrompt,null);assert.deepEqual(viewFor(g,22).ocgPromptNames,{});shown=true;send(g,{kind:p.kind,position:4});}
  else send(g,ordinary(g,p));
 }
 assert.ok(shown);const field=viewFor(g,11).players[11].field.monsters;assert.ok(field.some(c=>c?.id===monster&&c.position==='defense'&&!c.faceDown));
 }finally{closeGame(g);}
});
