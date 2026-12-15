'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const card=(id,name,type='Normal Monster',data={})=>({id,name,type,race:'Warrior',level:4,atk:1000,def:900,first_tcg_date:'2002-10-20',...data});
function game(){const g=createGame({duelId:1572,user1:{id:1,username:'P1'},user2:{id:2,username:'P2'},deck1:Array.from({length:40},(_,i)=>card(70000+i,'M'+i)),deck2:Array.from({length:40},(_,i)=>card(90000+i,'O'+i))});g.phase='MAIN1';g.turn=4;g.activePlayerId=1;for(const id of [1,2]){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.graveyard=[];p.banished=[];}return g;}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)} => ${r.reason}`);return r;}
function clearChain(g){let n=16;while(n-->0&&(g.chain||g.pendingActivationReveal)){if(g.pendingActivationReveal)act(g,g.pendingActivationReveal.playerId,{type:'CONFIRM_ACTIVATION_REVEAL',revealId:g.pendingActivationReveal.id});else act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});}assert.equal(g.chain,null);}
function mon(g,id,slot,name='Fighter',extra={}){const c=card(10000+slot,name,'Effect Monster',{ownerId:id,instanceId:`m${id}-${slot}`,faceDown:false,position:'attack',...extra});g.players[id].field.monsters[slot]=c;return c;}
function setTribe(g){const trap=card(296499,'The Regulation of Tribe','Trap Card',{race:'Continuous',instanceId:'tribe',faceDown:true,ownerId:1,setTurn:3,activated:false});g.players[1].field.spells[0]=trap;act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(g.pendingChoice?.type,'psv_dna_type');const c=g.pendingChoice.candidates.find(c=>c.monsterType==='warrior');act(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:c.choiceId});clearChain(g);return trap;}
test('PSV registra ambas as cartas como efeitos aprovados e não duplica a mesma carta entre packs',()=>{for(const [id,name,type,key] of [[296499,'The Regulation of Tribe','Trap Card','the_regulation_of_tribe'],[51345461,'Sword Hunter','Effect Monster','sword_hunter']]){const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);assert.equal(buildPsvCandidates([c,c],[c]).filter(x=>x.id===id).length,1);}});
test('Regulation impede ataque por Tipo e é removida com Jinzo',()=>{const g=game();setTribe(g);const warrior=mon(g,1,0);const dragon=mon(g,1,1,'Dragon',{race:'Dragon'});g.phase='BATTLE';assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null}).ok,false);assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:1,targetSlot:null}).ok,true);g.phase='BATTLE';const jinzo=mon(g,2,0,'Jinzo',{id:77585513,race:'Machine'});assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);});
test('Regulation obriga a escolha de Tributo na Standby e mantém a Armadilha',()=>{const g=game();setTribe(g);mon(g,1,0,'Tributo');g.phase='END';g.activePlayerId=2;act(g,2,{type:'ADVANCE_PHASE'});assert.equal(g.pendingChoice?.type,'psv_regulation_upkeep');const choice=g.pendingChoice.candidates.find(x=>x.option==='tribute');act(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});assert.equal(g.players[1].field.monsters[0],null);assert.equal(g.players[1].field.spells[0]?.activated,true);});
test('Regulation destrói a si mesma se o controlador não tiver monstros para o Tributo',()=>{const g=game();setTribe(g);g.phase='END';g.activePlayerId=2;act(g,2,{type:'ADVANCE_PHASE'});assert.equal(g.players[1].field.spells[0],null);});
test('Regulation pode ser destruída na escolha de manutenção',()=>{const g=game();setTribe(g);mon(g,1,0);g.phase='END';g.activePlayerId=2;act(g,2,{type:'ADVANCE_PHASE'});const choice=g.pendingChoice.candidates.find(x=>x.option==='destroy');act(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});assert.equal(g.players[1].field.spells[0],null);assert.ok(g.players[1].field.monsters[0]);});
test('Sword Hunter equipa a vítima no fim da Batalha, recebe 200 ATK, e a vítima volta como monstro ao Cemitério',()=>{const g=game();const source=mon(g,1,0,'Sword Hunter',{id:51345461,atk:2450,level:7});const victim=mon(g,2,0,'Victim',{type:'Normal Monster',atk:600});g.phase='BATTLE';act(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.ok(g.players[2].graveyard.some(c=>c.instanceId===victim.instanceId));assert.equal(g.players[1].field.spells.filter(Boolean).length,0);act(g,1,{type:'ADVANCE_PHASE'});const eq=g.players[1].field.spells.find(c=>c?.psvSwordHunterEquip);assert.ok(eq);assert.equal(eq.ownerId,2);assert.equal(eq.equippedToInstanceId,source.instanceId);assert.equal(g.players[2].graveyard.some(c=>c.instanceId===victim.instanceId),false);assert.equal(viewFor(g,1).players?.[1]?.field?.monsters?.[0]?.name,'Sword Hunter');
 // Com 200 ATK de bônus, vence 2550 (2450 sozinho não venceria).
 g.turn=6;source.hasAttacked=false;g.phase='BATTLE';g.activePlayerId=1;
 mon(g,2,1,'Target 2550',{atk:2550,def:500});act(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:1});
 assert.equal(g.players[2].field.monsters[1],null);
 // Destruir Sword Hunter remove seu Equipamento e devolve a vítima ao Cemitério original.
 g.phase='BATTLE';g.activePlayerId=2;mon(g,2,0,'Opponent Huge',{atk:7000,def:7000});
 act(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 assert.equal(g.players[1].field.monsters[0],null);
 const returned=g.players[2].graveyard.find(c=>c.instanceId===victim.instanceId);
 assert.ok(returned);assert.equal(returned.type,'Normal Monster');assert.equal(returned.race,'Warrior');
 assert.equal(g.players[1].field.spells.filter(c=>c?.psvSwordHunterEquip).length,0);
});
test('Sword Hunter não equipa monstro banido e não ultrapassa cinco zonas S/T',()=>{const g=game();mon(g,1,0,'Sword Hunter',{id:51345461,atk:2450,level:7});g.players[1].field.spells.fill(card(123,'Set','Trap Card',{instanceId:'set',faceDown:true}));mon(g,2,0,'Victim',{atk:200});g.phase='BATTLE';act(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});act(g,1,{type:'ADVANCE_PHASE'});assert.equal(g.players[1].field.spells.filter(c=>c?.psvSwordHunterEquip).length,0);});
test('Skill Drain impede Sword Hunter de equipar monstros destruídos durante a Battle Phase',()=>{
 const g=game();mon(g,1,0,'Sword Hunter',{id:51345461,atk:2450,level:7});
 g.players[2].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{instanceId:'skilldrain',faceDown:false,activated:true,ownerId:2});
 mon(g,2,0,'Victim',{atk:500});g.phase='BATTLE';act(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 act(g,1,{type:'ADVANCE_PHASE'});
 assert.equal(g.players[1].field.spells.some(c=>c?.psvSwordHunterEquip),false);
 assert.ok(g.players[2].graveyard.some(c=>c.name==='Victim'));
});
test('Regulation usa o Tipo efetivo de DNA Surgery e não o Tipo original',()=>{
 const g=game();setTribe(g);
 const warrior=mon(g,1,0,'Warrior',{race:'Warrior'});
 const surgery=card(74701381,'DNA Surgery','Trap Card',{instanceId:'dna',faceDown:false,activated:true,ownerId:2,psvDeclaredType:'dragon'});
 g.players[2].field.spells[0]=surgery;
 g.phase='BATTLE';
 assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null}).ok,true);
 assert.ok(warrior);
});
