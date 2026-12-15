'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');
const card = (id, name, type='Normal Monster', ext={}) => ({ id, name, type, card_type:type,
  first_tcg_date:'2002-10-20', atk:1000, def:1000, level:4, race:'Warrior', ...ext });
function setup() {
  const deck1=Array.from({length:40},(_,i)=>card(775000+i,`A${i}`));
  const deck2=Array.from({length:40},(_,i)=>card(776000+i,`B${i}`));
  const g=createGame({duelId:155,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1,deck2});
  for (const id of [11,22]) { g.players[id].hand=[];g.players[id].field.monsters.fill(null);g.players[id].field.spells.fill(null); }
  g.phase='MAIN1';g.turn=3;g.activePlayerId=11;return g;
}
function field(g,owner,slot,id,name,type='Normal Monster',ext={}) {
  const m=card(id,name,type,{instanceId:`m-${owner}-${slot}`,ownerId:owner,position:'attack',...ext});
  g.players[owner].field.monsters[slot]=m;return m;
}
function resolve(g,owner,slot) {
  const q=g.pendingChoice;assert.ok(q,'deveria abrir painel de seleção');
  const candidate=q.candidates.find(c=>Number(c.ownerId)===owner && Number(c.ref.slot)===slot);
  assert.ok(candidate,`alvo ${owner}/${slot} na lista`);
  const response=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:candidate.choiceId});
  assert.equal(response.ok,true,response.reason);return response;
}
test('PSV novos FLIP: registro, aprovação e segurança de tipo',()=>{
  for(const [name,key] of [['Bite Shoes','bite_shoes'],['Bombardment Beetle','bombardment_beetle']]) {
    const m=card(991234,name,'Flip Effect Monster');
    assert.equal(getEffectDefinition(m)?.key,key);
    assert.equal(hasValidatedEffect(m),true);
    assert.equal(isApprovedGameCard(m),true);
    assert.equal(hasValidatedEffect(card(991234,name,'Trap Card')),false);
  }
  assert.equal(isApprovedGameCard(card(99901,'Imperial Order','Trap Card')),false);
});
test('Bite Shoes muda um monstro rival com a face para cima de ATK para DEF',()=>{
  const g=setup();field(g,11,0,201,'Bite Shoes','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  const enemy=field(g,22,0,205,'Rival');
  const r=applyAction(g,11,{type:'FLIP_SUMMON',slot:0});assert.equal(r.ok,true,r.reason);
  assert.equal(g.pendingChoice?.type,'psv_flip_target');resolve(g,22,0);
  assert.equal(enemy.position,'defense');assert.ok(!enemy.faceDown);
});
test('Bite Shoes muda monstro próprio de DEF para ATK e pode escolher a própria carta',()=>{
  const g=setup();const bite=field(g,11,0,201,'Bite Shoes','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  resolve(g,11,0);assert.equal(bite.position,'defense','ao virar, carta já fica em ATK e troca para DEF');
  const h=setup();field(h,11,0,201,'Bite Shoes','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  const ally=field(h,11,1,209,'Ally','Normal Monster',{position:'defense'});
  assert.equal(applyAction(h,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  resolve(h,11,1);assert.equal(ally.position,'attack');
});
test('Bite Shoes não inclui monstros colocados na seleção',()=>{
  const g=setup();field(g,11,0,201,'Bite Shoes','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  field(g,22,0,222,'Escondido','Normal Monster',{position:'defense',faceDown:true});
  assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  assert.ok(!g.pendingChoice.candidates.some(c=>Number(c.ownerId)===22));
});
test('Bombardment Beetle destrói monstro de efeito escondido, sem disparar seu FLIP',()=>{
  const g=setup();field(g,11,0,320,'Bombardment Beetle','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  field(g,22,0,222,'Man-Eater Bug','Flip Effect Monster',{faceDown:true,position:'defense'});
  const m=field(g,11,1,333,'Ally','Normal Monster');
  assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  assert.equal(g.pendingChoice?.type,'psv_flip_target');
  assert.equal(viewFor(g,11).pendingChoice.candidates[0].card.name,undefined,'monstro escondido não revelado antes da escolha');
  resolve(g,22,0);
  assert.equal(g.players[22].field.monsters[0],null);assert.ok(g.players[22].graveyard.some(c=>c.name==='Man-Eater Bug'));
  assert.equal(g.players[11].field.monsters[1],m,'efeito inimigo não ativou');
  assert.equal(viewFor(g,22).pendingPrivateCardReveal,null,'revelação privada nunca vaza ao oponente');
});
test('Bombardment Beetle preserva Monstro Normal em defesa, revela só ao controlador',()=>{
  const g=setup();field(g,11,0,320,'Bombardment Beetle','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  const normal=field(g,22,0,444,'Secret Normal','Normal Monster',{faceDown:true,position:'defense'});
  assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  resolve(g,22,0);assert.equal(g.players[22].field.monsters[0],normal);
  assert.equal(normal.faceDown,true);
  assert.ok(viewFor(g,11).pendingPrivateCardReveal?.cards.some(c=>c.name==='Secret Normal'));
  assert.equal(viewFor(g,22).pendingPrivateCardReveal,null);
  assert.equal(viewFor(g,11).players['22'].field.monsters[0].name,undefined);
});
test('Bombardment Beetle não seleciona monstro em ataque ou revelado',()=>{
  const g=setup();field(g,11,0,320,'Bombardment Beetle','Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
  field(g,22,0,441,'Open','Effect Monster',{position:'defense',faceDown:false});
  field(g,22,1,442,'FaceDownAttack','Effect Monster',{position:'attack',faceDown:true});
  assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
  assert.equal(g.pendingChoice,null);
});
test('Skill Drain nega ambos os Efeitos de Virar PSV',()=>{
  for(const [name,id] of [['Bite Shoes',201],['Bombardment Beetle',320]]) {
    const g=setup();field(g,11,0,id,name,'Flip Effect Monster',{position:'defense',faceDown:true,setTurn:0});
    field(g,22,0,444,'Rival','Effect Monster',{position:'defense',faceDown:true});
    g.players[22].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{instanceId:'drain',ownerId:22,faceDown:false,activated:true});
    assert.equal(applyAction(g,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
    assert.equal(g.pendingChoice,null);
    assert.ok(g.players[22].field.monsters[0]);
  }
});
test('PSV catalog reutiliza IDs mesmo com cartas de sets repetidas sem cópias adicionais',()=>{
  const available=[card(9001,'Bite Shoes','Flip Effect Monster'),card(9002,'Bombardment Beetle','Flip Effect Monster'),
    card(9003,'4-Starred Ladybug of Doom','Flip Effect Monster'),card(77585513,'Jinzo','Effect Monster'),
    card(9004,'Bite Shoes','Flip Effect Monster')];
  const merged=buildPsvCandidates([{id:9001,name:'Bite Shoes'},{id:9002,name:'Bombardment Beetle'}],available);
  assert.equal(merged.length,4);assert.equal(new Set(merged.map(c=>c.name)).size,4);
  assert.equal(merged.find(c=>c.name==='Bite Shoes').id,9001);
  assert.equal(merged.find(c=>c.name==='Jinzo').id,77585513);
});
