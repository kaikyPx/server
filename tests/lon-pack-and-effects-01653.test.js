'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const { createGame,applyAction,viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect,isApprovedGameCard } = require('../src/game/card-eligibility');
const { isAllowedSetName,isAllowedSetCard,ALLOWED_SET_SLUGS } = require('../src/game/available-card-pool');
const { SET_NAME, SET_SLUG, ROWS, CARD_NAMES,buildLonCandidates } = require('../src/game/labyrinth-of-nightmare');
const {getBoosterCover}=require('../src/game/booster-cover-art');
const fs=require('node:fs');const path=require('node:path');
const makeCard=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,atk:1000,def:1000,level:4,first_tcg_date:'2003-03-01',race:'Warrior',attribute:'EARTH',...extra});
function state(){
 const mk=(id,owner,prefix)=>Array.from({length:40},(_,i)=>makeCard(id+i,`Carta ${prefix} ${i}`,'Normal Monster',{ownerId:owner,instanceId:`${prefix}-${i}`}));
 const g=createGame({duelId:14953,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1:mk(11100,11,'a'),deck2:mk(22200,22,'b')});
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.normalSummoned=false;}
 return g;
}
function actSpell(g,id,name,type='Spell Card'){
 g.players[11].hand=[makeCard(id,name,type,{ownerId:11,instanceId:`source-${id}-${name}`})];
 return applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
}
function monster(g,owner,slot,id,name,extra={}){
 g.players[owner].field.monsters[slot]=makeCard(id,name,'Normal Monster',{ownerId:owner,instanceId:`monster-${owner}-${slot}`,hasAttacked:false,summonedThisTurn:false,position:'attack',...extra});
 return g.players[owner].field.monsters[slot];
}
function active(g,owner,slot,id,name){
 g.players[owner].field.spells[slot]=makeCard(id,name,'Spell Card',{ownerId:owner,instanceId:`field-${owner}-${slot}`,faceDown:false,activated:true});
}
function trap(g,owner,id,name){
 g.players[owner].field.spells[0]=makeCard(id,name,'Trap Card',{ownerId:owner,instanceId:`trap-${owner}-${id}`,faceDown:true,setTurn:1});
}
test('LON: manifesto oficial de 118 impressões e 105 cartas únicas, sem repetições de Short Print',()=>{
 assert.equal(SET_NAME,'Labyrinth of Nightmare');assert.equal(SET_SLUG,'labyrinth-of-nightmare');
 assert.equal(ROWS.length,105);assert.equal(new Set(CARD_NAMES).size,105);
 for(const n of ['Gemini Elf','Magic Cylinder','Torrential Tribute','Jar of Greed','Dark Necrofear','Destiny Board','Swordsman of Landstar']) assert.ok(CARD_NAMES.includes(n),n);
 assert.equal(ROWS.filter(x=>x.rarity==='secret rare').length,2);
 assert.equal(ROWS.filter(x=>x.rarity==='ultra rare').length,10);
 assert.equal(ROWS.filter(x=>x.rarity==='super rare').length,10);
 assert.ok(getBoosterCover(SET_SLUG).endsWith('.svg'));
 assert.match(fs.readFileSync(path.join(__dirname,'../frontend/public',getBoosterCover(SET_SLUG)),'utf8'),/<svg/);
});
test('LON: pack e catálogo aceitam cartas da coleção sem habilitar efeitos desconhecidos',()=>{
 assert.ok(isAllowedSetName(SET_NAME));assert.ok(ALLOWED_SET_SLUGS.includes(SET_SLUG));
 const normal=makeCard(69140098,'Gemini Elf');
 const unknown=makeCard(99900012,'Dark Necrofear','Effect Monster');
 assert.equal(isAllowedSetCard(normal),true);
 assert.equal(isApprovedGameCard(normal),true);
 assert.equal(isApprovedGameCard(unknown),false);
 const expected=ROWS.map((r,i)=>({id:510000+i,name:r.name,is_in_game:true}));
 const duplicates=[...expected.slice(0,10),{id:98668900,name:'Exodia'}];
 const active=buildLonCandidates(duplicates,expected);
 assert.equal(active.length,105);
 assert.equal(new Set(active.map(x=>x.id)).size,105);
 assert.equal(active.find(x=>x.name==='Gemini Elf').rarity,'secret rare');
 assert.equal(buildLonCandidates([{id:1,name:'Gemini Elf',sets:[{setName:'Other Pack'}]}],[]).length,0);
});
test('LON: efeitos existentes de Magic Cylinder e Torrential Tribute são identificados e aprovados',()=>{
 for(const [id,name] of [[62279055,'Magic Cylinder'],[53582587,'Torrential Tribute']]){
  const c=makeCard(id,name,'Trap Card');assert.ok(getEffectDefinition(c));assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
 }
});
test('LON: os cinco novos efeitos usam passcodes canônicos',()=>{
 for(const [id,name,type] of [[83968380,'Jar of Greed','Trap Card'],[94163677,'Infinite Cards','Spell Card'],[30606547,'The Dark Door','Spell Card'],[95220856,'Vengeful Bog Spirit','Spell Card'],[57882509,'Mask of Weakness','Trap Card']]){
   const c=makeCard(id,name,type);assert.ok(getEffectDefinition(c),name);assert.equal(hasValidatedEffect(c),true,name);assert.equal(isApprovedGameCard(c),true,name);
 }
});
test('LON: Jar of Greed compra exatamente uma carta',()=>{
 const g=state();trap(g,11,83968380,'Jar of Greed');const before=g.players[11].deck.length;
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);
 assert.equal(g.players[11].deck.length,before-1);assert.equal(g.players[11].hand.length,1);
});
test('LON: Infinite Cards impede descarte de mão no fim do turno enquanto estiver ativa',()=>{
 const g=state();active(g,11,0,94163677,'Infinite Cards');
 g.players[11].hand=Array.from({length:8},(_,i)=>makeCard(92000+i,`Carta ${i}`));
 const r=applyAction(g,11,{type:'SELECT_PHASE',phase:'END'});assert.equal(r.ok,true,r.reason);
 assert.equal(g.pendingChoice?.type==='hand_limit_discard',false);
 assert.equal(g.players[11].hand.length,8);
});
test('LON: The Dark Door impede ataque de segundo monstro, mas permite outro ataque do mesmo atacante se sua regra permitir',()=>{
 const g=state();active(g,11,0,30606547,'The Dark Door');
 monster(g,11,0,1001,'Guerreiro Um',{atk:300});monster(g,11,1,1002,'Guerreiro Dois',{atk:400});
 g.phase='BATTLE';
 const first=applyAction(g,11,{type:'ATTACK',attackerSlot:0});assert.equal(first.ok,true,first.reason);
 const second=applyAction(g,11,{type:'ATTACK',attackerSlot:1});assert.equal(second.ok,false);assert.match(second.reason,/The Dark Door/);
});
test('LON: Vengeful Bog Spirit impede ataque no turno da Invocação e libera após o turno',()=>{
 const g=state();active(g,22,0,95220856,'Vengeful Bog Spirit');
 const guy=monster(g,11,0,900,'Guerreiro',{summonedThisTurn:true});g.phase='BATTLE';
 const blocked=applyAction(g,11,{type:'ATTACK',attackerSlot:0});assert.equal(blocked.ok,false);assert.match(blocked.reason,/Vengeful Bog Spirit/);
 guy.summonedThisTurn=false;
 const allowed=applyAction(g,11,{type:'ATTACK',attackerSlot:0});assert.equal(allowed.ok,true,allowed.reason);
});
test('LON: Mask of Weakness reduz ATK do atacante em 700 na janela de ataque',()=>{
 const g=state();monster(g,22,0,800,'Guerreiro',{atk:1800});
 trap(g,11,57882509,'Mask of Weakness');g.activePlayerId=22;g.phase='BATTLE';
 const attack=applyAction(g,22,{type:'ATTACK',attackerSlot:0});assert.equal(attack.ok,true,attack.reason);
 assert.equal(attack.chainOpened,true,'deve oferecer janela ao jogador atacado');
 const response=applyAction(g,11,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(response.ok,true,response.reason);
 if(g.chain){const pass=applyAction(g,Number(g.chain.priorityPlayerId),{type:'CHAIN_PASS'});assert.equal(pass.ok,true,pass.reason);}
 assert.equal(viewFor(g,11).players['22'].field.monsters[0].atk,1100);
});
test('LON: Mage Power e United We Stand recalculam bônus dinamicamente',()=>{
 const cases=[{id:83746708,name:'Mage Power',starting:500,after:1000,afterRemoval:500},
 {id:56747793,name:'United We Stand',starting:800,after:1600,afterRemoval:800}];
 for(const card of cases){
  const g=state();const m=monster(g,11,0,9901,'Guerreiro',{atk:1200,def:900});
  const c=makeCard(card.id,card.name,'Spell Card',{ownerId:11,instanceId:`spell-${card.id}`});
  assert.equal(hasValidatedEffect(c),true);
  const p=g.players[11];p.hand=[c];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:m.instanceId}});
  assert.equal(r.ok,true,`${card.name}: ${r.reason}`);
  assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1200+card.starting,card.name+' inicial');
  if(card.name==='Mage Power')active(g,11,1,998,'Outra Magia');
  else monster(g,11,1,9902,'Guerreiro 2',{atk:100});
  assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1200+card.after,card.name+' dinâmico');
  if(card.name==='Mage Power')g.players[11].field.spells[1]=null;
  else g.players[11].field.monsters[1]=null;
  assert.equal(viewFor(g,11).players['11'].field.monsters[0].def,900+card.afterRemoval,card.name+' revertido');
 }
});
test('LON: Mage Power e United We Stand bloqueiam IDs falsificados',()=>{
 for(const name of ['Mage Power','United We Stand']){
  assert.equal(hasValidatedEffect(makeCard(99999921,name,'Spell Card')),false);
  assert.equal(isApprovedGameCard(makeCard(99999921,name,'Spell Card')),false);
 }
});
