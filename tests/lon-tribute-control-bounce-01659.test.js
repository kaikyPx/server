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
[21297224,'Hysteric Fairy','Effect Monster','hysteric_fairy'],
[91869203,'Amazoness Archer','Effect Monster','amazoness_archer'],
[33950246,'Royal Command','Trap Card','royal_command'],
[18605135,'Tornado Wall','Trap Card','tornado_wall'],
[15866454,'Spiritualism','Spell Card','spiritualism']];
function card(id,name,type='Normal Monster',extra={}){return {id,name,type,card_type:type,race:/Trap/i.test(type)?'Continuous':'Warrior',first_tcg_date:'2003-03-01',atk:1200,def:1000,level:4,attribute:'EARTH',...extra};}
function mkGame(){
 const deck=id=>Array.from({length:40},(_,i)=>card(id*100+i,`Carta ${id}-${i}`,'Normal Monster',{ownerId:id,instanceId:`deck-${id}-${i}`}));
 const g=createGame({duelId:1659,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:deck(11),deck2:deck(22)});
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
 for (const id of g.playerOrder) {const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;p.normalSummoned=false;}
 return g;
}
function monster(g,owner,slot,id,name,type='Normal Monster',extra={}) {
 const m=card(id,name,type,{ownerId:owner,instanceId:`m-${owner}-${slot}-${id}`,position:'attack',faceDown:false,summonedThisTurn:false,...extra});
 g.players[owner].field.monsters[slot]=m;return m;
}
function setTrap(g,owner,id,name,slot=0,extra={}) {
 const t=card(id,name,'Trap Card',{ownerId:owner,instanceId:`trap-${owner}-${id}-${slot}`,race:'Continuous',faceDown:true,setTurn:1,...extra});
 g.players[owner].field.spells[slot]=t;return t;
}
function use(g,owner,action) {const r=applyAction(g,owner,action);assert.equal(r.ok,true,r.reason);return r;}
function chooseTributes(g,actor,sourceSlot,slots) {
 const start=use(g,actor,{type:'ACTIVATE_EFFECT',source:'monster',slot:sourceSlot});
 assert.ok(start.choicePending,'deve abrir janela de escolha de custo');
 const p=g.pendingChoice;assert.equal(p.filterKey,'lon_tribute_two_cost');
 const chosen=p.candidates.filter(x=>slots.includes(Number(x.ref.slot)));
 assert.equal(chosen.length,2);
 const result=use(g,actor,{type:'RESOLVE_PENDING_CHOICE',choiceIds:chosen.map(x=>x.choiceId)});
 return result;
}
test('LON 01659: ids oficiais, tipos, catálogo, blocos sem efeito não liberados',()=>{
 for(const [id,name,type,key] of CARDS){
  const c=card(id,name,type);
  assert.equal(getEffectDefinition(c)?.key,key,name);
  assert.equal(isApprovedGameCard(c),true,name);
  assert.equal(hasValidatedEffect(c),true,name);
  assert.equal(hasValidatedEffect(card(id+1,name,type)),false,name);
  assert.equal(VERIFIED_EFFECT_IDS[name],id,name);
 }
 const enabled=CARDS.map(([id,name,type])=>card(id,`Nome traduzido ${name}`,type,{is_in_game:true}));
 const ids=buildLonCandidates([],enabled).map(x=>x.id);
 for(const [id] of CARDS)assert.ok(ids.includes(id),String(id));
});
test('Hysteric Fairy custa exatamente dois monstros; pode oferecer a si mesma; aumenta 1000 PV',()=>{
 const g=mkGame();monster(g,11,0,21297224,'Hysteric Fairy','Effect Monster');monster(g,11,1,112,'Guerreiro');
 g.players[11].lifePoints=6500;
 chooseTributes(g,11,0,[0,1]);
 assert.equal(g.players[11].lifePoints,7500);
 assert.equal(g.players[11].field.monsters[0],null);
 assert.equal(g.players[11].field.monsters[1],null);
 assert.equal(g.players[11].graveyard.filter(c=>[21297224,112].includes(c.id)).length,2);
});
test('Hysteric Fairy com menos de 2 monstros não pode ativar nem ganhar PV',()=>{
 const g=mkGame();monster(g,11,0,21297224,'Hysteric Fairy','Effect Monster');
 const old=g.players[11].lifePoints;
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});
 assert.equal(r.ok,false);assert.equal(g.players[11].lifePoints,old);
});
test('Amazoness Archer pode tributar duas cópias aliadas e causar exatamente 1200 de dano',()=>{
 const g=mkGame();monster(g,11,0,91869203,'Amazoness Archer','Effect Monster');monster(g,11,1,101,'Aliado 1');monster(g,11,2,102,'Aliado 2');
 chooseTributes(g,11,0,[1,2]);
 assert.equal(g.players[22].lifePoints,6800);
 assert.equal(g.players[11].field.monsters[0]?.id,91869203);
 assert.equal(g.players[11].field.monsters[1],null);assert.equal(g.players[11].field.monsters[2],null);
 // Sem once-per-turn: efeito ainda pode usar outras fichas quando há monstros disponíveis.
 monster(g,11,3,103,'Aliado 3');monster(g,11,4,104,'Aliado 4');
 chooseTributes(g,11,0,[3,4]);assert.equal(g.players[22].lifePoints,5600);
});
test('Tributo falsificado, repetido ou de outra zona não é aceito',()=>{
 const g=mkGame();monster(g,11,0,91869203,'Amazoness Archer','Effect Monster');monster(g,11,1,101,'Aliado');
 let r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,lonTributeSlots:[1,1]});assert.equal(r.ok,false);
 r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,lonTributeSlots:[0,4]});assert.equal(r.ok,false);
 assert.equal(g.players[22].lifePoints,8000);assert.ok(g.players[11].field.monsters[0]);
});
test('Royal Command ativa de armadilha baixada e impede Flip existente sem destruir o monstro',()=>{
 const g=mkGame();setTrap(g,11,33950246,'Royal Command');
 use(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.equal(g.players[11].field.spells[0].activated,true);
 const jar=monster(g,22,0,31560081,'Magician of Faith','Flip Effect Monster',{race:'Spellcaster',faceDown:true,position:'defense'});
 g.players[22].graveyard.push(card(46986414,'Pot of Greed','Spell Card',{ownerId:22,instanceId:'spell-to-recover'}));
 monster(g,11,0,123,'Atacante','Normal Monster',{atk:1800});
 g.phase='BATTLE';use(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 assert.equal(jar.faceDown,false);
 assert.equal(g.players[22].hand.some(c=>c.name==='Pot of Greed'),false);
 assert.equal(g.players[22].graveyard.some(c=>c.name==='Pot of Greed'),true);
});
test('Royal Command perde efeito com Jinzo ativo',()=>{
 const g=mkGame();setTrap(g,11,33950246,'Royal Command');use(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 monster(g,11,0,77585513,'Jinzo','Effect Monster',{race:'Machine'});
 monster(g,11,1,123,'Atacante','Normal Monster',{atk:1800});
 const jar=monster(g,22,0,31560081,'Magician of Faith','Flip Effect Monster',{race:'Spellcaster',faceDown:true,position:'defense',def:2200});
 g.players[22].graveyard.push(card(46986414,'Pot of Greed','Spell Card',{ownerId:22,instanceId:'spell-to-recover'}));
 g.phase='BATTLE';use(g,11,{type:'ATTACK',attackerSlot:1,targetSlot:0});
 assert.equal(jar.faceDown,false);
 // Magician of Faith escolhe explicitamente a Magia para retornar.
 if (g.pendingChoice) {
   const choice=g.pendingChoice.candidates.find(x=>x.card?.name==='Pot of Greed');
   assert.ok(choice,`seleção do Virar não disponível: ${g.pendingChoice?.type}`);
   use(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});
 }
 assert.equal(g.players[22].hand.some(c=>c.name==='Pot of Greed'),true);
});
test('Tornado Wall não ativa sem Umi e não consome carta',()=>{
 const g=mkGame();setTrap(g,11,18605135,'Tornado Wall');
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.equal(r.ok,false);assert.equal(g.players[11].field.spells[0].faceDown,true);
});
test('Tornado Wall impede somente dano direto quando Umi ativo; Jinzo suspende o efeito',()=>{
 const g=mkGame();g.players[22].field.fieldSpell=card(22702055,'Umi','Spell Card',{ownerId:22,isFieldSpell:true,activated:true});
 setTrap(g,22,18605135,'Tornado Wall');g.activePlayerId=22;use(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 monster(g,11,0,123,'Atacante','Normal Monster',{atk:1700});
 g.activePlayerId=11;g.phase='BATTLE';use(g,11,{type:'ATTACK',attackerSlot:0});
 assert.equal(g.players[22].lifePoints,8000);
 g.phase='MAIN1';g.activePlayerId=11;monster(g,11,1,77585513,'Jinzo','Effect Monster',{race:'Machine'});
 g.phase='BATTLE';monster(g,11,2,124,'Atacante 2','Normal Monster',{atk:1200});
 use(g,11,{type:'ATTACK',attackerSlot:2});
 assert.equal(g.players[22].lifePoints,6800);
});
test('Tornado Wall não evita destruição em batalha e destrói a si mesma quando Umi sai',()=>{
 const g=mkGame();g.players[22].field.fieldSpell=card(22702055,'Umi','Spell Card',{ownerId:22,isFieldSpell:true,activated:true});
 setTrap(g,22,18605135,'Tornado Wall');g.activePlayerId=22;use(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 monster(g,11,0,123,'Atacante','Normal Monster',{atk:1900});
 monster(g,22,0,124,'Defensor','Normal Monster',{atk:600,def:200,position:'attack'});
 g.activePlayerId=11;g.phase='BATTLE';use(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 assert.equal(g.players[22].lifePoints,8000);
 assert.equal(g.players[22].field.monsters[0],null);
 g.phase='MAIN1';g.players[11].hand=[card(42703248,'Giant Trunade','Spell Card',{ownerId:11,instanceId:'trunade'})];
 use(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(g.players[22].field.spells.some(c=>c?.id===18605135),false);
});
test('Tornado Wall vai para o Cemitério quando Umi é destruída por MST',()=>{
 const g=mkGame();g.players[22].field.fieldSpell=card(22702055,'Umi','Spell Card',{ownerId:22,isFieldSpell:true,activated:true,instanceId:'umi-target'});
 setTrap(g,22,18605135,'Tornado Wall');g.activePlayerId=22;
 use(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 g.activePlayerId=11;g.phase='MAIN1';
 g.players[11].hand=[card(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:11,instanceId:'mst-umi'})];
 use(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'fieldSpell',instanceId:'umi-target'}});
 assert.equal(g.players[22].field.fieldSpell,null);
 assert.equal(g.players[22].field.spells[0],null);
 assert.ok(g.players[22].graveyard.some(c=>c.id===18605135));
});
test('Spiritualism devolve armadilha rival à mão do dono sem destruir',()=>{
 const g=mkGame();const trap=setTrap(g,22,44095762,'Mirror Force',0);g.players[11].hand=[card(15866454,'Spiritualism','Spell Card',{ownerId:11,instanceId:'spiritualism'})];
 use(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'spell',slot:0,instanceId:trap.instanceId}});
 assert.equal(g.players[22].field.spells[0],null);
 assert.equal(g.players[22].hand.some(c=>c.id===44095762),true);
 assert.equal(g.players[22].graveyard.some(c=>c.id===44095762),false);
});
test('Spiritualism devolve também Magia de Campo do adversário',()=>{
 const g=mkGame();const umi=card(22702055,'Umi','Spell Card',{ownerId:22,isFieldSpell:true,activated:true,instanceId:'field-umi'});
 g.players[22].field.fieldSpell=umi;
 g.players[11].hand=[card(15866454,'Spiritualism','Spell Card',{ownerId:11,instanceId:'spiritualism'})];
 use(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'fieldSpell',instanceId:'field-umi'}});
 assert.equal(g.players[22].field.fieldSpell,null);
 assert.ok(g.players[22].hand.some(c=>c.id===22702055));
});
test('Spiritualism não pode ser negada por Magic Jammer, mesmo com resposta preparada',()=>{
 const g=mkGame();const trap=setTrap(g,22,77414722,'Magic Jammer');g.players[22].hand=[card(123,'Descartar','Normal Monster',{ownerId:22})];
 const old=setTrap(g,22,44095762,'Mirror Force',1);
 g.players[11].hand=[card(15866454,'Spiritualism','Spell Card',{ownerId:11,instanceId:'spiritualism'})];
 const r=use(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'spell',slot:1,instanceId:old.instanceId}});
 assert.equal(g.players[22].hand.some(c=>c.id===44095762),true);
 assert.equal(g.players[22].field.spells[0]?.id,77414722);
});
