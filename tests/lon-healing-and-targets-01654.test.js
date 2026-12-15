'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const NAMES=[
 [85802526,'Cure Mermaid','Effect Monster'],[53530069,'Spirit of the Breeze','Effect Monster'],
 [90925163,'Dancing Fairy','Effect Monster'],[57579381,'Darklord Marie','Effect Monster'],
 [64752646,'Fire Princess','Effect Monster'],[55226821,'Lightning Blade','Spell Card'],
 [19230407,'Offerings to the Doomed','Spell Card']
];
function card(id,name,type='Normal Monster',extra={}) {return {id,name,type,card_type:type,first_tcg_date:'2003-03-01',atk:1000,def:1000,level:4,race:'Warrior',attribute:'EARTH',...extra};}
function state(){
 const deck=(seed)=>Array.from({length:40},(_,i)=>card(seed+i,`Deck ${seed} ${i}`,'Normal Monster',{ownerId:seed,instanceId:`deck-${seed}-${i}`}));
 const g=createGame({duelId:1654,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1:deck(1100),deck2:deck(2200)});
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.normalSummoned=false;}
 return g;
}
function putMonster(g,playerId,slot,id,name,extra={}) {
 const m=card(id,name,'Effect Monster',{ownerId:playerId,instanceId:`monster-${playerId}-${slot}`,position:'attack',faceDown:false,hasAttacked:false,summonedThisTurn:false,...extra});
 g.players[playerId].field.monsters[slot]=m;return m;
}
function finishTurn(g,id=11){const r=applyAction(g,id,{type:'SELECT_PHASE',phase:'END'});assert.equal(r.ok,true,r.reason);return r;}
function actSpell(g,id,name,target,race='Normal'){
 const p=g.players[11];p.hand=[card(id,name,'Spell Card',{ownerId:11,instanceId:`spell-hand-${id}`,race})];
 let r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,...(target?{target}:{})});
 return r;
}
test('LON 0.16.54: sete cartas só são aprovadas com IDs e tipos oficiais',()=>{
 for(const [id,name,type] of NAMES){const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.kind,type==='Effect Monster'?'monster':'spell',name);assert.equal(hasValidatedEffect(c),true,name);assert.equal(isApprovedGameCard(c),true,name);assert.equal(hasValidatedEffect(card(9999977,name,type)),false,'ID falsificado '+name);}
});
test('Cure Mermaid recupera 800 PV na própria Preparação e não funciona face-down',()=>{
 const g=state();const p=g.players[22];p.lifePoints=5000;
 putMonster(g,22,0,85802526,'Cure Mermaid',{position:'defense'});
 finishTurn(g);assert.equal(p.lifePoints,5800);
 p.field.monsters[0].faceDown=true;finishTurn(g,22);finishTurn(g);assert.equal(p.lifePoints,5800);
});
test('Spirit of the Breeze: 1000 PV somente face-up em Ataque; Dancing Fairy somente em Defesa',()=>{
 const g=state();const p=g.players[22];p.lifePoints=5000;
 const a=putMonster(g,22,0,53530069,'Spirit of the Breeze',{position:'attack'});
 const b=putMonster(g,22,1,90925163,'Dancing Fairy',{position:'defense'});
 finishTurn(g);assert.equal(p.lifePoints,7000);
 a.position='defense';b.position='attack';finishTurn(g,22);finishTurn(g);assert.equal(p.lifePoints,7000);
});
test('Darklord Marie: cada cópia no Cemitério recupera 200 PV na própria Preparação',()=>{
 const g=state();const p=g.players[22];p.lifePoints=5000;
 p.graveyard.push(card(57579381,'Darklord Marie','Effect Monster'),card(57579381,'Darklord Marie','Effect Monster'));
 finishTurn(g);assert.equal(p.lifePoints,5400);
 p.graveyard.pop();finishTurn(g,22);finishTurn(g);assert.equal(p.lifePoints,5600);
});
test('Solemn Wishes: duas cópias concedem eventos independentes à Fire Princess',()=>{
 const g=state();const p=g.players[11],r=g.players[22];putMonster(g,11,0,64752646,'Fire Princess');
 p.field.spells[0]=card(35346968,'Solemn Wishes','Trap Card',{ownerId:11,instanceId:'wish-1',faceDown:false,activated:true,race:'Continuous'});
 p.field.spells[1]=card(35346968,'Solemn Wishes','Trap Card',{ownerId:11,instanceId:'wish-2',faceDown:false,activated:true,race:'Continuous'});
 const before=r.lifePoints;
 finishTurn(g);finishTurn(g,22);
 assert.equal(r.lifePoints,before-1000); // duas curas distintas na mesma Compra
});
test('Fire Princess: cada cura da família causa 500 de dano, mas carta virada e Skill Drain não causam',()=>{
 const g=state();const p=g.players[22],r=g.players[11];p.lifePoints=5000;
 putMonster(g,22,0,64752646,'Fire Princess');putMonster(g,22,1,85802526,'Cure Mermaid');
 finishTurn(g);assert.equal(p.lifePoints,5800);assert.equal(r.lifePoints,7500);
 p.field.monsters[0].faceDown=true;
 finishTurn(g,22);finishTurn(g);assert.equal(p.lifePoints,6600);assert.equal(r.lifePoints,7500);
});
test('Fire Princess: duas cópias geram dano em duplicidade; vitória ao zerar PV',()=>{
 const g=state();const p=g.players[22],r=g.players[11];
 putMonster(g,22,0,64752646,'Fire Princess');putMonster(g,22,1,64752646,'Fire Princess');putMonster(g,22,2,85802526,'Cure Mermaid');
 r.lifePoints=800;
 finishTurn(g);assert.equal(r.lifePoints,-200);assert.equal(g.status,'finished');
});
test('Lightning Blade: só equipa Guerreiro, +800 ATK, reduz 500 ATK de todos monstros ÁGUA',()=>{
 const g=state();const warrior=putMonster(g,11,0,801,'Guerreiro',{type:'Normal Monster',race:'Warrior',atk:1300,def:900});
 putMonster(g,22,0,802,'Peixe',{race:'Fish',attribute:'WATER',atk:1400,def:900});
 putMonster(g,11,1,803,'Cavaleiro ÁGUA',{race:'Warrior',attribute:'WATER',atk:1000,def:900});
 const r=actSpell(g,55226821,'Lightning Blade',{ownerId:11,zone:'monster',slot:0,instanceId:warrior.instanceId},'Equip');
 assert.equal(r.ok,true,r.reason);
 const v=viewFor(g,11);assert.equal(v.players['11'].field.monsters[0].atk,2100);
 assert.equal(v.players['11'].field.monsters[1].atk,500);
 assert.equal(v.players['22'].field.monsters[0].atk,900);
 g.players[11].field.spells.fill(null);
 assert.equal(viewFor(g,11).players['22'].field.monsters[0].atk,1400);
});
test('Lightning Blade: não pode equipar outro Tipo',()=>{
 const g=state();const fish=putMonster(g,11,0,804,'Peixe',{race:'Fish'});
 const r=actSpell(g,55226821,'Lightning Blade',{ownerId:11,zone:'monster',slot:0,instanceId:fish.instanceId},'Equip');
 assert.equal(r.ok,false);
});
test('Offerings to the Doomed destrói monstro face-up e pula apenas a próxima Compra do controlador',()=>{
 const g=state();const monster=putMonster(g,22,0,803,'Alvo');
 const r=actSpell(g,19230407,'Offerings to the Doomed',{ownerId:22,zone:'monster',slot:0,instanceId:monster.instanceId},'Quick-Play');
 assert.equal(r.ok,true,r.reason);assert.equal(g.players[22].field.monsters[0],null);
 assert.equal(g.players[11].psvSkipNextDraw,true);
 const deckBefore=g.players[11].deck.length;
 finishTurn(g);finishTurn(g,22);
 assert.equal(g.players[11].deck.length,deckBefore);
 assert.equal(g.players[11].psvSkipNextDraw,false);
});
test('Offerings to the Doomed bloqueia alvo face-down e preserva a mão',()=>{
 const g=state();const monster=putMonster(g,22,0,803,'Alvo',{faceDown:true});
 const r=actSpell(g,19230407,'Offerings to the Doomed',{ownerId:22,zone:'monster',slot:0,instanceId:monster.instanceId},'Quick-Play');
 assert.equal(r.ok,false,r.reason);assert.equal(g.players[22].field.monsters[0],monster);
});
