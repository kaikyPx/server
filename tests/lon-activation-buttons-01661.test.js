'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');

function card(id,name,type='Spell Card',extra={}) {return {id,name,type,instanceId:`card-${id}`,faceDown:false,...extra};}

function mkGame(){
  const deck=id=>Array.from({length:40},(_,i)=>card(id*1000+i,`Normal ${i}`,'Normal Monster', {ownerId:id}));
  const g=createGame({duelId:1661,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:deck(11),deck2:deck(22)});
  g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
  for (const id of g.playerOrder){g.players[id].hand=[];g.players[id].field.spells.fill(null);g.players[id].field.fieldSpell=null;}
  return g;
}
function action(g,act){const result=applyAction(g,11,act);assert.equal(result.ok,true,result.reason);return result;}

test('01661: botão de Spiritualism da mão abre janela real de alvo e devolve Armadilha Baixada',()=>{
  const g=mkGame();g.players[11].hand=[card(15866454,'Spiritualism','Spell Card',{ownerId:11,instanceId:'spirit'})];
  g.players[22].field.spells[0]=card(44095762,'Mirror Force','Trap Card',{ownerId:22,instanceId:'mirror-set',faceDown:true,setTurn:1});
  const start=action(g,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(start.choicePending,true);
  assert.equal(g.pendingChoice?.type,'effect_target');
  assert.equal(g.pendingChoice.candidates.length,1);
  action(g,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
  assert.equal(g.players[22].field.spells[0],null);
  assert.equal(g.players[22].hand.some(c=>Number(c.id)===44095762),true);
});

test('01661: botão da Mask of Dispel da mão abre janela real e vincula Magia face-up',()=>{
  const g=mkGame();g.players[11].hand=[card(20765952,'Mask of Dispel','Spell Card',{ownerId:11,instanceId:'mask',race:'Continuous'})];
  g.players[22].field.spells[0]=card(123,'Magia Contínua','Spell Card',{ownerId:22,instanceId:'opponent-spell',race:'Continuous',activated:true});
  const start=action(g,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(start.choicePending,true);
  assert.equal(g.pendingChoice?.type,'effect_target');
  assert.equal(g.pendingChoice.candidates.length,1);
  action(g,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
  assert.ok(g.players[11].field.spells.some(c=>c?.id===20765952 && c?.lonDispelTargetInstanceId==='opponent-spell'));
});
