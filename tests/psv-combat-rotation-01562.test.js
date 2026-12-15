'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');
const { getCardBanlistInfo } = require('../src/game/banlist');
const c=(id,name,type='Normal Monster',other={})=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:4,atk:1000,def:500,race:'Warrior',...other});
function game() {
  const g=createGame({duelId:1562,user1:{id:11,username:'A'},user2:{id:22,username:'B'},
    deck1:Array.from({length:40},(_,i)=>c(100000+i,'A'+i)),
    deck2:Array.from({length:40},(_,i)=>c(200000+i,'B'+i))});
  for (const id of [11,22]) {const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.graveyard=[];}
  g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;
}
function monster(g,owner,slot,id,name,other={}){
 const card=c(id,name,id===78658564?'Effect Monster':'Normal Monster',{ownerId:owner,instanceId:`${owner}-${slot}-inst`,position:'attack',faceDown:false,...other});
 g.players[owner].field.monsters[slot]=card;return card;
}
function act(g,id,action){const r=applyAction(g,id,action);assert.equal(r.ok,true,r.reason);return r;}
function chain(g){for(let i=0;i<6 && g.chain;i++)act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'}); assert.equal(Boolean(g.chain),false);}

test('PSV 0.16.14: passcodes canônicos habilitam somente os dois efeitos validados',()=>{
  for(const [id,name,type,key] of [[97687912,'Fairy Meteor Crush','Spell Card','fairy_meteor_crush'],[78658564,'Goblin Attack Force','Effect Monster','goblin_attack_force']]){
    const item=c(id,name,type);
    assert.equal(getEffectDefinition(item)?.key,key);
    assert.equal(hasValidatedEffect(item),true);
    assert.equal(isApprovedGameCard(item),true);
  }
});
test('PSV relaciona as cartas ao booster sem duplicar ID entre impressões',()=>{
 const rows=[c(97687912,'Fairy Meteor Crush','Spell Card'),c(78658564,'Goblin Attack Force','Effect Monster')];
 const pool=buildPsvCandidates([...rows,...rows],[...rows,...rows]);
 assert.equal(pool.filter(v=>v.id===97687912).length,1);
 assert.equal(pool.filter(v=>v.id===78658564).length,1);
 assert.equal(pool.find(v=>v.id===97687912).rarity,'super rare');
 assert.equal(pool.find(v=>v.id===78658564).rarity,'ultra rare');
});
test('Fairy Meteor Crush equipa alvo face-up, consome zona S/T e mantém o equipamento ativo',()=>{
 const g=game();const a=monster(g,11,0,123,'Atacante',{atk:2000});
 g.players[11].hand=[c(97687912,'Fairy Meteor Crush','Spell Card',{ownerId:11,instanceId:'meteor'})];
 act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{zone:'monster',ownerId:11,slot:0,instanceId:a.instanceId}});
 const e=g.players[11].field.spells.find(Boolean);
 assert.ok(e);assert.equal(e.equippedToInstanceId,a.instanceId);
 assert.equal(e.activated,true);assert.equal(g.players[11].hand.length,0);
});
test('Fairy Meteor Crush aplica dano perfurante ao atacar monstro em Defesa',()=>{
 const g=game();const a=monster(g,11,0,123,'Atacante',{atk:2000});
 monster(g,22,0,456,'Defensor',{atk:200,def:1100,position:'defense'});
 g.players[11].field.spells[0]=c(97687912,'Fairy Meteor Crush','Spell Card',{ownerId:11,instanceId:'meteor',faceDown:false,activated:true,equippedToInstanceId:a.instanceId});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});chain(g);
 assert.equal(g.players[22].lifePoints,7100);
 assert.equal(g.players[22].field.monsters[0],null);
});
test('Fairy Meteor Crush sem Equipamento ativo não perfura; equipamento destruído não deixa bônus',()=>{
 const g=game();const a=monster(g,11,0,123,'Atacante',{atk:2000});
 monster(g,22,0,456,'Defensor',{def:1100,position:'defense'});
 g.players[11].field.spells[0]=c(97687912,'Fairy Meteor Crush','Spell Card',{ownerId:11,instanceId:'meteor',faceDown:false,activated:true,equippedToInstanceId:a.instanceId});
 g.players[11].field.spells[0]=null;
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});chain(g);
 assert.equal(g.players[22].lifePoints,8000);
});
test('Fairy Meteor Crush não perfura quando DEF é maior ou igual ao ATK',()=>{
 const g=game();const a=monster(g,11,0,123,'Atacante',{atk:2000});
 monster(g,22,0,456,'Defensor',{def:2200,position:'defense'});
 g.players[11].field.spells[0]=c(97687912,'Fairy Meteor Crush','Spell Card',{ownerId:11,instanceId:'meteor',faceDown:false,activated:true,equippedToInstanceId:a.instanceId});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});chain(g);
 assert.equal(g.players[22].lifePoints,8000);assert.equal(g.players[11].lifePoints,7800);
});
test('Goblin Attack Force permanece em Ataque durante o combate e vira para Defesa apenas na saída da Battle Phase',()=>{
 const g=game();const goblin=monster(g,11,0,78658564,'Goblin Attack Force',{atk:2300,def:0});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});chain(g);
 assert.equal(goblin.position,'attack');assert.equal(g.players[22].lifePoints,5700);
 act(g,11,{type:'ADVANCE_PHASE'});
 assert.equal(g.phase,'MAIN2');assert.equal(goblin.position,'defense');assert.equal(goblin.faceDown,false);
 assert.equal(goblin.cannotChangePositionUntilTurn,5);
});
test('Goblin Attack Force bloqueia mudança até o fim do próximo turno do controlador',()=>{
 const g=game();const goblin=monster(g,11,0,78658564,'Goblin Attack Force',{atk:2300,def:0});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});chain(g);
 act(g,11,{type:'SELECT_PHASE',phase:'MAIN2'});
 assert.equal(goblin.position,'defense');
 g.turn=5;g.activePlayerId=11;g.phase='MAIN1';goblin.hasAttacked=false;goblin.summonedThisTurn=false;goblin.positionChangedThisTurn=false;
 assert.equal(applyAction(g,11,{type:'SET_POSITION',slot:0,position:'attack'}).ok,false);
 g.turn=7;act(g,11,{type:'SET_POSITION',slot:0,position:'attack'});
 assert.equal(goblin.position,'attack');
});
test('Goblin Attack Force sai da Battle Phase diretamente para END, mantendo restrição',()=>{
 const g=game();const goblin=monster(g,11,0,78658564,'Goblin Attack Force',{atk:2300,def:0});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});chain(g);
 act(g,11,{type:'SELECT_PHASE',phase:'END'});
 assert.equal(goblin.position,'defense');
});
test('Skill Drain impede o efeito contínuo do Goblin no fim da batalha',()=>{
 const g=game();const goblin=monster(g,11,0,78658564,'Goblin Attack Force',{atk:2300});
 g.players[22].field.spells[0]=c(82732705,'Skill Drain','Trap Card',{instanceId:'drain',ownerId:22,activated:true,faceDown:false});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});chain(g);
 act(g,11,{type:'ADVANCE_PHASE'});
 assert.equal(goblin.position,'attack');assert.equal(goblin.cannotChangePositionUntilTurn,undefined);
});
test('Goblin Attack Force que deixou o campo não tem posição alterada por efeito tardio',()=>{
 const g=game();monster(g,11,0,78658564,'Goblin Attack Force',{atk:2300});
 g.phase='BATTLE';act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});chain(g);
 g.players[11].field.monsters[0]=null;
 act(g,11,{type:'ADVANCE_PHASE'});
 assert.equal(g.players[11].field.monsters[0],null);
});
test('Imperial Order permanece colecionável mas Proibida (0 cópias)',()=>{
 const order=c(61740673,'Imperial Order','Trap Card');
 assert.equal(isApprovedGameCard(order),true);
 assert.equal(getCardBanlistInfo(order.id,order.name).maxCopies,0);
 assert.equal(getEffectDefinition(order),null);
 assert.equal(buildPsvCandidates([order],[order]).length,1);
});
