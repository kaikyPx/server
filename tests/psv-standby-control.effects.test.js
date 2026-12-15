'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');
const card=(id,name,type='Normal Monster',props={})=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:4,atk:1000,def:1000,race:'Warrior',...props});
function start(){
 const a=Array.from({length:40},(_,i)=>card(880100+i,`A ${i}`));
 const b=Array.from({length:40},(_,i)=>card(881100+i,`B ${i}`));
 const g=createGame({duelId:1556,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:a,deck2:b});
 for(const id of [11,22]){g.players[id].hand=[];g.players[id].field.spells.fill(null);g.players[id].field.monsters.fill(null);}
 g.activePlayerId=11;g.turn=3;g.phase='MAIN1';return g;
}
const trap=(g,id=11,slot=0)=>g.players[id].field.spells[slot]=card(41001,"Solomon's Lawbook",'Trap Card',{ownerId:id,instanceId:`solomon-${id}-${slot}`,setTurn:1,faceDown:true});
const inspection=(g,id=11,slot=0)=>g.players[id].field.spells[slot]=card(41002,'Inspection','Spell Card',{ownerId:id,instanceId:`inspection-${id}-${slot}`,faceDown:false,activated:true,race:'Continuous'});
function advance(g,id){g.phase='END';g.finalPhaseWindow=null;const r=applyAction(g,id,{type:'END_TURN'});assert.equal(r.ok,true,r.reason);return r;}
function choose(g,id,option='inspect'){
 const q=g.pendingChoice;assert.equal(q?.type,'psv_inspection');
 const a=option==='decline'?{type:'RESOLVE_PENDING_CHOICE',decline:true}:{type:'RESOLVE_PENDING_CHOICE',choiceId:q.candidates[0].choiceId};
 const r=applyAction(g,id,a);assert.equal(r.ok,true,r.reason);return r;
}
test('PSV 01556: Solomon e Inspection registradas, tipadas e aprovadas',()=>{
 for(const [name,type,key] of [["Solomon's Lawbook",'Trap Card','solomons_lawbook'],['Inspection','Spell Card','inspection']]){
  const c=card(77721,name,type);assert.equal(getEffectDefinition(c)?.key,key);
  assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
  assert.equal(hasValidatedEffect(card(77721,name,'Effect Monster')),false);
 }
});
test('Solomon ativada na armadilha colocada marca a próxima Standby somente do controlador',()=>{
 const g=start();trap(g);let r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);
 assert.equal(g.players[11].psvSkipNextStandby,true);assert.ok(g.players[11].graveyard.some(c=>c.name==="Solomon's Lawbook"));
 advance(g,11);assert.equal(g.activePlayerId,22);assert.equal(g.players[11].psvSkipNextStandby,true);
 advance(g,22);assert.equal(g.activePlayerId,11);assert.equal(g.players[11].psvSkipNextStandby,false);assert.equal(g.phase,'MAIN1');
});
test('Solomon não bloqueia a compra nem os bônus de Solemn Wishes',()=>{
 const g=start();g.players[22].psvSkipNextStandby=true;
 g.players[22].field.spells[0]=card(35346968,'Solemn Wishes','Trap Card',{ownerId:22,instanceId:'wishes',faceDown:false,activated:true});
 const d=g.players[22].deck.length;advance(g,11);
 assert.equal(g.players[22].deck.length,d-1);assert.equal(g.players[22].lifePoints,8500);
});
test('Solomon suprime dano de Burning Land, Eye of Truth e manutenção de Mirror Wall',()=>{
 const g=start();g.players[22].psvSkipNextStandby=true;
 g.players[11].field.spells[0]=card(24294108,'Burning Land','Spell Card',{ownerId:11,instanceId:'burn',faceDown:false,activated:true});
 g.players[22].field.spells[0]=card(11222,'Mirror Wall','Trap Card',{ownerId:22,instanceId:'mirror',faceDown:false,activated:true});
 advance(g,11);assert.equal(g.players[22].lifePoints,8000);assert.equal(g.pendingChoice,null);assert.equal(g.phase,'MAIN1');
 assert.ok(g.players[22].field.spells[0]);
});
test('Solomon não suprime efeitos da Standby seguinte depois que o marcador é consumido',()=>{
 const g=start();g.players[22].psvSkipNextStandby=true;
 g.players[11].field.spells[0]=card(24294108,'Burning Land','Spell Card',{ownerId:11,faceDown:false,activated:true,instanceId:'burn'});
 advance(g,11);advance(g,22);advance(g,11);
 assert.equal(g.players[22].lifePoints,7500);
});
test('Inspection escolhe pagar ou recusar apenas na Standby do oponente',()=>{
 const g=start();inspection(g);g.players[22].hand=[card(9211,'Segredo','Normal Monster')];
 advance(g,11);assert.equal(g.phase,'STANDBY');assert.equal(g.pendingChoice?.playerId,11);
 assert.equal(viewFor(g,22).pendingChoice.waiting,true);assert.equal(viewFor(g,22).pendingChoice.candidates,undefined);
 const wrong=applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});assert.equal(wrong.ok,false);
 choose(g,11,'decline');assert.equal(g.phase,'MAIN1');assert.equal(g.players[11].lifePoints,8000);
});
test('Inspection paga 500 LP e revela somente uma carta da mão ao controlador',()=>{
 const g=start();inspection(g);g.players[22].hand=[card(9211,'Segredo','Normal Monster',{ownerId:22,instanceId:'s1'})];
 advance(g,11);choose(g,11);
 assert.equal(g.players[11].lifePoints,7500);assert.equal(g.players[22].lifePoints,8000);
 assert.ok(g.players[22].hand.some(c => c.name === viewFor(g,11).pendingPrivateCardReveal?.cards[0].name));
 assert.equal(viewFor(g,22).pendingPrivateCardReveal,null);
 assert.ok(!viewFor(g,22).log.some(item=>String(item.message).includes('Segredo')));
 assert.equal(g.phase,'MAIN1');
});
test('Inspection não inspeciona com 500 LP ou mão do oponente vazia',()=>{
 const g=start();inspection(g);g.players[11].lifePoints=500;g.players[22].hand=[card(9211,'Segredo')];advance(g,11);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[11].lifePoints,500);
 const h=start();inspection(h);h.players[22].psvSkipNextDraw=true;advance(h,11);assert.equal(h.pendingChoice,null);
});
test('Inspection respeita a remoção da carta antes de resolver a opção sem cobrar LP',()=>{
 const g=start();inspection(g);g.players[22].hand=[card(9211,'Segredo')];advance(g,11);
 g.players[11].field.spells[0]=null;choose(g,11);
 assert.equal(g.players[11].lifePoints,8000);assert.equal(viewFor(g,11).pendingPrivateCardReveal,null);
});
test('Duas Inspection podem inspecionar separadamente com custo em cada decisão',()=>{
 const g=start();inspection(g,11,0);inspection(g,11,1);g.players[22].hand=[card(9211,'Segredo')];advance(g,11);
 choose(g,11);assert.equal(g.pendingChoice?.type,'psv_inspection');choose(g,11);
 assert.equal(g.players[11].lifePoints,7000);assert.equal(g.pendingChoice,null);
});
test('Inspeção respeita Solomon: nenhuma janela na Standby pulada',()=>{
 const g=start();inspection(g,11);g.players[22].psvSkipNextStandby=true;
 g.players[22].hand=[card(9211,'Segredo')];advance(g,11);
 assert.equal(g.pendingChoice,null);assert.equal(g.phase,'MAIN1');assert.equal(g.players[11].lifePoints,8000);
});
test('Catálogo PSV reaproveita o ID da mesma carta de outro pack sem criar nova entrada',()=>{
 const enabled=[card(41001,"Solomon's Lawbook",'Trap Card'),card(41002,'Inspection','Spell Card'),card(77585513,'Jinzo','Effect Monster')];
 const mapped=buildPsvCandidates(enabled,enabled);
 assert.equal(mapped.length,3);assert.equal(new Set(mapped.map(c=>c.id)).size,3);
 assert.equal(mapped.find(c=>c.name==='Inspection').id,41002);
});

test('Inspection pode ser ativada da mão como Magia Contínua, sem efeito instantâneo',()=>{
 const g=start();g.players[11].hand=[card(41002,'Inspection','Spell Card',{ownerId:11,instanceId:'inspection-hand',race:'Continuous'})];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,true,r.reason);assert.equal(g.players[11].hand.length,0);
 assert.ok(g.players[11].field.spells.some(c=>c?.name==='Inspection' && c.activated && !c.faceDown));
 assert.equal(g.pendingChoice,null);
});
test('Inspection é ofertada depois da manutenção de Mirror Wall sem apagar sua escolha',()=>{
 const g=start();inspection(g,11);g.players[22].hand=[card(9211,'Segredo')];
 g.players[22].field.spells[0]=card(35191415,'Mirror Wall','Trap Card',{ownerId:22,instanceId:'mirror',activated:true,faceDown:false});
 advance(g,11);assert.equal(g.pendingChoice?.type,'psv_mirror_wall_upkeep');
 const wallChoice=g.pendingChoice.candidates.find(c=>c.option==='destroy');
 const r=applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:wallChoice.choiceId});assert.equal(r.ok,true,r.reason);
 assert.equal(g.pendingChoice?.type,'psv_inspection');choose(g,11,'decline');assert.equal(g.phase,'MAIN1');
});
