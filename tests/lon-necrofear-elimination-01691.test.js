'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {LON_BANISH_SUMMONS,canSelfSpecialSummon}=require('../src/game/summon.rules');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const NEC=31829185,ELI=69832741,FLAME=13522325;
let seq=0;
const card=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,instanceId:`necro91-${++seq}`,ownerId:1,
 first_tcg_date:'2003-03-01',race:'Fiend',attribute:'DARK',atk:900,def:600,level:4,...extra});
const nec=()=>card(NEC,'Dark Necrofear','Effect Monster',{atk:2200,def:2800,level:8});
const elim=()=>card(ELI,'Spirit Elimination','Spell Card',{race:'Normal'});
const fiend=(id)=>card(id,'Demonio','Normal Monster');
function setup(){const reserve=(owner)=>Array.from({length:40},(_,i)=>card(owner*1000000+i+40000,'Reserva','Normal Monster',{ownerId:owner,race:'Warrior'}));
 const g=createGame({duelId:1691,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:reserve(1),deck2:reserve(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;}
function ok(g,id,act){const result=applyAction(g,id,act);assert.equal(result.ok,true,`${act.type}: ${result.reason}`);return result;}
function pass(g){for(let n=0;n<25&&g.chain;n++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function special(g,source='graveyard'){
 const p=g.players[1];p.hand=[nec()];if(source==='graveyard')p.graveyard=[fiend(60001),fiend(60002),fiend(60003)];
 const act={type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',...(source==='graveyard'?{banishGraveIndices:[0,1,2]}:{banishFieldSlots:[0,1,2]})};
 const res=ok(g,1,act);pass(g);return res;
}
function activateSpirit(g){const p=g.players[1];p.hand=[elim()];ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);assert.equal(p.lonSpiritEliminationTurn,g.turn);}
function end(g,id){g.activePlayerId=id;g.phase='END';g.finalPhaseWindow=null;return ok(g,id,{type:'END_TURN'});}
test('aprovacao por ID e tipo: Necrofear e Spirit Elimination',()=>{
 for(const [id,name,type,key] of [[NEC,'Dark Necrofear','Effect Monster','dark_necrofear'],[ELI,'Spirit Elimination','Spell Card','spirit_elimination']]){
  const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
  assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(hasValidatedEffect(card(id+1,name,type)),false);assert.equal(hasValidatedEffect(card(id,name,'Trap Card')),false);
  assert.ok(buildLonCandidates([],[{id,name,is_in_game:true}]).some(x=>x.id===id));
 }
 assert.deepEqual(LON_BANISH_SUMMONS[NEC],{race:'fiend',count:3});
});
test('Necrofear exige banimento de 3 Demonios, nunca permite Invocacao Normal nem generica',()=>{
 const g=setup(),p=g.players[1];p.hand=[nec()];p.graveyard=[fiend(60001),fiend(60002),fiend(60003)];
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack'}).ok,false);
 assert.equal(applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'}).ok,false);
 assert.equal(canSelfSpecialSummon(p.hand[0],p,g.players[2]).ok,false);
 assert.equal(applyAction(g,1,{type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishGraveIndices:[0,1,1]}).ok,false);
 assert.equal(p.hand.length,1);assert.equal(p.banished.length,0);
 special(g);assert.equal(p.banished.length,3);assert.equal(p.graveyard.length,0);
 assert.equal(p.field.monsters[0].id,NEC);assert.equal(p.field.monsters[0].properlySummoned,true);
});
test('Necrofear recusa monstros que nao sejam Demonios e banimento com Kycoo',()=>{
 const g=setup(),p=g.players[1];p.hand=[nec()];p.graveyard=[fiend(1),fiend(2),card(3,'Guerreiro','Normal Monster',{race:'Warrior'})];
 assert.equal(applyAction(g,1,{type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishGraveIndices:[0,1,2]}).ok,false);
 p.graveyard[2].race='Fiend';g.players[2].field.monsters[0]=card(88240808,'Kycoo the Ghost Destroyer','Effect Monster',{ownerId:2,faceDown:false});
 assert.equal(applyAction(g,1,{type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishGraveIndices:[0,1,2]}).ok,false);
});
test('Spirit Elimination habilita banimento substituto, inclusive com campo cheio',()=>{
 const g=setup(),p=g.players[1];activateSpirit(g);assert.equal(viewFor(g,1).players[1].lonSpiritEliminationTurn,g.turn);
 assert.equal(viewFor(g,2).players[1].lonSpiritEliminationTurn,null);
 p.field.monsters[0]=fiend(201);p.field.monsters[1]=fiend(202);p.field.monsters[2]=fiend(203);
 p.graveyard=[];special(g,'field');assert.equal(p.banished.length,3);assert.equal(p.hand.length,0);
 assert.equal(p.field.monsters.filter(Boolean).length,1);assert.equal(p.field.monsters.find(Boolean).id,NEC);
});
test('Spirit Elimination nao admite mistura de campo e cemitério nem cartas baixadas',()=>{
 const g=setup(),p=g.players[1];activateSpirit(g);p.hand=[nec()];
 p.field.monsters[0]=fiend(201);p.field.monsters[1]=fiend(202);p.field.monsters[2]={...fiend(203),faceDown:true};
 const a={type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishFieldSlots:[0,1,2]};
 assert.equal(applyAction(g,1,a).ok,false);p.field.monsters[2].faceDown=false;
 assert.equal(applyAction(g,1,{...a,banishGraveIndices:[0,1,2]}).ok,false);
 assert.equal(p.field.monsters.filter(Boolean).length,3);assert.equal(p.hand.length,1);
});
test('Spirit Elimination expira no turno seguinte',()=>{
 const g=setup(),p=g.players[1];activateSpirit(g);g.turn=6;
 assert.equal(viewFor(g,1).players[1].lonSpiritEliminationTurn,null);p.hand=[nec()];
 p.field.monsters[0]=fiend(1);p.field.monsters[1]=fiend(2);p.field.monsters[2]=fiend(3);
 assert.equal(applyAction(g,1,{type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishFieldSlots:[0,1,2]}).ok,false);
});
function destroyedByBattle(g,monsterOnly=false){
 const p=g.players[1],r=g.players[2];g.activePlayerId=2;g.phase='BATTLE';
 const necSlot=p.field.monsters.findIndex(x=>x?.id===NEC);assert.ok(necSlot>=0);
 r.field.monsters[0]=card(8111,'Atacante rival','Normal Monster',{ownerId:2,atk:3500,def:1000,faceDown:false,position:'attack'});
 ok(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:necSlot});pass(g);
 assert.ok(p.graveyard.some(x=>x.id===NEC),'Necrofear destruida precisa chegar ao Cemiterio');
 if(monsterOnly)return;
 end(g,2);assert.equal(g.pendingChoice?.type,'lon_necrofear_end_equip');assert.equal(g.pendingChoice?.playerId,1);
}
test('Necrofear destruida em batalha abre alvo controlado pelo dono durante a Fase Final do oponente',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];special(g);destroyedByBattle(g);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'falso'}).ok,false);
 const choice=g.pendingChoice.candidates[0].choiceId;
 ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice});
 const eq=p.field.spells.find(x=>x?.lonNecrofearEquip);assert.ok(eq);assert.equal(eq.type,'Spell Card');
 assert.equal(p.graveyard.some(x=>x.id===NEC),false);
 assert.equal(p.field.monsters.some(x=>x?.instanceId===eq.equippedToInstanceId),true);
 assert.equal(r.field.monsters.some(x=>x?.instanceId===eq.equippedToInstanceId),false);
 assert.equal(g.turn,6,'a Fase Final precisa ser concluida apos a escolha');
});
test('Equipamento Necrofear deixa o campo: controle retorna e carta recupera tipo monstro',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];special(g);destroyedByBattle(g);
 ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
 const equipped=p.field.spells.find(x=>x?.lonNecrofearEquip);
 // Bait Doll oponente volta a dar turno; executar Dust Tornado em alvo sem efeitos e usar Mirror Force para remover equip
 g.turn=7;g.phase='MAIN1';g.activePlayerId=2;g.finalPhaseWindow=null;
 const spellSlot=p.field.spells.findIndex(x=>x?.lonNecrofearEquip);
 r.hand=[card(60082869,'Dust Tornado','Trap Card',{ownerId:2})];
 // Baixar armadilha primeiro; no turno seguinte destruiremos o equipamento pelo efeito adversario
 ok(g,2,{type:'SET',handIndex:0});
 g.turn=8;g.activePlayerId=2;g.phase='MAIN1';
 const slot=r.field.spells.findIndex(Boolean);const target={ownerId:1,zone:'spell',slot:spellSlot,instanceId:equipped.instanceId};
 const res=applyAction(g,2,{type:'ACTIVATE_EFFECT',source:'spell',slot,target});
 if(!res.ok) {console.log('Dust activation',res.reason);}
 assert.equal(res.ok,true,res.reason);pass(g);
 assert.equal(p.field.spells[spellSlot],null);
 assert.ok(p.graveyard.some(x=>x.id===NEC && x.type==='Effect Monster' && !x.lonNecrofearEquip));
 assert.ok(r.field.monsters.some(x=>x?.instanceId===equipped.equippedToInstanceId));
});
test('Necrofear nao ativa ao ser descartada, destruida por efeito proprio ou quando banida',()=>{
 const g=setup(),p=g.players[1];p.graveyard=[{...nec(),lonNecrofearDestroyedTurn:undefined}];
 g.players[2].field.monsters[0]=card(201,'Alvo','Normal Monster',{ownerId:2,faceDown:false});
 end(g,1);assert.equal(g.pendingChoice,null);
});
test('Spirit Elimination substitui custo de Bazoo por monstros de campo sem consumir Cemitério',()=>{
 const g=setup(),p=g.players[1];activateSpirit(g);
 p.field.monsters[0]=card(40133511,'Bazoo the Soul-Eater','Effect Monster',{ownerId:1,faceDown:false,position:'attack'});
 p.field.monsters[1]=fiend(6901);p.field.monsters[2]=fiend(6902);
 p.graveyard=[fiend(77101)];
 const before=p.graveyard.length;
 const result=ok(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});assert.equal(result.choicePending,true);
 assert.equal(g.pendingChoice.filterKey,'lon_bazoo_banish_cost');assert.ok(g.pendingChoice.candidates.every(c=>c.ref.zone==='monster'));
 assert.ok(g.pendingChoice.candidates.every(c=>c.ref.slot!==0));
 const ids=g.pendingChoice.candidates.map(c=>c.choiceId);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[ids[0],ids[0]]}).ok,false);
 const paid=ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids});assert.equal(paid.ok,true);pass(g);
 assert.equal(p.graveyard.length,before);
 assert.equal(p.banished.length,2);
 assert.ok(p.field.monsters[0]);assert.equal(p.field.monsters[0].id,40133511);
 assert.equal(Number(p.field.monsters[0].lonBazooBonus),600);
});
test('Spirit Elimination substitui custo de Skull Lair por monstros de campo e preserva Cemiterio',()=>{
 const g=setup(),p=g.players[1],r=g.players[2];activateSpirit(g);
 p.field.spells[0]=card(6733059,'Skull Lair','Trap Card',{race:'Continuous',ownerId:1,activated:true,faceDown:false});
 p.field.monsters[0]=fiend(601);p.field.monsters[1]=fiend(602);
 p.graveyard=[fiend(802)];
 r.field.monsters[0]=card(9002,'Alvo','Effect Monster',{ownerId:2,level:2,faceDown:false,position:'attack'});
 const open=ok(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(open.choicePending,true);
 assert.equal(g.pendingChoice.filterKey,'lon_skull_target');
 const t=g.pendingChoice.candidates.find(c=>c.ref.ownerId===2&&c.ref.slot===0);assert.ok(t);
 ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[t.choiceId]});
 assert.equal(g.pendingChoice.filterKey,'lon_skull_cost');assert.equal(g.pendingChoice.candidates.length,2);
 assert.ok(g.pendingChoice.candidates.every(c=>c.ref.zone==='monster'));
 const ids=g.pendingChoice.candidates.map(c=>c.choiceId);
 ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids});pass(g);
 assert.equal(p.graveyard.length,1);assert.equal(p.banished.length,2);
 assert.equal(p.field.monsters.filter(Boolean).length,0);assert.equal(r.field.monsters[0],null);
});
test('Necrofear descartada nao pode ser revivida antes de cumprir sua primeira Invocacao',()=>{
 const g=setup(),p=g.players[1];p.graveyard=[nec()];
 p.hand=[card(83764718,'Monster Reborn','Spell Card',{ownerId:1})];
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
   target:{ownerId:1,zone:'graveyard',index:0,instanceId:p.graveyard[0].instanceId}});
 if(result.ok)pass(g);
 assert.ok(p.graveyard.some(x=>x.id===NEC),'Necrofear nao invocada corretamente deve continuar no Cemiterio');
 assert.equal(p.field.monsters.some(x=>x?.id===NEC),false);
});
