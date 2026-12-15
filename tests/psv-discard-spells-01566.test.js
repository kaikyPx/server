'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame, applyAction, viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {getCardBanlistInfo}=require('../src/game/banlist');
const {buildPsvCandidates,PSV_ROWS}=require('../src/game/pharaohs-servant');
const c=(id,name,type='Normal Monster')=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:4,atk:1200,def:1100,race:'Warrior'});
const crusher=()=>c(21237481,'Type Zero Magic Crusher','Trap Card');
const drain=()=>c(59344077,'Magic Drain','Trap Card');
const spell=(id=83764718)=>c(id, id===83764718?'Monster Reborn':'Pot of Greed','Spell Card');
function game(){const g=createGame({duelId:1566,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>c(49000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>c(59000+i,'B'+i))});for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.field.spells.fill(null);p.field.monsters.fill(null);p.lifePoints=8000;}g.turn=3;g.activePlayerId=11;g.phase='MAIN1';return g;}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)} -> ${r.reason}`);return r;}
function pass(g){let tries=0;while(g.chain&&tries++<5) act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});}
test('PSV 066: cartas distintas, IDs canônicos, sem cópias duplicadas e Imperial Order Proibida',()=>{assert.equal(PSV_ROWS.length,105);for(const card of [crusher(),drain()]){assert.ok(isApprovedGameCard(card));assert.ok(hasValidatedEffect(card));assert.ok(getEffectDefinition(card));assert.equal(getCardBanlistInfo(card.id,card.name).maxCopies,3);}assert.equal(buildPsvCandidates([crusher(),drain(),crusher()],[crusher(),drain()]).length,2);assert.equal(getCardBanlistInfo(61740673,'Imperial Order').maxCopies,0)});
test('Crusher: pode ativar a Armadilha Contínua sem descartar e sem causar dano',()=>{const g=game();g.players[11].field.spells[0]={...crusher(),ownerId:11,instanceId:'crusher',faceDown:true,setTurn:1};act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});pass(g);assert.equal(g.players[22].lifePoints,8000);assert.equal(g.players[11].field.spells[0].activated,true);});
test('Crusher: efeito requer Magia e escolha custeada pelo servidor',()=>{const g=game();g.players[11].field.spells[0]={...crusher(),ownerId:11,instanceId:'crusher',faceDown:false,activated:true,setTurn:1};assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);g.players[11].hand=[c(700,'Monstro'),spell()];act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(g.pendingChoice?.type,'effect_cost_choice');assert.equal(g.pendingChoice.candidates.length,1);assert.equal(g.pendingChoice.candidates[0].card.name,'Monster Reborn');});
test('Crusher: descarta apenas a Magia escolhida e causa 500 LP após resolução',()=>{const g=game();g.players[11].field.spells[0]={...crusher(),ownerId:11,instanceId:'crusher',faceDown:false,activated:true,setTurn:1};g.players[11].hand=[c(700,'Monstro'),spell()];act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});const choice=g.pendingChoice.candidates[0];act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});pass(g);assert.equal(g.players[11].hand.length,1);assert.ok(g.players[11].graveyard.some(x=>x.name==='Monster Reborn'));assert.equal(g.players[22].lifePoints,7500);assert.ok(g.players[11].field.spells[0]);});
test('Crusher: rejeita carta não-Magia injetada como custo',()=>{const g=game();g.players[11].field.spells[0]={...crusher(),ownerId:11,instanceId:'crusher',faceDown:false,activated:true,setTurn:1};g.players[11].hand=[c(700,'Monstro'),spell()];const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,costCardRef:{ownerId:11,zone:'hand',index:0}});assert.equal(r.ok,false);assert.equal(g.players[11].hand.length,2);});
test('Magic Drain não ativa isoladamente nem contra monstro',()=>{const g=game();g.players[11].field.spells[0]={...drain(),ownerId:11,instanceId:'drain',faceDown:true,setTurn:1};assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);});
test('Magic Drain: sem Magia na mão do lançador, nega a Magia ativada',()=>{const g=game();g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};g.players[11].hand=[spell(55144522)];act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.ok(g.chain);act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);assert.equal(g.players[11].graveyard.some(x=>x.id===55144522),true);assert.equal(g.players[11].hand.length,0);assert.equal(g.pendingChoice,null);});
test('Magic Drain: com Magia extra, o jogador escolhe aceitar a negação',()=>{const g=game();g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};g.players[11].hand=[spell(55144522),spell(83764718)];act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);assert.equal(g.pendingChoice?.type,'psv_magic_drain');assert.equal(viewFor(g,22).pendingChoice?.waiting,true);const choice=g.pendingChoice.candidates.find(x=>x.option==='accept');act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});assert.equal(g.players[11].hand.length,1);assert.equal(g.players[11].graveyard.some(x=>x.id===55144522),true);});
test('Magic Drain: descartar Magia mantém ativação, sem expor mão do oponente',()=>{const g=game();g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};g.players[11].hand=[spell(55144522),spell(83764718)];act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);assert.equal(JSON.stringify(viewFor(g,22)).includes('Monster Reborn'),false);const choice=g.pendingChoice.candidates.find(x=>x.option==='discard');act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});assert.equal(g.players[11].graveyard.some(x=>x.id===83764718),true);});

test('Crusher: efeitos consecutivos exigem novas Magias descartadas e cobram apenas após resolução',()=>{
  const g=game();g.players[11].field.spells[0]={...crusher(),ownerId:11,instanceId:'crusher',faceDown:false,activated:true,setTurn:1};
  g.players[11].hand=[spell(83764718),spell(55144522)];
  for(const expected of [7500,7000]) {
    act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
    act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
    pass(g);assert.equal(g.players[22].lifePoints,expected);
  }
  assert.equal(g.players[11].hand.length,0);
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
});

test('Magic Drain: apenas o controlador da Magia alvo pode resolver a escolha',()=>{
  const g=game();g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};
  g.players[11].hand=[spell(55144522),spell(83764718)];
  act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
  assert.equal(g.pendingChoice.playerId,11);
  const choiceId=g.pendingChoice.candidates.find(x=>x.option==='discard').choiceId;
  assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId}).ok,false);
  assert.equal(g.pendingChoice.playerId,11);assert.equal(g.players[11].hand.length,1);
  act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId});
  assert.equal(g.players[11].graveyard.some(x=>x.id===83764718),true);
});

test('Magic Drain: recusar o descarte nega efeito de comprar, descartar preserva a compra',()=>{
  for(const choiceType of ['accept','discard']) {
    const g=game();g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};
    g.players[11].hand=[spell(55144522),spell(83764718)];
    act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
    act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
    const chosen=g.pendingChoice.candidates.find(x=>x.option===choiceType);
    act(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:chosen.choiceId});
    assert.equal(g.players[11].hand.length,choiceType==='accept'?1:2,choiceType);
  }
});

test('Jinzo impede ativação de Magic Drain e efeito de Type Zero Magic Crusher',()=>{
  const g=game();g.players[11].field.monsters[0]={...c(77585513,'Jinzo','Effect Monster'),ownerId:11,instanceId:'jinzo',faceDown:false,position:'attack'};
  g.players[22].field.spells[0]={...drain(),ownerId:22,instanceId:'drain',faceDown:true,setTurn:1};
  g.players[22].field.spells[1]={...crusher(),ownerId:22,instanceId:'crusher',faceDown:false,activated:true,setTurn:1};
  g.players[22].hand=[spell()];
  assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:1}).ok,false);
  g.players[11].hand=[spell(55144522)];
  act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(applyAction(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
