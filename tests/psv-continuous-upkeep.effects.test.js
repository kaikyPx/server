'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { getEffectDefinition } = require('../src/game/effects.registry');

const makeCard = (id, name, type = 'Normal Monster', fields = {}) => ({
  id, name, type, card_type:type, first_tcg_date:'2002-10-20',
  level:4, atk:1000, def:1000, race:'Warrior', ...fields
});
function fixture() {
  const deck1 = Array.from({ length: 40 }, (_, i) => makeCard(971000+i, `Card A ${i}`));
  const deck2 = Array.from({ length: 40 }, (_, i) => makeCard(972000+i, `Card B ${i}`));
  const g = createGame({ duelId: 991, user1:{ id:11, username:'Alice'}, user2:{id:22,username:'Bob'}, deck1, deck2 });
  for (const id of g.playerOrder) {
    g.players[id].hand = [];
    g.players[id].field.spells.fill(null);
    g.players[id].field.monsters.fill(null);
    g.players[id].field.fieldSpell=null;
  }
  g.phase='MAIN1'; g.turn=3; g.activePlayerId=11;
  return g;
}
function setTrap(game, id, name, playerId, slot=0) {
  game.players[playerId].field.spells[slot] = makeCard(id,name,'Trap Card',{
    race:'Continuous', ownerId:playerId, instanceId:`trap-${playerId}-${id}-${slot}`, faceDown:true,setTurn:1
  });
}
function activateSet(game, playerId, slot=0) {
  return applyAction(game, playerId, {type:'ACTIVATE_EFFECT',source:'spell',slot});
}
function setActive(game, playerId, id, name, slot=0, type='Trap Card') {
  game.players[playerId].field.spells[slot] = makeCard(id,name,type,{
    race:'Continuous',ownerId:playerId,instanceId:`active-${playerId}-${id}-${slot}`,faceDown:false,activated:true
  });
}
function advance(game, playerId) {
  game.phase='END'; game.finalPhaseWindow=null;
  const r = applyAction(game,playerId,{type:'END_TURN'});
  assert.equal(r.ok,true,r.reason);
  return r;
}

test('PSV 01550: 3 cartas com registro, handler e aprovação explícita', () => {
  for (const [id,name,type,key] of [
    [35346968,'Solemn Wishes','Trap Card','solemn_wishes'],
    [24294108,'Burning Land','Spell Card','burning_land'],
    [1918087,'Minor Goblin Official','Trap Card','minor_goblin_official']
  ]) {
    const c=makeCard(id,name,type);
    assert.equal(getEffectDefinition(c)?.key,key);
    assert.equal(hasValidatedEffect(c),true);
    assert.equal(isApprovedGameCard(c),true);
  }
});

test('Solemn Wishes: ativa apenas após ser Baixada em turno anterior e permanece face-up',()=>{
  const g=fixture(); setTrap(g,35346968,'Solemn Wishes',11);
  const r=activateSet(g,11);assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[11].field.spells[0].activated,true);
  assert.equal(g.players[11].field.spells[0].faceDown,false);
  assert.equal(g.players[11].graveyard.length,0);
});

test('Solemn Wishes: recupera 500 por evento de compra e por cópia, não por carta comprada',()=>{
  const g=fixture(); setActive(g,11,35346968,'Solemn Wishes');
  setActive(g,11,35346968,'Solemn Wishes',1);
  g.players[11].hand=[makeCard(55144522,'Pot of Greed','Spell Card', {ownerId:11,instanceId:'pot'})];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[11].hand.length,2);
  assert.equal(g.players[11].lifePoints,9000,'duas cópias dão 1000 LP, não 2000 LP por duas cartas');
});

test('Solemn Wishes: compra da fase Draw ativa; a compra do oponente não ativa',()=>{
  const g=fixture();setActive(g,22,35346968,'Solemn Wishes');
  advance(g,11);assert.equal(g.activePlayerId,22);
  assert.equal(g.players[22].lifePoints,8500);
  assert.equal(g.players[11].lifePoints,8000);
  advance(g,22);assert.equal(g.players[22].lifePoints,8500);
});

test('Solemn Wishes: não ativa quando Time Seal faz pular compra',()=>{
  const g=fixture();setActive(g,22,35346968,'Solemn Wishes');
  g.players[22].psvSkipNextDraw=true;
  const priorDeck=g.players[22].deck.length;
  advance(g,11);
  assert.equal(g.players[22].lifePoints,8000);
  assert.equal(g.players[22].deck.length,priorDeck);
});

test('Solemn Wishes: Jinzo nega efeito contínuo sem destruir a carta',()=>{
  const g=fixture();setActive(g,22,35346968,'Solemn Wishes');
  g.players[11].field.monsters[0]=makeCard(77585513,'Jinzo','Effect Monster', {ownerId:11, instanceId:'jinzo',faceDown:false});
  advance(g,11);
  assert.equal(g.players[22].lifePoints,8000);
  assert.ok(g.players[22].field.spells[0]);
});

test('Burning Land: destrói as duas Magias de Campo ao resolver, permanece ativa',()=>{
  const g=fixture();
  g.players[11].field.fieldSpell=makeCard(59197169,'Yami','Spell Card',{ownerId:11,instanceId:'field-a',race:'Field',activated:true});
  g.players[22].field.fieldSpell=makeCard(22702055,'Umi','Spell Card',{ownerId:22,instanceId:'field-b',race:'Field',activated:true});
  g.players[11].hand=[makeCard(24294108,'Burning Land','Spell Card',{ownerId:11,instanceId:'burning-hand',race:'Continuous'})];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[11].field.fieldSpell,null);
  assert.equal(g.players[22].field.fieldSpell,null);
  assert.ok(g.players[11].graveyard.some(c=>c.instanceId==='field-a'));
  assert.ok(g.players[22].graveyard.some(c=>c.instanceId==='field-b'));
  assert.ok(g.players[11].field.spells.some(c=>c?.instanceId==='burning-hand' && c.activated));
});

test('Burning Land: aplica 500 de dano na SP de ambos os jogadores e empilha cópias',()=>{
  const g=fixture(); setActive(g,11,24294108,'Burning Land',0,'Spell Card');
  setActive(g,22,24294108,'Burning Land',0,'Spell Card');
  advance(g,11);assert.equal(g.players[22].lifePoints,7000);
  assert.equal(g.players[11].lifePoints,8000);
  advance(g,22);assert.equal(g.players[11].lifePoints,7000);
});

test('Burning Land: Jinzo não bloqueia a magia contínua e zero LP encerra duelo',()=>{
  const g=fixture();setActive(g,22,24294108,'Burning Land',0,'Spell Card');
  g.players[11].field.monsters[0]=makeCard(77585513,'Jinzo','Effect Monster',{faceDown:false});
  g.players[22].lifePoints=300;
  advance(g,11);
  assert.equal(g.status,'finished');assert.equal(g.winnerId,11);
});

test('Minor Goblin Official: bloqueia ativação com mais de 3000 LP sem consumir a carta',()=>{
  const g=fixture();setTrap(g,1918087,'Minor Goblin Official',11);
  g.players[22].lifePoints=3001;
  const r=activateSet(g,11);
  assert.equal(r.ok,false);assert.match(r.reason,/3000 LP/);
  assert.equal(g.players[11].field.spells[0].faceDown,true);
  assert.equal(g.players[11].graveyard.length,0);
});

test('Minor Goblin Official: pode ativar com 3000 LP e causa 500 apenas na SP adversária',()=>{
  const g=fixture();setTrap(g,1918087,'Minor Goblin Official',11);
  g.players[22].lifePoints=3000;
  const r=activateSet(g,11);assert.equal(r.ok,true,r.reason);
  advance(g,11);assert.equal(g.players[22].lifePoints,2500);
  advance(g,22);assert.equal(g.players[11].lifePoints,8000);
  assert.equal(g.players[22].lifePoints,2500);
  advance(g,11);assert.equal(g.players[22].lifePoints,2000);
});

test('Minor Goblin Official: após ativação, permanece mesmo se o rival recuperar LP',()=>{
  const g=fixture();setTrap(g,1918087,'Minor Goblin Official',11);
  g.players[22].lifePoints=3000; assert.equal(activateSet(g,11).ok,true);
  g.players[22].lifePoints=5000;
  advance(g,11);assert.equal(g.players[22].lifePoints,4500);
});

test('Minor Goblin Official: Jinzo impede dano durante SP, não impede Burning Land',()=>{
  const g=fixture();setActive(g,11,1918087,'Minor Goblin Official');
  setActive(g,11,24294108,'Burning Land',1,'Spell Card');
  g.players[22].lifePoints=2500;
  g.players[11].field.monsters[0]=makeCard(77585513,'Jinzo','Effect Monster', {faceDown:false});
  advance(g,11);
  assert.equal(g.players[22].lifePoints,2000);
});

test('PSV: não dispara efeitos contínuos de cartas Baixadas, destruídas ou inativas',()=>{
  const g=fixture();setActive(g,11,24294108,'Burning Land',0,'Spell Card');
  g.players[11].field.spells[0].activated=false;
  setTrap(g,1918087,'Minor Goblin Official',11,1);
  setTrap(g,35346968,'Solemn Wishes',22,0);
  advance(g,11);
  assert.equal(g.players[22].lifePoints,8000);
  assert.equal(g.players[22].hand.length,1);
});
