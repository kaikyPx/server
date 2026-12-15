'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createGame,applyAction,viewFor} = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');
const {getEffectDefinition} = require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect} = require('../src/game/card-eligibility');
const {getCardBanlistInfo,validateDeckCardLimits}=require('../src/game/banlist');
const {buildPsvCandidates,CARD_NAMES}=require('../src/game/pharaohs-servant');
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,level:4,atk:900,def:700,race:'Warrior',first_tcg_date:'2002-10-20',...extra});
function game(){const g=createGame({duelId:1561,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>c(100100+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>c(200100+i,'B'+i))});for(const id of [11,22]){const p=g.players[id];p.hand=[];p.field.spells.fill(null);p.field.monsters.fill(null);p.graveyard=[];}g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;}
const select=(g,id,index=0)=>{const q=g.pendingChoice;assert.ok(q);return applyAction(g,id,{type:'RESOLVE_PENDING_CHOICE',choiceId:q.candidates[index].choiceId});};
function resolveChain(g){for(let i=0;i<5&&g.chain;i++){const r=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(r.ok,true,r.reason);}}
test('Imperial Order entra no pool PSV pelo ID único, mas é proibida em decks',()=>{
  const order=c(61740673,'Imperial Order','Trap Card');
  assert.equal(CARD_NAMES.length,105);
  assert.equal(isApprovedGameCard(order),true);
  assert.equal(hasValidatedEffect(order),false);
  assert.equal(getEffectDefinition(order),null);
  assert.equal(getCardBanlistInfo(order.id,order.name).maxCopies,0);
  assert.equal(validateDeckCardLimits(new Map([[order.id,1]]),new Map([[order.id,order.name]])).ok,false);
  const candidates=buildPsvCandidates([order,order],[order,order]);
  assert.equal(candidates.length,1);assert.equal(candidates[0].id,61740673);
  assert.equal(candidates[0].rarity,'secret rare');assert.ok(candidates[0].weight>0);
  assert.equal(buildPsvCandidates([{...order,id:456}],[{...order,id:456}]).length,0);
  assert.equal(isApprovedGameCard({...order,id:456}),false);
});
test('Insect Imitation tem handler aprovado e escolhe Inseto do Deck pagando Tributo',()=>{
  const spell=c(96965364,'Insect Imitation','Spell Card',{ownerId:11,instanceId:'insect-spell'});
  assert.equal(getEffectDefinition(spell)?.key,'insect_imitation');assert.equal(hasValidatedEffect(spell),true);assert.equal(isApprovedGameCard(spell),true);
  const g=game(), p=g.players[11];
  p.field.monsters[0]=c(888,'Tributo','Normal Monster',{level:3,instanceId:'tribute',ownerId:11});
  p.deck.unshift(c(201,'Inseto N4','Normal Monster',{race:'Insect',level:4,instanceId:'insect4',ownerId:11}));
  p.deck.unshift(c(202,'Inseto N5','Normal Monster',{race:'Insect',level:5,instanceId:'insect5',ownerId:11}));
  p.hand=[spell];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:'tribute'}});
  assert.equal(r.ok,true,r.reason);assert.equal(p.field.monsters[0],null);assert.equal(p.graveyard.filter(x=>x.name==='Tributo').length,1);
  resolveChain(g);
  assert.equal(g.pendingChoice?.type,'psv_insect_imitation');assert.equal(g.pendingChoice.candidates.length,1);
  assert.equal(select(g,11).ok,true);resolveSpecialSummonPositions(g,applyAction);const summoned=p.field.monsters.find(x=>x?.name==='Inseto N4');assert.ok(summoned);assert.equal(summoned.faceDown,false);
  assert.equal(p.deck.some(x=>x.name==='Inseto N5'),true);
});
test('Insect Imitation rejeita custo sem Inseto do nível exigido e não move cartas',()=>{
  const g=game(),p=g.players[11];p.field.monsters[0]=c(9,'Tributo','Normal Monster',{level:3,ownerId:11,instanceId:'t'});p.deck.unshift(c(21,'Inseto','Normal Monster',{race:'Insect',level:5,ownerId:11}));p.hand=[c(96965364,'Insect Imitation','Spell Card',{ownerId:11})];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:'t'}});
  assert.equal(r.ok,false);assert.ok(p.field.monsters[0]);assert.equal(p.hand.length,1);
});
test('The Shallow Grave seleciona um monstro por jogador, invoca ambos virados para baixo',()=>{
  const g=game();g.players[11].graveyard=[c(11,'Alfa','Normal Monster',{ownerId:11,instanceId:'alpha'})];g.players[22].graveyard=[c(22,'Beta','Normal Monster',{ownerId:22,instanceId:'beta'})];
  const spell=c(43434803,'The Shallow Grave','Spell Card',{ownerId:11,instanceId:'shallow'});
  assert.equal(getEffectDefinition(spell)?.key,'the_shallow_grave');assert.equal(hasValidatedEffect(spell),true);assert.equal(isApprovedGameCard(spell),true);
  g.players[11].hand=[spell];const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(r.ok,true,r.reason);
  resolveChain(g);
  assert.equal(g.pendingChoice?.playerId,11);
  assert.equal(select(g,11).ok,true);assert.equal(g.pendingChoice?.playerId,22);
  assert.equal(select(g,22).ok,true);
  assert.equal(g.players[11].field.monsters[0]?.name,'Alfa');assert.equal(g.players[22].field.monsters[0]?.name,'Beta');
  assert.equal(g.players[11].field.monsters[0].position,'defense');assert.equal(g.players[11].field.monsters[0].faceDown,true);
  assert.equal(g.players[22].field.monsters[0].faceDown,true);
  assert.equal(g.players[11].graveyard.length,1); // a magia normal foi enviada ao Cemitério
  assert.equal(g.players[22].graveyard.length,0);
  const v=viewFor(g,11);assert.equal(v.players['22'].field.monsters[0].faceDown,true);
});
test('The Shallow Grave não ativa se rival não tem alvo ou campo está cheio',()=>{
  const g=game();g.players[11].graveyard=[c(11,'Alfa','Normal Monster',{ownerId:11})];g.players[11].hand=[c(43434803,'The Shallow Grave','Spell Card',{ownerId:11})];
  assert.equal(applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
  assert.equal(g.players[11].hand.length,1);
});
test('The Shallow Grave respeita Light of Intervention para as duas invocações',()=>{
  const g=game();g.players[11].graveyard=[c(11,'Alfa','Normal Monster',{ownerId:11})];g.players[22].graveyard=[c(22,'Beta','Normal Monster',{ownerId:22})];
  g.players[22].field.spells[0]=c(62867251,'Light of Intervention','Trap Card',{ownerId:22,instanceId:'light',faceDown:false,activated:true});
  g.players[11].hand=[c(43434803,'The Shallow Grave','Spell Card',{ownerId:11})];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(r.ok,true,r.reason);resolveChain(g);
  assert.equal(select(g,11).ok,true);assert.equal(select(g,22).ok,true);
  assert.equal(g.players[11].field.monsters[0].faceDown,false);
  assert.equal(g.players[22].field.monsters[0].faceDown,false);
});
