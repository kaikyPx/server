'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const {isFusionSpell}=require('../src/game/summon.rules');
const GATE=33550694,DEFUSION=95286165,FUSION=5600127,SLIME=46821314,WORM=73216412,POLY=24094653;
let serial=0;
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,level:4,atk:800,def:2000,first_tcg_date:'2003-03-01',race:'Aqua',attribute:'WATER',instanceId:`lon87-${++serial}`,...extra});
const gate=(ownerId=1)=>c(GATE,'Fusion Gate','Spell Card',{race:'Field',ownerId});
const deFusion=(ownerId=1)=>c(DEFUSION,'De-Fusion','Spell Card',{race:'Quick-Play',ownerId});
const poly=(ownerId=1)=>c(POLY,'Polymerization','Spell Card',{race:'Normal',ownerId});
const fusion=(ownerId=1)=>c(FUSION,'Humanoid Worm Drake','Fusion Monster',{ownerId,level:7,atk:2200,def:2000});
const slime=(ownerId=1)=>c(SLIME,'Humanoid Slime','Normal Monster',{ownerId});
const worm=(ownerId=1)=>c(WORM,'Worm Drake','Normal Monster',{ownerId});
function setup(){const deck=id=>Array.from({length:40},(_,i)=>c(id*100000+1000+i,`Reserva ${id}-${i}`,'Normal Monster',{ownerId:id}));
 const g=createGame({duelId:1687,user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.extraDeck=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;}
function ok(g,p,action){const r=applyAction(g,p,action);assert.equal(r.ok,true,`${action.type}: ${r.reason}`);return r;}
function pass(g){for(let i=0;i<12&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null,'a corrente deve encerrar');}
function fusionSummon(g,who=1,usingGate=true){const p=g.players[who];p.extraDeck=[fusion(who)];p.hand=usingGate?[slime(who),worm(who)]:[poly(who),slime(who),worm(who)];const m=usingGate?[0,1]:[1,2];const r=ok(g,who,{type:'FUSION_SUMMON',...(usingGate?{fusionGate:true}:{fusionSpellHandIndex:0}),extraIndex:0,materials:m.map(index=>({source:'hand',index})),position:'attack'});pass(g);return r;}
function activeGate(g,who=1){const x=gate(who);x.activated=true;x.faceDown=false;g.players[who].field.fieldSpell=x;return x;}
function activateDeFusion(g,who,owner,slot=0){const p=g.players[who],target=g.players[owner].field.monsters[slot];p.hand=[deFusion(who)];return ok(g,who,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:owner,zone:'monster',slot,instanceId:target.instanceId}});}
function select(g,who,option){assert.ok(g.pendingChoice,'De-Fusion deveria oferecer escolha');const hit=g.pendingChoice.candidates.find(c=>c.option===option);assert.ok(hit);return ok(g,who,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[hit.choiceId]});}

test('LON: IDs e catálogo aprovados somente para as duas cartas corretas',()=>{
 for(const [id,name] of [[GATE,'Fusion Gate'],[DEFUSION,'De-Fusion']]) {
  const card=id===GATE?gate():deFusion();
  assert.equal(getEffectDefinition(card)?.key,id===GATE?'fusion_gate':'de_fusion');
  assert.equal(hasValidatedEffect(card),true);
  assert.equal(isApprovedGameCard(card),true);
  assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.ok(CURATED_CARD_IDS.includes(id));
  assert.ok(buildLonCandidates([],[{id,name,is_in_game:true}]).some(x=>x.id===id));
  assert.equal(hasValidatedEffect(c(id+1,name,'Spell Card')),false,'mesmo nome e ID falso nao libera');
 }
 assert.equal(isFusionSpell(gate()),false,'Fusion Gate nao e Polymerization');
 assert.equal(isFusionSpell(poly()),true);
});

test('Fusion Gate: ativa da mao como Campo e permanece face-up',()=>{
 const g=setup(),p=g.players[1];p.hand=[gate()];ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);
 assert.equal(p.field.fieldSpell?.id,GATE);assert.equal(p.field.fieldSpell?.activated,true);assert.equal(p.hand.length,0);
});

test('Fusion Gate: fusao com materiais banidos e sem consumir o Campo',()=>{
 const g=setup(),p=g.players[1];const field=activeGate(g);fusionSummon(g);
 assert.equal(p.field.fieldSpell?.instanceId,field.instanceId);assert.equal(p.extraDeck.length,0);
 assert.equal(p.field.monsters.filter(Boolean).length,1);
 assert.equal(p.banished.filter(x=>[SLIME,WORM].includes(x.id)).length,2);
 assert.equal(p.graveyard.filter(x=>[SLIME,WORM].includes(x.id)).length,0);
 assert.equal(p.field.monsters[0].fusionMaterialInstances.length,2);
});

test('Fusion Gate: materiais de campo sao banidos e liberam zona para a Fusao',()=>{
 const g=setup(),p=g.players[1];activeGate(g);p.extraDeck=[fusion()];p.hand=[slime()];p.field.monsters[0]=worm();
 ok(g,1,{type:'FUSION_SUMMON',fusionGate:true,extraIndex:0,materials:[{source:'field',index:0},{source:'hand',index:0}],position:'attack'});pass(g);
 assert.equal(p.banished.length,2);assert.equal(p.field.monsters.filter(Boolean).length,1);
 assert.equal(p.graveyard.length,0);
});

test('Fusion Gate: campo compartilhado permite ao oponente invocar em seu proprio turno',()=>{
 const g=setup();activeGate(g,1);g.activePlayerId=2;g.turn=6;fusionSummon(g,2);
 assert.equal(g.players[2].field.monsters.some(m=>m?.id===FUSION),true);
 assert.equal(g.players[1].field.fieldSpell?.id,GATE);
});

test('Fusion Gate: recusado sem Campo ativo e nunca consome cartas',()=>{
 const g=setup(),p=g.players[1];p.extraDeck=[fusion()];p.hand=[slime(),worm()];
 const action={type:'FUSION_SUMMON',fusionGate:true,extraIndex:0,materials:[{source:'hand',index:0},{source:'hand',index:1}],position:'attack'};
 assert.equal(applyAction(g,1,action).ok,false);assert.equal(p.hand.length,2);
 let x=activeGate(g);x.faceDown=true;assert.equal(applyAction(g,1,action).ok,false);assert.equal(p.hand.length,2);
 x.faceDown=false;x.activated=false;assert.equal(applyAction(g,1,action).ok,false);assert.equal(p.extraDeck.length,1);
});

test('Fusion Gate: materiais incorretos falham antes de banir',()=>{
 const g=setup(),p=g.players[1];activeGate(g);p.extraDeck=[fusion()];p.hand=[slime(),slime()];
 const r=applyAction(g,1,{type:'FUSION_SUMMON',fusionGate:true,extraIndex:0,materials:[{source:'hand',index:0},{source:'hand',index:1}],position:'attack'});
 assert.equal(r.ok,false);assert.equal(p.hand.length,2);assert.equal(p.banished.length,0);
});

test('Fusion Gate: nao ignora Jam Breeding Machine',()=>{
 const g=setup(),p=g.players[1];activeGate(g);p.field.spells[0]=c(21770260,'Jam Breeding Machine','Spell Card',{race:'Continuous',faceDown:false,activated:true,ownerId:1});p.extraDeck=[fusion()];p.hand=[slime(),worm()];
 const r=applyAction(g,1,{type:'FUSION_SUMMON',fusionGate:true,extraIndex:0,materials:[{source:'hand',index:0},{source:'hand',index:1}],position:'attack'});
 assert.equal(r.ok,false);assert.equal(p.hand.length,2);
});

test('Polimerizacao registra materiais fisicos para De-Fusion',()=>{
 const g=setup(),p=g.players[1];fusionSummon(g,1,false);
 const summoned=p.field.monsters.find(Boolean),ids=summoned.fusionMaterialInstances.map(x=>x.instanceId);
 assert.equal(ids.length,2);assert.ok(ids.every(id=>p.graveyard.some(x=>x.instanceId===id)));
});

test('De-Fusion: devolve Fusao ao Extra e recupera materiais originais do Cemiterio',()=>{
 const g=setup(),p=g.players[1];fusionSummon(g,1,false);activateDeFusion(g,1,1);pass(g);
 assert.equal(p.field.monsters.some(Boolean),false);assert.equal(p.extraDeck.length,1);
 assert.equal(g.pendingChoice?.type,'lon_de_fusion_materials');
 const picked=select(g,1,'summon');assert.equal(picked.materialSummons,2);pass(g);
 assert.deepEqual(p.field.monsters.filter(Boolean).map(c=>c.id).sort(),[SLIME,WORM].sort());
 assert.equal(p.graveyard.some(x=>x.id===SLIME||x.id===WORM),false);
});

test('De-Fusion: e possivel recusar invocar os materiais',()=>{
 const g=setup(),p=g.players[1];fusionSummon(g,1,false);activateDeFusion(g,1,1);pass(g);
 const r=select(g,1,'decline');assert.equal(r.materialSummons,0);
 assert.equal(p.field.monsters.some(Boolean),false);assert.equal(p.graveyard.filter(x=>[SLIME,WORM].includes(x.id)).length,2);
});

test('De-Fusion: com materiais banidos por Fusion Gate retorna monstro mas nao invoca do Cemiterio',()=>{
 const g=setup(),p=g.players[1];activeGate(g);fusionSummon(g);activateDeFusion(g,1,1);pass(g);
 assert.equal(p.extraDeck.length,1);assert.equal(g.pendingChoice,null);assert.equal(p.banished.length,2);
});

test('De-Fusion: somente originais fisicos do Cemiterio, jamais copias da mesma carta',()=>{
 const g=setup(),p=g.players[1];fusionSummon(g,1,false);
 p.graveyard=p.graveyard.filter(x=>x.id!==SLIME);p.graveyard.push(slime());
 activateDeFusion(g,1,1);pass(g);
 assert.equal(g.pendingChoice,null);assert.equal(p.extraDeck.length,1);
});

test('De-Fusion: nao oferece invocacao se as zonas nao comportam materiais',()=>{
 const g=setup(),p=g.players[1];fusionSummon(g,1,false);
 for(let i=1;i<5;i++)p.field.monsters[i]=c(1000+i,'Ocupante '+i);
 activateDeFusion(g,1,1);pass(g);assert.equal(g.pendingChoice,null);
});

test('De-Fusion: nao devolve Monstro Normal ou Carta Baixada',()=>{
 const g=setup(),p=g.players[1];p.field.monsters[0]=slime();p.hand=[deFusion()];
 let r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:p.field.monsters[0].instanceId}});
 assert.equal(r.ok,false);assert.equal(p.hand.length,1);
 p.field.monsters[0]=fusion();p.field.monsters[0].faceDown=true;
 r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:p.field.monsters[0].instanceId}});
 assert.equal(r.ok,false);assert.equal(p.hand.length,1);
});

test('De-Fusion: Fusion controlada pelo rival volta ao Extra Deck do verdadeiro dono',()=>{
 const g=setup(),p1=g.players[1],p2=g.players[2];p2.field.monsters[0]=fusion(1);
 activateDeFusion(g,1,2);pass(g);
 assert.equal(p2.field.monsters[0],null);assert.equal(p1.extraDeck.length,1);assert.equal(p2.extraDeck.length,0);
});
