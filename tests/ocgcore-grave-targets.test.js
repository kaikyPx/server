'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {consumeVisual,newVisualState}=require('../engine/ocgcore/dist/visual-events');
const {driver}=require('../engine/ocgcore/driver');
const {createGame,viewFor,applyAction,closeGame}=require('../src/game/ocgcore.engine');
const {readIndex}=require('../engine/ocgcore/catalog');
const ref=(controller,sequence,location=16)=>({controller,sequence,location,position:1});
const target=(s,...cards)=>consumeVisual(s,{kind:'targets',cards});
const move=(s,from,to)=>consumeVisual(s,{kind:'move',from,to,code:123,reason:0});
test('public grave markers preserve exact seat and sequence; private piles never marked',()=>{
 const s=newVisualState();target(s,ref(0,1),ref(1,1),ref(0,1),ref(0,3,1),ref(1,2,2),ref(1,0,32),ref(0,4,64));
 assert.deepEqual(s.graveTargets,[{controller:0,location:16,sequence:1},{controller:1,location:16,sequence:1}]);assert.deepEqual(s.targets,[]);
 move(s,ref(0,0),ref(0,0,4));assert.equal(s.graveTargets[0].sequence,0);assert.equal(s.graveTargets[1].sequence,1);
 move(s,ref(0,0),ref(0,1,4));assert.deepEqual(s.graveTargets,[{controller:1,location:16,sequence:1}]);
 move(s,ref(1,0,4),ref(1,0));assert.equal(s.graveTargets[0].sequence,2);
 target(s,ref(1,4));consumeVisual(s,{kind:'removeCards',cards:[ref(1,0),ref(1,2)]});assert.deepEqual(s.graveTargets,[{controller:1,location:16,sequence:2}]);
 consumeVisual(s,{kind:'chainEnd'});assert.deepEqual(s.graveTargets,[]);
});
test('markers clear on turn, idle outside chain and win',()=>{for(const event of [{kind:'turn',player:1},{kind:'idle'},{kind:'win'}]){const s=newVisualState();target(s,ref(0,2));consumeVisual(s,event);assert.equal(s.graveTargets.length,0);}});
const index=readIndex(),reborn=83764718,raigeki=12580477,waboku=12607053;
const normals=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,80);
test('real Monster Reborn: opponent grave target is public until resolution, with exact card slot',()=>{
 const a=[index.get(reborn),index.get(raigeki),...normals.slice(0,38)],b=[index.get(waboku),...normals.slice(40,79)];
 const native={...driver,createDuel(_a,e,_b,f){return driver.createDuel(a.map(c=>c.id).reverse(),e,b.map(c=>c.id).reverse(),f);}};
 const g=createGame({duelId:951,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:a,deck2:b},native);
 let stage=0,monster=0,selected=false,seen=false,done=false;
 const send=(v,response)=>{const r=applyAction(g,g.waitingPlayerId,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);assert.equal(g.status,'active');};
 try{for(let i=0;i<100;i++){
 const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;let response;
 if(p.kind==='idle'){
  if(stage===0||stage===3){response={kind:'idle',command:'end'};stage++;}
  else if(stage===1){assert.equal(id,22);response={kind:'idle',command:'setSpellTrap',index:p.setSpellTrap.findIndex(c=>c.code===waboku)};stage++;}
  else if(stage===2){assert.equal(id,22);monster=p.summon[0].code;response={kind:'idle',command:'summon',index:0};stage++;}
  else if(stage===4||stage===5){assert.equal(id,11);const code=stage===4?raigeki:reborn;response={kind:'idle',command:'activate',index:p.activate.findIndex(c=>c.code===code)};assert.ok(response.index>=0);stage++;}
  else {done=true;break;}
 }else if(p.kind==='place'){
 const zones=[];for(const controller of [p.player,1-p.player])for(const location of [4,8])for(let sequence=0;sequence<5;sequence++){const shift=(controller===p.player?0:16)+(location===4?0:8)+sequence;if(!(p.mask&(1<<shift)))zones.push({controller,location,sequence});}response={kind:p.kind,zones:zones.slice(0,p.count)};
 }else if(p.kind==='selectCard'){const n=p.cards.findIndex(c=>c.code===monster);assert.ok(n>=0);assert.equal(p.cards[n].card.controller,1);assert.equal(p.cards[n].card.location,16);assert.equal(viewFor(g,22).ocgPrompt,null);selected=true;response={kind:p.kind,indices:[n]};}
 else if(p.kind==='chainPrompt'){if(selected&&!seen&&id===22){for(const viewer of [11,22]){const vv=viewFor(g,viewer),t=vv.publicTargeting.flatMap(x=>x.targets).find(t=>t.zone==='graveyard');assert.ok(t,JSON.stringify({phase:vv.phase,p,visual:vv.ocgVisual,grave:vv.players[22].graveyard}));assert.equal(t.ownerId,22);assert.equal(vv.players[22].graveyard.find(c=>c.index===t.slot).id,monster);}seen=true;}response={kind:p.kind,index:p.forced?0:null};}
 else if(p.kind==='selectPosition'){assert.equal(p.code,monster);response={kind:p.kind,position:1};}else throw Error(p.kind);
 send(v,response);
 }assert.ok(selected&&seen&&done);for(const viewer of [11,22])assert.equal(viewFor(g,viewer).publicTargeting.flatMap(x=>x.targets).some(t=>t.zone==='graveyard'),false);
 }finally{closeGame(g);}
});
