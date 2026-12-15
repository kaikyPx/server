'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const card = (id, name, type, attributes={}) => ({ id, name, type, card_type:type,
  first_tcg_date:'2002-10-20', level:4, atk:1800, def:1600, race:'Warrior', ...attributes });
function setup() {
  const deck1=Array.from({length:40},(_,i)=>card(962000+i,`Normal A ${i}`,'Normal Monster'));
  const deck2=Array.from({length:40},(_,i)=>card(963000+i,`Normal B ${i}`,'Normal Monster'));
  const game=createGame({duelId:151,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1,deck2});
  for(const id of [11,22]) { const p=game.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null; }
  game.phase='MAIN1';game.activePlayerId=11;game.turn=3;
  return game;
}
const monster=(game,id,slot,attributes={})=> {
  const m=card(attributes.id||902010,attributes.name||'Test Machine','Effect Monster',{
    ownerId:id,instanceId:`mon-${id}-${slot}`,faceDown:false,position:'attack',race:'Machine',...attributes
  });
  game.players[id].field.monsters[slot]=m;return m;
};
const equip=(id,name,ownerId,instanceId='equip')=>card(id,name,'Spell Card',{race:'Equip',ownerId,instanceId});
const wall=(game,id,slot=0)=>{
  const c=card(22359980,'Mirror Wall','Trap Card',{race:'Continuous',ownerId:id,instanceId:`mirror-${id}-${slot}`,activated:true,faceDown:false});
  game.players[id].field.spells[slot]=c;return c;
};
function choose(game, playerId, option) {
  const candidate=game.pendingChoice?.candidates?.find(c=>c.option===option);
  assert.ok(candidate,`Opção ${option} disponível`);
  const result=applyAction(game,playerId,{type:'RESOLVE_PENDING_CHOICE',choiceId:candidate.choiceId});
  assert.equal(result.ok,true,result.reason);return result;
}
function endTurn(game,id) {
  game.phase='END';game.finalPhaseWindow=null;
  const result=applyAction(game,id,{type:'END_TURN'});
  assert.equal(result.ok,true,result.reason);
}
test('PSV 01551: 7 Completed, Gearfried e Mirror Wall têm ID registrado e habilitação explícita',()=>{
  for(const [id,name,type,key] of [
    [86198326,'7 Completed','Spell Card','seven_completed'],
    [423705,'Gearfried the Iron Knight','Effect Monster','gearfried_the_iron_knight'],
    [22359980,'Mirror Wall','Trap Card','mirror_wall']
  ]) {
    const entry=card(id,name,type);
    assert.equal(getEffectDefinition(entry)?.key,key);
    assert.equal(hasValidatedEffect(entry),true,name);
    assert.equal(isApprovedGameCard(entry),true,name);
  }
});
test('7 Completed: escolhe ATK ou DEF e equipa apenas Máquina',()=>{
  for(const mode of ['atk','def']) {
    const g=setup();monster(g,11,0);
    g.players[11].hand=[equip(86198326,'7 Completed',11,`seven-${mode}`)];
    let result=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
    assert.equal(result.ok,true,result.reason);
    assert.equal(g.pendingChoice?.type,'psv_seven_completed_mode');
    choose(g,11,mode);
    assert.equal(g.pendingChoice?.type,'effect_target','modo escolhido abre painel de alvo existente');
    const target=g.pendingChoice.candidates.find(x=>x.ref?.instanceId==='mon-11-0');
    assert.ok(target);
    const targetResult=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:target.choiceId});
    assert.equal(targetResult.ok,true,targetResult.reason);
    assert.equal(g.players[11].field.spells.find(Boolean)?.psvMode,mode);
    const view=viewFor(g,11);
    const m=view.players[11].field.monsters[0];
    assert.equal(m.atk,mode==='atk'?2500:1800);
    assert.equal(m.def,mode==='def'?2300:1600);
  }
});
test('7 Completed: alvo não-Máquina é rejeitado sem consumir carta',()=>{
  const g=setup();monster(g,11,0,{race:'Warrior'});
  g.players[11].hand=[equip(86198326,'7 Completed',11)];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    psvMode:'atk',target:{ownerId:11,zone:'monster',slot:0,instanceId:'mon-11-0'}});
  assert.equal(r.ok,false);
  assert.equal(g.players[11].hand.length,1);
  assert.equal(g.players[11].field.spells.filter(Boolean).length,0);
});
test('Gearfried the Iron Knight: destrói Equipamentos de qualquer duelista ao ser equipado',()=>{
  for(const controller of [11,22]) {
    const g=setup();monster(g,11,0,{id:423705,name:'Gearfried the Iron Knight',race:'Warrior'});
    if(controller===11) g.players[11].hand=[equip(40619825,'Axe of Despair',11,'axe-player')];
    else {
      g.activePlayerId=22;
      g.players[22].hand=[equip(40619825,'Axe of Despair',22,'axe-opponent')];
    }
    const r=applyAction(g,controller,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
      target:{ownerId:11,zone:'monster',slot:0,instanceId:'mon-11-0'}});
    assert.equal(r.ok,true,r.reason);
    assert.equal(g.players[controller].field.spells.filter(Boolean).length,0,'o equipamento deve ser destruído');
    assert.ok(g.players[controller].graveyard.some(c=>c.id===40619825));
    assert.equal(g.players[11].field.monsters[0].name,'Gearfried the Iron Knight');
    assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1800);
  }
});
test('Gearfried: Skill Drain suspende a destruição de equipamentos',()=>{
  const g=setup();monster(g,11,0,{id:423705,name:'Gearfried the Iron Knight',race:'Warrior'});
  g.players[22].field.spells[1]=card(82732705,'Skill Drain','Trap Card', {ownerId:22,instanceId:'skill-drain',faceDown:false,activated:true});
  g.players[11].hand=[equip(40619825,'Axe of Despair',11)];
  const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:{ownerId:11,zone:'monster',slot:0,instanceId:'mon-11-0'}});
  assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[11].field.spells.filter(Boolean).length,1);
  assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,2800);
});
test('Mirror Wall: reduz pela metade o ATK do monstro atacante e restaura quando é destruída',()=>{
  const g=setup();const a=monster(g,11,0);
  wall(g,22);
  g.phase='BATTLE';
  let r=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});
  assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[22].lifePoints,7100);
  assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,900);
  g.players[22].field.spells[0]=null;
  assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1800);
  assert.deepEqual(a.psvMirrorWallMarks,['mirror-22-0']);
});
test('Mirror Wall: outras cópias se acumulam, Jinzo suspende as reduções sem destruir a carta',()=>{
  const g=setup();monster(g,11,0);wall(g,22,0);wall(g,22,1);
  g.phase='BATTLE';
  const r=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});
  assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[22].lifePoints,7550);
  monster(g,22,0,{id:77585513,name:'Jinzo',race:'Machine'});
  assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1800);
  assert.ok(g.players[22].field.spells[0], 'Jinzo não deve destruir a Armadilha');
});
test('Mirror Wall: permite pagar 2000 LP ou destruir a carta na própria Fase de Preparação',()=>{
  const g=setup();wall(g,22);
  endTurn(g,11);
  assert.equal(g.activePlayerId,22);
  assert.equal(g.pendingChoice?.type,'psv_mirror_wall_upkeep');
  assert.equal(g.phase,'STANDBY');
  choose(g,22,'pay');
  assert.equal(g.players[22].lifePoints,6000);
  assert.ok(g.players[22].field.spells[0]);
  endTurn(g,22);
  endTurn(g,11);
  assert.equal(g.pendingChoice?.type,'psv_mirror_wall_upkeep');
  choose(g,22,'destroy');
  assert.equal(g.players[22].field.spells[0],null);
  assert.ok(g.players[22].graveyard.some(c=>c.id===22359980));
  assert.equal(g.phase,'MAIN1');
});
test('Mirror Wall: LP insuficientes destroem automaticamente cada cópia sem travar a fase',()=>{
  const g=setup();wall(g,22);g.players[22].lifePoints=2000;
  endTurn(g,11);
  assert.equal(g.pendingChoice,null);
  assert.equal(g.players[22].field.spells[0],null);
  assert.equal(g.phase,'MAIN1');
});
test('Mirror Wall: a manutenção segue as cópias de Messenger of Peace na mesma fase',()=>{
  const g=setup();wall(g,22);
  g.players[22].field.spells[1]=card(44656491,'Messenger of Peace','Spell Card',{ownerId:22,instanceId:'peace',faceDown:false,activated:true});
  endTurn(g,11);
  assert.equal(g.pendingChoice?.type,'messenger_of_peace_upkeep');
  choose(g,22,'pay');
  assert.equal(g.players[22].lifePoints,7900);
  assert.equal(g.pendingChoice?.type,'psv_mirror_wall_upkeep');
  choose(g,22,'pay');
  assert.equal(g.players[22].lifePoints,5900);
  assert.equal(g.pendingChoice,null);
});
