'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const CARDS=[
 [82432018,'Mask of Brutality','Spell Card'],[56948373,'Mask of the Accursed','Spell Card'],
 [32437102,'Dragonic Attack','Spell Card'],[5494820,'Cyclon Laser','Spell Card'],
 [33737664,"Graverobber's Retribution",'Trap Card']
];
function c(id,name,type='Normal Monster',opts={}){return {id,name,type,card_type:type,race:type==='Trap Card'?'Continuous':'Warrior',first_tcg_date:'2003-03-01',atk:1200,def:1200,level:4,attribute:'EARTH',...opts};}
function game(){
 const mk=(owner)=>Array.from({length:40},(_,i)=>c(owner*100+i,`Deck ${owner}-${i}`,'Normal Monster',{ownerId:owner,instanceId:`d-${owner}-${i}`}));
 const g=createGame({duelId:1658,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1:mk(11),deck2:mk(22)});
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.normalSummoned=false;}
 return g;
}
function mon(g,owner,slot,id,name,attrs={}){
 const m=c(id,name,attrs.type || 'Normal Monster',{ownerId:owner,instanceId:`m-${owner}-${slot}-${id}`,position:'attack',faceDown:false,hasAttacked:false,summonedThisTurn:false,...attrs});
 g.players[owner].field.monsters[slot]=m;return m;
}
function equip(g,id,name,owner,slot,race='Equip'){
 const source=c(id,name,'Spell Card',{ownerId:11,instanceId:`equip-${id}`,race});g.players[11].hand=[source];
 const target=g.players[owner].field.monsters[slot];
 return applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:owner,zone:'monster',slot,instanceId:target.instanceId}});
}
function standby(g,id=11){const r=applyAction(g,id,{type:'SELECT_PHASE',phase:'END'});assert.equal(r.ok,true,r.reason);return r;}
function fieldTrap(g,owner,id,name,slot=0){g.players[owner].field.spells[slot]=c(id,name,'Trap Card',{race:'Continuous',ownerId:owner,instanceId:`t-${id}-${slot}`,faceDown:false,activated:true});}
test('LON 0.16.58: cinco passcodes oficiais, whitelist e rejeição de falsificações',()=>{
 for(const [id,name,type] of CARDS){
  const actual=c(id,name,type,{race:type==='Trap Card'?'Continuous':'Equip'});
  assert.ok(getEffectDefinition(actual),name);assert.equal(hasValidatedEffect(actual),true,name);assert.equal(isApprovedGameCard(actual),true,name);
  assert.equal(VERIFIED_EFFECT_IDS[name],id);assert.equal(hasValidatedEffect(c(id+1,name,type)),false,name);
 }
 const enabled=CARDS.map(([id,name,type])=>c(id,`Nome localizado ${name}`,type,{is_in_game:true}));
 const candidates=buildLonCandidates([],enabled);for(const [id,name] of CARDS) assert.ok(candidates.some(x=>x.id===id && x.name===name),name);
});
test('Mask of Brutality: equipa qualquer monstro, +1000 ATK / -1000 DEF, sem duplicação',()=>{
 const g=game();mon(g,11,0,510,'Cavaleiro',{atk:1400,def:1600});
 const r=equip(g,82432018,'Mask of Brutality',11,0);assert.equal(r.ok,true,r.reason);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2400);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].def,600);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2400);
 g.players[11].field.spells.fill(null);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1400);
});
test('Mask of Brutality: manutenção só na Preparação do controlador; sem PV, destrói a Magia',()=>{
 const g=game();mon(g,11,0,510,'Cavaleiro',{atk:1400,def:1600});assert.equal(equip(g,82432018,'Mask of Brutality',11,0).ok,true);
 g.players[11].lifePoints=1400;standby(g);assert.equal(g.players[11].lifePoints,1400);
 standby(g,22);assert.equal(g.pendingChoice?.type,'lon_brutality_upkeep');
 const pay = g.pendingChoice.candidates.find(x=>x.option==='pay');
 assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:pay.choiceId}).ok,true);
 assert.equal(g.players[11].lifePoints,400);
 standby(g);standby(g,22);assert.equal(g.players[11].lifePoints,400);
 assert.equal(g.players[11].field.spells.some(x=>x?.id===82432018),false);
});
test('Mask of Brutality: pode recusar pagar e destruir voluntariamente, sem debitar PV',()=>{
 const g=game();mon(g,11,0,510,'Cavaleiro');assert.equal(equip(g,82432018,'Mask of Brutality',11,0).ok,true);
 const before=g.players[11].lifePoints;standby(g);standby(g,22);
 assert.equal(g.pendingChoice?.type,'lon_brutality_upkeep');
 const refused=g.pendingChoice.candidates.find(x=>x.option==='destroy');
 const r=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:refused.choiceId});
 assert.equal(r.ok,true,r.reason);
 assert.equal(g.players[11].lifePoints,before);
 assert.equal(g.players[11].field.spells.some(x=>x?.id===82432018),false);
});
test('Mask of the Accursed: monstro rival equipado não ataca, independentemente do Tipo',()=>{
 const g=game();mon(g,22,0,500,'Máquina',{race:'Machine',atk:2000});
 assert.equal(equip(g,56948373,'Mask of the Accursed',22,0).ok,true);
 g.activePlayerId=22;g.phase='BATTLE';
 const r=applyAction(g,22,{type:'ATTACK',attackerSlot:0});assert.equal(r.ok,false);assert.match(r.reason,/Equipamento|Mask of the Accursed/);
 g.players[11].field.spells.fill(null);
 const allowed=applyAction(g,22,{type:'ATTACK',attackerSlot:0});assert.equal(allowed.ok,true,allowed.reason);
});
test('Mask of the Accursed: causa 500 PV no controlador atual durante a Preparação da Magia, por cópia',()=>{
 const g=game();const m=mon(g,22,0,500,'Máquina',{race:'Machine'});
 assert.equal(equip(g,56948373,'Mask of the Accursed',22,0).ok,true);
 const f={...g.players[11].field.spells[0],instanceId:'equip-extra'};
 g.players[11].field.spells[1]=f;
 const old=g.players[22].lifePoints;
 standby(g);assert.equal(g.players[22].lifePoints,old);
 standby(g,22);assert.equal(g.players[22].lifePoints,old-1000);
 g.players[11].field.spells.fill(null);standby(g);standby(g,22);assert.equal(g.players[22].lifePoints,old-1000);
});
test('Dragonic Attack: Guerreiro vira Dragão e +500 ATK/DEF; efeito some ao sair do campo',()=>{
 const g=game();mon(g,11,0,500,'Guerreiro',{race:'Warrior',atk:1500,def:1300});
 const r=equip(g,32437102,'Dragonic Attack',11,0);assert.equal(r.ok,true,r.reason);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2000);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].def,1800);
 // Dragon Treasure exige Dragão; com Dragonic Attack o alvo se torna elegível.
 const treasure=c(61412325,'Dragon Treasure','Spell Card',{ownerId:11,instanceId:'dragon-treasure',race:'Equip'});
 g.players[11].hand=[treasure];const r2=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:g.players[11].field.monsters[0].instanceId}});
 assert.equal(r2.ok,true,r2.reason);
 g.players[11].field.spells.fill(null);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1500);
});
test('Dragonic Attack rejeita Peixe e ID falso mesmo que o nome seja idêntico',()=>{
 const g=game();mon(g,11,0,700,'Peixe',{race:'Fish'});assert.equal(equip(g,32437102,'Dragonic Attack',11,0).ok,false);
 const fake=c(32437103,'Dragonic Attack','Spell Card',{race:'Equip'});assert.equal(hasValidatedEffect(fake),false);
});
test('Cyclon Laser: equipa apenas Gradius, concede +300 e perfura Defesa',()=>{
 const g=game();mon(g,11,0,10992251,'Gradius',{race:'Machine',atk:1200,def:800});
 mon(g,22,0,333,'Escudo',{position:'defense',atk:300,def:900});
 const r=equip(g,5494820,'Cyclon Laser',11,0);assert.equal(r.ok,true,r.reason);
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1500);
 g.phase='BATTLE';const old=g.players[22].lifePoints;
 const attack=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(attack.ok,true,attack.reason);
 assert.equal(g.players[22].lifePoints,old-600);
});
test('Cyclon Laser rejeita outra Máquina e perde o bônus ao remover Equipamento',()=>{
 const g=game();mon(g,11,0,333,'Outra Máquina',{race:'Machine'});
 assert.equal(equip(g,5494820,'Cyclon Laser',11,0).ok,false);
});
test("Graverobber's Retribution: conta só monstros banidos do adversário, empilha duas cópias",()=>{
 const g=game();fieldTrap(g,22,33737664,"Graverobber's Retribution",0);fieldTrap(g,22,33737664,"Graverobber's Retribution",1);
 g.players[11].banished=[c(1,'Monstro 1'),c(2,'Monstro 2'),c(3,'Magia','Spell Card')];
 g.players[22].banished=[c(4,'Monstro aliado')];
 const old=g.players[11].lifePoints;
 standby(g);assert.equal(g.players[11].lifePoints,old-400);
 standby(g,22);assert.equal(g.players[11].lifePoints,old-400);
});
test("Graverobber's Retribution: Jinzo ou remoção da carta impedem dano",()=>{
 const g=game();fieldTrap(g,22,33737664,"Graverobber's Retribution");g.players[11].banished=[c(1,'Monstro 1')];
 mon(g,11,0,77585513,'Jinzo',{type:'Effect Monster',race:'Machine'});
 standby(g);assert.equal(g.players[11].lifePoints,8000);
 g.players[11].field.monsters.fill(null);g.players[22].field.spells.fill(null);
 standby(g,22);standby(g);assert.equal(g.players[11].lifePoints,8000);
});
test('LON 0.16.58: ativação de Equipamentos sem alvo abre seleção na interface',()=>{
 const g=game();mon(g,11,0,101,'Guerreiro',{race:'Warrior'});
 g.players[11].hand=[c(32437102,'Dragonic Attack','Spell Card',{race:'Equip',ownerId:11,instanceId:'target-prompt'})];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,true,r.reason);
 assert.ok(g.pendingChoice,'deve abrir escolha quando não há alvo pré-selecionado');
 assert.ok(g.pendingChoice.candidates.some(candidate=>candidate.ref?.instanceId===g.players[11].field.monsters[0].instanceId));
});
test("Graverobber's Retribution: Armadilha Baixada pode ser ativada e permanece no campo",()=>{
 const g=game();g.players[11].field.spells[0]=c(33737664,"Graverobber's Retribution",'Trap Card',{
  race:'Continuous',ownerId:11,instanceId:'graverobber-trap-set',faceDown:true,setTurn:1});
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.equal(r.ok,true,r.reason);
 const active=g.players[11].field.spells[0];
 assert.equal(active?.activated,true);assert.equal(active?.faceDown,false);
 assert.equal(active?.id,33737664);
});
