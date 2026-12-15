'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const card = (id, name, type, extras = {}) => ({ id, name, type, card_type: type,
  first_tcg_date: '2002-10-20', level: 4, atk: 1800, def: 1600, race: 'Warrior', attribute: 'WATER', ...extras });
const FISHERMAN = [3643300, 'The Legendary Fisherman', 1850, 1600];
const WARRIOR = [24128274, 'Deepsea Warrior', 1600, 1800];
function setup() {
  const deck1 = Array.from({ length: 40 }, (_, i) => card(985000+i, `Normal A ${i}`, 'Normal Monster'));
  const deck2 = Array.from({ length: 40 }, (_, i) => card(986000+i, `Normal B ${i}`, 'Normal Monster'));
  const game = createGame({ duelId: 152, user1: {id: 11, username:'A'}, user2: {id:22, username:'B'}, deck1, deck2 });
  for (const id of [11,22]) {
    const p=game.players[id]; p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;
  }
  game.phase='MAIN1';game.activePlayerId=11;game.turn=3;
  return game;
}
function monster(game, ownerId, slot, def=FISHERMAN, extras={}) {
  const [id,name,atk,defense] = def;
  const m=card(id,name,'Effect Monster',{ownerId,instanceId:`mon-${ownerId}-${slot}`,atk,def:defense,level:5,position:'attack',faceDown:false,...extras});
  game.players[ownerId].field.monsters[slot]=m;
  return m;
}
function umi(game, playerId=22) {
  const field=card(22702055,'Umi','Spell Card',{race:'Field',ownerId:playerId,instanceId:'umi-22',faceDown:false,activated:true,isFieldSpell:true});
  game.players[playerId].field.fieldSpell=field;return field;
}
function viewMonster(game, playerId, slot=0){return viewFor(game,playerId).players[playerId].field.monsters[slot];}
function activateSpell(game, playerId, spell, target) {
  game.activePlayerId=playerId;game.phase='MAIN1';
  game.players[playerId].hand=[spell];
  return applyAction(game,playerId,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,...(target?{target}:{})});
}
for (const [id,name] of [[3643300,'The Legendary Fisherman'],[24128274,'Deepsea Warrior']]) {
  test(`${name}: registro PSV, elegibilidade e texto do motor`,()=>{
    const c=card(id,name,'Effect Monster');
    assert.ok(getEffectDefinition(c));assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
  });
}
for (const kind of [FISHERMAN,WARRIOR]) {
  test(`${kind[1]}: Umi concede imunidade a buff de Magia de Campo; Skill Drain remove a imunidade`,()=>{
    const g=setup();monster(g,11,0,kind);umi(g);
    g.players[11].field.fieldSpell=card(86318356,'Sogen','Spell Card',{race:'Field',ownerId:11,instanceId:'sogen-11',faceDown:false,activated:true,isFieldSpell:true});
    assert.equal(viewMonster(g,11).atk,kind[2], 'imunidade inclusive ao bônus de Umi');
    g.players[22].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{ownerId:22,instanceId:'skill',activated:true,faceDown:false});
    assert.equal(viewMonster(g,11).atk,kind[2]+200);
    g.players[22].field.spells[0]=null;
    assert.equal(viewMonster(g,11).atk,kind[2]);
    g.players[22].field.fieldSpell=null;
    assert.equal(viewMonster(g,11).atk,kind[2]+200);
  });
  test(`${kind[1]}: Raigeki não destrói sob Umi, mas destrói sem Umi`,()=>{
    const g=setup();monster(g,22,0,kind);umi(g);
    const spell=card(12580477,'Raigeki','Spell Card',{ownerId:11,instanceId:'rai-1'});
    const result=activateSpell(g,11,spell);assert.equal(result.ok,true,result.reason);
    assert.ok(g.players[22].field.monsters[0],'monstro imune permanece');
    g.players[22].field.fieldSpell=null;
    const second=activateSpell(g,11,{...spell,instanceId:'rai-2'});assert.equal(second.ok,true,second.reason);
    assert.equal(g.players[22].field.monsters[0],null,'sem Umi, destruição normalmente');
  });
  test(`${kind[1]}: Magia que escolhe alvo é bloqueada; Armadilha continua podendo afetar`,()=>{
    const g=setup();monster(g,22,0,kind);umi(g);
    const book=card(14087893,'Book of Moon','Spell Card',{ownerId:11,instanceId:'book'});
    const result=activateSpell(g,11,book,{ownerId:22,zone:'monster',slot:0,instanceId:'mon-22-0'});
    assert.equal(result.ok,false);assert.match(result.reason,/Umi|Magias/i);
    assert.equal(g.players[11].hand.length,1,'ativação ilegal não consome Magia');
    assert.equal(g.players[22].field.monsters[0].faceDown,false);
  });
}
test('The Legendary Fisherman: Umi impede selecionar ataque, mas libera ataque direto se for o único defensor',()=>{
  const g=setup();monster(g,22,0,FISHERMAN);umi(g);monster(g,11,0,[902101,'Soldier',1800,1000]);
  g.phase='BATTLE';g.activePlayerId=11;
  const blocked=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
  assert.equal(blocked.ok,false);assert.match(blocked.reason,/Legendary Fisherman|Umi/i);
  const direct=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});
  assert.equal(direct.ok,true,direct.reason);
  assert.equal(g.players[22].lifePoints,6200);
  assert.ok(g.players[22].field.monsters[0]);
});
test('The Legendary Fisherman: outro monstro atacável impede ataque direto e permanece como alvo válido',()=>{
  const g=setup();monster(g,22,0,FISHERMAN);monster(g,22,1,[902105,'Soldier B',1000,1000]);umi(g);
  monster(g,11,0,[902101,'Soldier A',1800,1000]);g.phase='BATTLE';
  const direct=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});assert.equal(direct.ok,false);
  const regular=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:1});assert.equal(regular.ok,true,regular.reason);
});
test('The Legendary Fisherman: Skill Drain permite ataques; monstro virado para baixo não tem a proteção',()=>{
  const g=setup();const fisherman=monster(g,22,0,FISHERMAN);umi(g);
  monster(g,11,0,[902101,'Soldier A',1800,1000]);g.phase='BATTLE';
  fisherman.faceDown=true; fisherman.position='defense';
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);
  const g2=setup();monster(g2,22,0,FISHERMAN);umi(g2);monster(g2,11,0,[902101,'Soldier A',1800,1000]);
  g2.players[22].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{ownerId:22,instanceId:'skill',activated:true,faceDown:false});
  g2.phase='BATTLE';assert.equal(applyAction(g2,11,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);
});
test('Ambos os monstros: Dark Hole protege sob Umi e deixa monstros comuns sujeitos à destruição',()=>{
  const g=setup();monster(g,11,0,FISHERMAN);monster(g,22,0,WARRIOR);
  monster(g,22,1,[902102,'Unprotected',1000,1000]);umi(g);
  const result=activateSpell(g,11,card(53129443,'Dark Hole','Spell Card',{ownerId:11,instanceId:'hole'}));
  assert.equal(result.ok,true,result.reason);
  assert.ok(g.players[11].field.monsters[0]);assert.ok(g.players[22].field.monsters[0]);
  assert.equal(g.players[22].field.monsters[1],null);
});
test('Deepsea Warrior: Fissure ignora o monstro imune enquanto Umi está ativo',()=>{
  const g=setup();monster(g,22,0,WARRIOR);
  monster(g,22,1,[902113,'Normal Warrior',1900,1400]);umi(g);
  const result=activateSpell(g,11,card(66788016,'Fissure','Spell Card',{ownerId:11,instanceId:'fissure-umi'}));
  assert.equal(result.ok,true,result.reason);
  assert.ok(g.players[22].field.monsters[0]);
  assert.equal(g.players[22].field.monsters[1],null);
});
test('Rush Recklessly: um bônus anterior de Magia é suspenso sob Umi e retorna após remover Umi',()=>{
  const g=setup();monster(g,11,0,FISHERMAN);
  const spell=card(70046172,'Rush Recklessly','Spell Card',{ownerId:11,instanceId:'rush-umi'});
  const activated=activateSpell(g,11,spell,{ownerId:11,zone:'monster',slot:0,instanceId:'mon-11-0'});
  assert.equal(activated.ok,true,activated.reason);
  assert.equal(viewMonster(g,11).atk,2550);
  umi(g);
  assert.equal(viewMonster(g,11).atk,1850);
  g.players[22].field.fieldSpell=null;
  assert.equal(viewMonster(g,11).atk,2550);
});
test('The Legendary Fisherman: Shield & Sword não altera atributos com Umi em campo',()=>{
  const g=setup();monster(g,11,0,FISHERMAN);umi(g);
  const spell=card(52097679,'Shield & Sword','Spell Card',{ownerId:11,instanceId:'shield-umi'});
  const activated=activateSpell(g,11,spell);
  assert.equal(activated.ok,true,activated.reason);
  assert.equal(viewMonster(g,11).atk,1850);
  g.players[22].field.fieldSpell=null;
  assert.equal(viewMonster(g,11).atk,1850, 'a Magia não foi aplicada ao monstro protegido em sua resolução');
});
