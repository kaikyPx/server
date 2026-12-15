'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const SUPPLY=44072894,BAIT=7165085,SLIME=46821314,WORM=73216412,FUSION=5600127,POLY=24094653,GATE=33550694;
let seq=0;
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,instanceId:`lon90-${++seq}`,ownerId:1,first_tcg_date:'2003-03-01',race:'Warrior',attribute:'EARTH',atk:500,def:500,level:4,...extra});
function setup(){const reserve=(owner)=>Array.from({length:40},(_,i)=>c(owner*100000+i+90000,'Reserva','Normal Monster',{ownerId:owner}));
 const g=createGame({duelId:1690,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:reserve(1),deck2:reserve(2)});g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.extraDeck=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}return g;}
function ok(g,id,action){const res=applyAction(g,id,action);assert.equal(res.ok,true,`${action.type} => ${res.reason}`);return res;}
function pass(g){for(let i=0;i<16&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
const supply=()=>c(SUPPLY,'Supply','Flip Effect Monster',{ownerId:1});
const bait=()=>c(BAIT,'Bait Doll','Spell Card',{ownerId:1,race:'Normal'});
const slime=()=>c(SLIME,'Humanoid Slime','Normal Monster',{ownerId:1,race:'Aqua'});
const worm=()=>c(WORM,'Worm Drake','Normal Monster',{ownerId:1,race:'Reptile'});
const fusion=()=>c(FUSION,'Humanoid Worm Drake','Fusion Monster',{ownerId:1,level:7,atk:2200,def:2000});
const poly=()=>c(POLY,'Polymerization','Spell Card',{ownerId:1,race:'Normal'});
function summonPoly(g){const p=g.players[1];p.hand=[poly(),slime(),worm()];p.extraDeck=[fusion()];ok(g,1,{type:'FUSION_SUMMON',fusionSpellHandIndex:0,extraIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});pass(g);}
function flipSupply(g){const p=g.players[1];p.field.monsters[4]={...supply(),faceDown:true,position:'defense',summonedThisTurn:false};return ok(g,1,{type:'FLIP_SUMMON',slot:4});}
function setTarget(g,owner,card,slot=0){g.players[owner].field.spells[slot]={...card,ownerId:owner,faceDown:true,setTurn:2};return g.players[owner].field.spells[slot];}
function baitOn(g,refOwner=2,slot=0){const p=g.players[1];p.hand=[bait()];const t=g.players[refOwner].field.spells[slot];return ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:refOwner,zone:'spell',slot,instanceId:t.instanceId}});}
test('catálogo Supply e Bait Doll: aprovação só dos passcodes e tipos autênticos',()=>{
 for(const [id,name,type,key] of [[SUPPLY,'Supply','Flip Effect Monster','supply'],[BAIT,'Bait Doll','Spell Card','bait_doll']]){
  const card=c(id,name,type);assert.equal(getEffectDefinition(card)?.key,key);assert.equal(hasValidatedEffect(card),true);assert.equal(isApprovedGameCard(card),true);
  assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(isApprovedGameCard(c(id+1,name,type)),false);assert.equal(hasValidatedEffect(c(id,name,'Trap Card')),false);
  assert.ok(buildLonCandidates([],[{id,name,is_in_game:true}]).some(row=>row.id===id));
 }
});
test('Supply recebe escolha de dois materiais físicos enviados por Polymerization',()=>{
 const g=setup(),p=g.players[1];summonPoly(g);assert.equal(p.graveyard.filter(x=>x.lonFusionSentAsMaterial).length,2);
 flipSupply(g);assert.equal(g.pendingChoice?.type,'lon_supply_materials');assert.equal(g.pendingChoice.candidates.length,2);
 const choice=g.pendingChoice.candidates.map(c=>c.choiceId);const r=ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:choice});assert.equal(r.recovered,2);
 assert.equal(p.hand.filter(x=>[SLIME,WORM].includes(x.id)).length,2);assert.equal(p.graveyard.filter(x=>x.lonFusionSentAsMaterial).length,0);
});
test('Supply não permite escolher material duplicado, ID forjado ou carta que saiu da pilha',()=>{
 const g=setup();summonPoly(g);flipSupply(g);const choices=g.pendingChoice.candidates;
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[choices[0].choiceId,choices[0].choiceId]}).ok,false);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:['fake',choices[1].choiceId]}).ok,false);
 assert.equal(g.players[1].graveyard.filter(x=>x.lonFusionSentAsMaterial).length,2);
 g.players[1].graveyard.splice(g.players[1].graveyard.findIndex(c=>c.id===SLIME),1);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:choices.map(c=>c.choiceId)}).ok,false);
});
test('Supply não recupera cartas comuns do Cemitério que não foram materiais',()=>{
 const g=setup();g.players[1].graveyard=[slime(),worm()];flipSupply(g);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[1].hand.length,0);
});
test('Supply não recupera materiais banidos por Fusion Gate',()=>{
 const g=setup(),p=g.players[1];p.field.fieldSpell={...c(GATE,'Fusion Gate','Spell Card',{ownerId:1}),activated:true,faceDown:false};
 p.hand=[slime(),worm()];p.extraDeck=[fusion()];ok(g,1,{type:'FUSION_SUMMON',fusionGate:true,extraIndex:0,materials:[{source:'hand',index:0},{source:'hand',index:1}],position:'attack'});pass(g);
 assert.equal(p.banished.length,2);flipSupply(g);assert.equal(g.pendingChoice,null);
});
test('Supply respeita negação de efeitos FLIP por Royal Command',()=>{
 const g=setup(),p=g.players[1];summonPoly(g);setTarget(g,2,c(33950246,'Royal Command','Trap Card',{ownerId:2}),0);
 const royal=g.players[2].field.spells[0];royal.faceDown=false;royal.activated=true;
 flipSupply(g);assert.equal(g.pendingChoice,null);assert.equal(p.graveyard.filter(x=>x.lonFusionSentAsMaterial).length,2);
});
test('Bait Doll contra Magia baixada revela, não destrói, e é embaralhada no Deck',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];const spell=setTarget(g,2,c(24094653,'Polymerization','Spell Card',{ownerId:2}));const id=spell.instanceId,deck=p.deck.length;
 baitOn(g);pass(g);assert.equal(r.field.spells[0]?.instanceId,id);assert.equal(r.field.spells[0]?.faceDown,true);
 assert.equal(p.deck.length,deck+1);assert.equal(p.deck.some(card=>card.id===BAIT),true);
 assert.equal(p.graveyard.some(card=>card.id===BAIT),false);
});
test('Bait Doll força Jar of Greed ativada no turno correto, comprando 1',()=>{
 const g=setup(),r=g.players[2];setTarget(g,2,c(83968380,'Jar of Greed','Trap Card',{ownerId:2}));const deck=r.deck.length;
 baitOn(g);pass(g);assert.equal(r.field.spells[0],null);assert.equal(r.deck.length,deck-1);
 assert.ok(r.graveyard.some(card=>card.id===83968380));
});
test('Bait Doll força Waboku e dá proteção ao controlador da Armadilha',()=>{
 const g=setup(),r=g.players[2];setTarget(g,2,c(12607053,'Waboku','Trap Card',{ownerId:2}));baitOn(g);pass(g);
 assert.equal(r.wabokuUntilTurn,g.turn);assert.equal(r.field.spells[0],null);
});
test('Bait Doll destrói Mirror Force cujo momento de ativação não corresponde',()=>{
 const g=setup(),r=g.players[2];setTarget(g,2,c(44095762,'Mirror Force','Trap Card',{ownerId:2}));baitOn(g);pass(g);
 assert.equal(r.field.spells[0],null);assert.ok(r.graveyard.some(card=>card.id===44095762));
});
test('Bait Doll destrói a Armadilha se Jinzo impede seu efeito',()=>{
 const g=setup(),r=g.players[2];setTarget(g,2,c(83968380,'Jar of Greed','Trap Card',{ownerId:2}));
 r.field.monsters[0]=c(77585513,'Jinzo','Effect Monster',{ownerId:2,faceDown:false,position:'attack'});
 const deck=r.deck.length;baitOn(g);pass(g);assert.equal(r.deck.length,deck);assert.ok(r.graveyard.some(card=>card.id===83968380));
});
test('Bait Doll rejeita alvo face-up antes de consumir a Magia',()=>{
 const g=setup(),p=g.players[1];const t=setTarget(g,2,c(83968380,'Jar of Greed','Trap Card',{ownerId:2}));t.faceDown=false;p.hand=[bait()];
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:2,zone:'spell',slot:0,instanceId:t.instanceId}});
 assert.equal(result.ok,false);assert.equal(p.hand[0].id,BAIT);
});
test('Bait Doll com Armadilha alvo dependente de escolha preserva prioridade do dono',()=>{
 const g=setup(),r=g.players[2],p=g.players[1];
 const guard=setTarget(g,2,c(53582587,'Torrential Tribute','Trap Card',{ownerId:2}));
 // Torrential Tribute só pode responder a uma Invocação: resultado não depende da zona.
 baitOn(g);pass(g);assert.equal(r.field.spells[0],null);assert.equal(r.graveyard.some(card=>card.instanceId===guard.instanceId),true);
 assert.equal(g.pendingChoice,null);assert.equal(p.deck.some(c=>c.id===BAIT),true);
});
test('Bait Doll também pode selecionar uma Magia baixada do próprio controlador',()=>{
 const g=setup(),p=g.players[1];const spell=setTarget(g,1,c(POLY,'Polymerization','Spell Card',{ownerId:1}),1);
 baitOn(g,1,1);pass(g);assert.equal(p.field.spells[1]?.instanceId,spell.instanceId);
 assert.equal(p.field.spells[1].faceDown,true);
});
test('Bait Doll: armadilha contínua de momento livre permanece ativada',()=>{
 const g=setup(),r=g.players[2];setTarget(g,2,c(33950246,'Royal Command','Trap Card',{ownerId:2,race:'Continuous'}));
 baitOn(g);pass(g);assert.equal(r.field.spells[0]?.faceDown,false);assert.equal(r.field.spells[0]?.activated,true);
});
test('Bait Doll: a negação da ativação não embaralha a carta e não duplica',()=>{
 const g=setup(),p=g.players[1];setTarget(g,2,c(83968380,'Jar of Greed','Trap Card',{ownerId:2}));
 baitOn(g);
 if(g.chain){g.chain.links[0].negated=true;pass(g);}
 // Uma carta cuja ativação é negada é enviada ao Cemitério, não ao Deck.
 assert.equal(p.deck.filter(x=>x.id===BAIT).length,0);
 assert.equal(p.graveyard.filter(x=>x.id===BAIT).length,1);
});
test('Bait Doll abre escolha obrigatória de alvo para Dust Tornado e resolve o efeito original',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];
 setTarget(g,2,c(60082869,'Dust Tornado','Trap Card',{ownerId:2}));
 setTarget(g,1,c(POLY,'Polymerization','Spell Card',{ownerId:1}),0);
 const polyTarget=p.field.spells[0];baitOn(g);pass(g);
 assert.equal(g.pendingChoice?.type,'lon_bait_forced_target');assert.equal(g.pendingChoice?.playerId,2);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'nonexistent'}).ok,false);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'nonexistent'}).ok,false);
 const chosen=g.pendingChoice.candidates.find(item=>item.ref?.instanceId===polyTarget.instanceId);
 assert.ok(chosen,'deve permitir destruir a Magia rival');
 ok(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:chosen.choiceId});
 assert.equal(g.pendingChoice,null);assert.equal(p.field.spells[0],null);
 assert.ok(p.graveyard.some(card=>card.instanceId===polyTarget.instanceId));
 assert.ok(r.graveyard.some(card=>card.id===60082869));
});
test('Bait Doll força Ring of Destruction em turno rival com escolha de alvo legal e dano aos dois',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];
 const enemy=p.field.monsters[0]=c(424242,'Soldado','Normal Monster',{ownerId:1,atk:800,faceDown:false,position:'attack'});
 setTarget(g,2,c(83555666,'Ring of Destruction','Trap Card',{ownerId:2}));baitOn(g);pass(g);
 assert.equal(g.pendingChoice?.type,'lon_bait_forced_target');
 const option=g.pendingChoice.candidates.find(item=>item.ref?.instanceId===enemy.instanceId);assert.ok(option);
 ok(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:option.choiceId});
 assert.equal(p.field.monsters[0],null);assert.equal(p.lifePoints,7200);assert.equal(r.lifePoints,7200);
});
