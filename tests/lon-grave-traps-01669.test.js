'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const card=(id,name,type='Effect Monster',opts={})=>({id,name,type,card_type:type,first_tcg_date:'2003-03-01',atk:1200,def:900,level:3,attribute:'EARTH',race:'Fairy',...opts});
function setup(){
  const deck=id=>Array.from({length:40},(_,i)=>card(id*10000+i,`Normal ${id}-${i}`,'Normal Monster',{ownerId:id,instanceId:`deck-${id}-${i}`}));
  const game=createGame({duelId:1669,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:deck(11),deck2:deck(22)});
  game.turn=6;game.phase='MAIN1';game.activePlayerId=11;
  for(const id of game.playerOrder){const p=game.players[id];p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
  return game;
}
function putMonster(g,owner,slot,id,name,extra={}){const c=card(id,name,'Effect Monster',{ownerId:owner,instanceId:`field-${owner}-${slot}`,faceDown:false,position:'attack',summonedThisTurn:false,...extra});g.players[owner].field.monsters[slot]=c;return c;}
function putTrap(g,owner=11,slot=0){const c=card(6733059,'Skull Lair','Trap Card',{ownerId:owner,instanceId:`skull-${owner}-${slot}`,setTurn:5,faceDown:true,activated:false});g.players[owner].field.spells[slot]=c;return c;}
function grave(g,owner,n=4){return Array.from({length:n},(_,i)=>{const c=card(70000+i,`Grave ${i}`,'Normal Monster',{ownerId:owner,instanceId:`grave-${owner}-${i}`});g.players[owner].graveyard.push(c);return c;});}
function ok(g,who,action){const r=applyAction(g,who,action);assert.equal(r.ok,true,`${action.type}: ${r.reason}`);return r;}
function settle(g){for(let i=0;i<12&&g.chain;i++) ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function openSkull(g){putTrap(g);ok(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});settle(g);assert.equal(g.players[11].field.spells[0]?.activated,true);}
function selectSkull(g,targetOwner=22,targetSlot=0){const r=ok(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.choicePending,true);assert.equal(g.pendingChoice?.filterKey,'lon_skull_target');const choice=g.pendingChoice.candidates.find(c=>Number(c.ownerId)===targetOwner&&Number(c.ref?.slot)===targetSlot);assert.ok(choice,'target must appear in selectable pool');const a=ok(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[choice.choiceId]});assert.equal(a.choicePending,true);assert.equal(g.pendingChoice?.filterKey,'lon_skull_cost');return g.pendingChoice;}
function paySkull(g,n=2){const picks=g.pendingChoice.candidates.slice(0,n).map(c=>c.choiceId);return ok(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:picks});}

test('01669: IDs oficiais, cobertura, whitelist e apenas cartões testados no LON',()=>{
  for(const [id,name,key,type] of [[6733059,'Skull Lair','skull_lair','Trap Card'],[22419772,'Fairy Guardian','fairy_guardian','Effect Monster']]){
    const obj=card(id,name,type);assert.equal(getEffectDefinition(obj)?.key,key);assert.equal(hasValidatedEffect(obj),true);assert.equal(isApprovedGameCard(obj),true);
    assert.equal(hasValidatedEffect({...obj,id:id+7}),false);assert.equal(VERIFIED_EFFECT_IDS[name],id);
  }
  assert.deepEqual(buildLonCandidates([], [card(6733059,'Armadilha Traduzida','Trap Card',{is_in_game:true}),card(22419772,'Fada Traduzida','Effect Monster',{is_in_game:true})]).map(c=>Number(c.id)).sort((a,b)=>a-b),[6733059,22419772]);
});
test('Skull Lair: Armadilha se ativa, permanece e paga custo exato ANTES da corrente para destruir o alvo',()=>{
  const g=setup();grave(g,11,4);putMonster(g,22,0,8080,'Level 2',{level:2});openSkull(g);
  selectSkull(g);const result=paySkull(g,2);assert.equal(result.banishedCount,2);assert.equal(g.players[11].banished.length,2);assert.equal(g.players[11].graveyard.length,2);
  settle(g);assert.equal(g.players[22].field.monsters[0],null);assert.equal(g.players[11].field.spells[0].activated,true);
});
test('Skull Lair: repetir efeito no mesmo turno, sem limite artificial de uma vez',()=>{
  const g=setup();grave(g,11,4);putMonster(g,22,0,801,'Level 2',{level:2});putMonster(g,22,1,802,'Level 2 B',{level:2});openSkull(g);
  selectSkull(g);paySkull(g,2);settle(g);selectSkull(g,22,1);paySkull(g,2);settle(g);
  assert.equal(g.players[22].field.monsters[1],null);assert.equal(g.players[11].banished.length,4);
});
test('Skull Lair: rejeita custo incorreto, itens repetidos e ação do adversário',()=>{
  const g=setup();grave(g,11,3);putMonster(g,22,0,809,'Monster level 2',{level:2});openSkull(g);selectSkull(g);
  const first=g.pendingChoice.candidates[0].choiceId;
  assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[first]}).ok,false);
  assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[first,first]}).ok,false);
  assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceIds:g.pendingChoice.candidates.slice(0,2).map(c=>c.choiceId)}).ok,false);
  assert.equal(g.players[11].banished.length,0);
  paySkull(g);settle(g);assert.equal(g.players[22].field.monsters[0],null);
});
test('Skull Lair: não oferece monstro face-down, sem nível ou com nível superior ao custo',()=>{
  const g=setup();grave(g,11,2);putMonster(g,22,0,801,'Hidden',{level:1,faceDown:true});putMonster(g,22,1,802,'Level 8',{level:8});openSkull(g);
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
  assert.equal(g.players[11].banished.length,0);
});
test('Skull Lair: Kycoo rival impede custo e sua remoção libera novamente',()=>{
  const g=setup();grave(g,11,3);putMonster(g,22,0,88240808,'Kycoo the Ghost Destroyer',{level:4});putMonster(g,22,1,801,'Level 1',{level:1});openSkull(g);
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
  g.players[22].field.monsters[0].faceDown=true;selectSkull(g,22,1);paySkull(g,1);settle(g);
  assert.equal(g.players[22].field.monsters[1],null);
});
test('Skull Lair: Jinzo não permite usar efeito e cartas próprias não são banidas',()=>{
  const g=setup();grave(g,11,3);putMonster(g,22,1,801,'Level 1',{level:1});openSkull(g);putMonster(g,22,0,77585513,'Jinzo',{level:6});
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
  assert.equal(g.players[11].banished.length,0);
});
test('Skull Lair: cancela escolha se alvo muda de zona antes de pagar, sem mover o custo',()=>{
  const g=setup();grave(g,11,3);putMonster(g,22,0,801,'Level 2',{level:2});openSkull(g);selectSkull(g);
  g.players[22].field.monsters[0]=null;const picks=g.pendingChoice.candidates.slice(0,2).map(c=>c.choiceId);
  assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:picks}).ok,false);
  assert.equal(g.players[11].graveyard.length,3);assert.equal(g.players[11].banished.length,0);
});
test('Fairy Guardian: rejeita Magia enviada por si próprio, sem origem comprovada ou em turno anterior',()=>{
  const g=setup();const guardian=putMonster(g,11,0,22419772,'Fairy Guardian');
  g.players[11].graveyard.push(card(765,'Old Spell','Spell Card',{instanceId:'old-spell',ownerId:11,lonOpponentSpellSentTurn:5}));
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
  assert.equal(g.players[11].field.monsters[0],guardian);
});
test('Fairy Guardian: alvo enviado por carta adversária é recuperado ao FUNDO do Deck, custo tributa',()=>{
  const g=setup();putMonster(g,11,0,22419772,'Fairy Guardian');
  const spell=card(187,'My Spell','Spell Card',{ownerId:11,instanceId:'my-spell',faceDown:false,activated:true});
  g.players[11].field.spells[0]=spell;
  // Heavy Storm é controlada pelo oponente e envia ao Cemitério uma Magia do jogador 11.
  g.activePlayerId=22;g.players[22].hand=[card(19613556,'Heavy Storm','Spell Card',{ownerId:22,instanceId:'heavy-storm'})];
  ok(g,22,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});settle(g);
  const moved=g.players[11].graveyard.find(c=>c.instanceId==='my-spell');
  assert.ok(moved,'effect from opponent must really send spell to graveyard');
  assert.equal(moved.lonOpponentSpellSentTurn,6);
  // A ação adversária pode ocorrer em corrente dentro da Fase Principal do controlador.
  g.activePlayerId=11;
  const r=ok(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});assert.equal(r.choicePending,true);
  const target=g.pendingChoice.candidates.find(c=>c.card.instanceId==='my-spell');assert.ok(target);
  ok(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:target.choiceId});settle(g);
  assert.equal(g.players[11].field.monsters[0],null);
  assert.equal(g.players[11].deck[0].instanceId,'my-spell');
  assert.equal(g.players[11].graveyard.some(c=>c.instanceId==='my-spell'),false);
});
test('Fairy Guardian: alvo falso, tempo errado e carta sem marcador são rejeitados sem tributar',()=>{
  const g=setup();putMonster(g,11,0,22419772,'Fairy Guardian');
  const spell=card(500,'Eligible Spell','Spell Card',{ownerId:11,instanceId:'eligible',lonOpponentSpellSentTurn:6});
  const other=card(501,'Not Eligible','Spell Card',{ownerId:11,instanceId:'not-eligible'});
  g.players[11].graveyard.push(spell,other);
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,target:{ownerId:11,zone:'graveyard',instanceId:'not-eligible'}});
  assert.equal(r.ok,false);assert.ok(g.players[11].field.monsters[0]);
  g.turn=7;
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,target:{ownerId:11,zone:'graveyard',instanceId:'eligible'}}).ok,false);
});
