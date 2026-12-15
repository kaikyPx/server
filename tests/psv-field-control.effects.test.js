'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');
const make = (id,name,type='Normal Monster',extra={}) => ({id,name,type,card_type:type,level:3,atk:800,def:700,attribute:'DARK',race:'Warrior',first_tcg_date:'2002-10-20',...extra});
const shadow = (extra={}) => make(58621589, 'Shadow of Eyes','Trap Card',{instanceId:'shadow',ownerId:22,faceDown:true,setTurn:1,...extra});
const earthshaker = (extra={}) => make(60866277,'Earthshaker','Trap Card',{instanceId:'earth',ownerId:11,faceDown:true,setTurn:1,...extra});
function setup(){
 const g = createGame({duelId:159,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>make(15000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>make(16000+i,'B'+i))});
 for (const id of [11,22]) {const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);}
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;
}
function choose(g, id, name) { const c = g.pendingChoice?.candidates?.find(c=>c.attribute===name); assert.ok(c,`missing ${name}`);const r=applyAction(g,id,{type:'RESOLVE_PENDING_CHOICE',choiceId:c.choiceId});assert.equal(r.ok,true,r.reason);return r; }
function setMonster(g){g.players[11].hand=[make(123,'Man-Eater Bug','Flip Effect Monster',{instanceId:'bug'})];const r=applyAction(g,11,{type:'SUMMON',handIndex:0,position:'defense'});assert.equal(r.ok,true,r.reason);return r;}
for (const [name,id,key] of [['Shadow of Eyes',58621589,'shadow_of_eyes'],['Earthshaker',60866277,'earthshaker']]) {
 test(`${name}: ID original, tipo de Armadilha, whitelist e catálogo sem repetição`,()=>{
  const card=make(id,name,'Trap Card');assert.equal(getEffectDefinition(card)?.key,key);assert.equal(hasValidatedEffect(card),true);assert.equal(isApprovedGameCard(card),true);
  assert.equal(hasValidatedEffect(make(id,name,'Spell Card')),false);
  const linked=buildPsvCandidates([card,card], [card,card]);assert.equal(linked.length,1);assert.equal(linked[0].id,id);
 });
}
test('Shadow of Eyes: só abre resposta a monstro colocado quando armadilha válida existe',()=>{
 const g=setup();assert.equal(setMonster(g).chainOpened,false);
 const h=setup();h.players[22].field.spells[0]=shadow();assert.equal(setMonster(h).chainOpened,true);assert.equal(h.chain.priorityPlayerId,22);
});
test('Shadow of Eyes: ativa apenas na resposta ao Set e revela sem ativar FLIP',()=>{
 const g=setup();g.players[22].field.spells[0]=shadow();setMonster(g);
 const r=applyAction(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);
 if (g.chain) assert.equal(applyAction(g,11,{type:'CHAIN_PASS'}).ok,true);
 assert.equal(g.players[11].field.monsters[0].position,'attack');assert.equal(g.players[11].field.monsters[0].faceDown,false);
 assert.equal(g.players[11].field.monsters[0].psvNormalOrFlipSummonedTurn,undefined);
 assert.equal(g.players[22].graveyard.some(card=>card.name==='Shadow of Eyes'),true);
 assert.equal(g.pendingChoice,null);
});
test('Shadow of Eyes: fora da janela não permite ativação',()=>{
 const g=setup();g.players[11].field.spells[0]=shadow({ownerId:11});const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,false);
});
test('Shadow of Eyes: Jinzo impede a janela e mantém monstro oculto',()=>{
 const g=setup();g.players[22].field.spells[0]=shadow();g.players[22].field.monsters[0]=make(77585513,'Jinzo','Effect Monster',{faceDown:false,instanceId:'jinzo'});
 assert.equal(setMonster(g).chainOpened,false);assert.equal(g.players[11].field.monsters[0].faceDown,true);
});
test('Shadow of Eyes: carta colocada no próprio turno não gera janela de resposta',()=>{
 const g=setup();g.players[22].field.spells[0]=shadow({setTurn:3});assert.equal(setMonster(g).chainOpened,false);
});
test('Shadow of Eyes: não revela a carta ao rival antes da resolução',()=>{
 const g=setup();g.players[22].field.spells[0]=shadow();setMonster(g);
 const rivalView=viewFor(g,22);assert.equal(rivalView.players[11].field.monsters[0].name,undefined);
 assert.equal(rivalView.chain.context.summonedAtk,null);
 assert.equal(rivalView.log?.some(entry=>/Man-Eater Bug/i.test(entry.message || '')),false);
});
test('Earthshaker: controlador escolhe dois atributos, oponente seleciona qual destruir',()=>{
 const g=setup();g.players[11].field.spells[0]=earthshaker();g.players[11].field.monsters[0]=make(21,'Earth','Normal Monster',{attribute:'EARTH',faceDown:false,instanceId:'earthmonster'});
 g.players[22].field.monsters[0]=make(22,'Dark','Normal Monster',{attribute:'DARK',faceDown:false,instanceId:'darkmonster'});
 g.players[22].field.monsters[1]=make(23,'Hidden','Normal Monster',{attribute:'DARK',faceDown:true,instanceId:'hidden'});
 let r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);assert.equal(g.pendingChoice.type,'psv_earthshaker_attribute');
 choose(g,11,'dark');assert.equal(g.pendingChoice.type,'psv_earthshaker_attribute');
 assert.equal(g.pendingChoice.candidates.some(c=>c.attribute==='dark'),false);
 choose(g,11,'earth');assert.equal(g.pendingChoice.type,'psv_earthshaker_destroy');assert.equal(g.pendingChoice.playerId,22);
 assert.equal(viewFor(g,11).pendingChoice.waiting,true);
 choose(g,22,'dark');assert.equal(g.players[22].field.monsters[0],null);assert.ok(g.players[11].field.monsters[0]);assert.ok(g.players[22].field.monsters[1]);
 assert.equal(g.players[22].graveyard.some(c=>c.name==='Dark'),true);
});
test('Earthshaker: primeiro jogador não pode escolher Atributo repetido nem escolha adversária',()=>{
 const g=setup();g.players[11].field.spells[0]=earthshaker();assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,true);
 choose(g,11,'water');assert.equal(g.pendingChoice.candidates.some(c=>c.attribute==='water'),false);
 assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
});
test('Earthshaker: não afeta monstros de outro Atributo nem monstros face-down',()=>{
 const g=setup();g.players[11].field.spells[0]=earthshaker();g.players[22].field.monsters[0]=make(91,'Protected','Normal Monster',{attribute:'WIND',faceDown:true,instanceId:'x'});
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,true);choose(g,11,'wind');choose(g,11,'water');choose(g,22,'wind');
 assert.ok(g.players[22].field.monsters[0]);
});
test('Earthshaker: Jinzo impede a ativação antes de abrir a seleção',()=>{
 const g=setup();g.players[11].field.spells[0]=earthshaker();g.players[22].field.monsters[0]=make(77585513,'Jinzo','Effect Monster',{faceDown:false,instanceId:'jinzo'});
 assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);assert.equal(g.pendingChoice,null);
});
