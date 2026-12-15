'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const c = (id, name, atk, def, ownerId, extra={}) => ({
  id, name, type: id===64631466?'Ritual Effect Monster':'Normal Monster',
  atk, def, level:4, race:'Warrior', attribute:'LIGHT', ownerId,
  position:'attack', faceDown:false, instanceId:`relin-016164-${id}-${ownerId}`, ...extra
});
function setup() {
  const deckA = Array.from({length:40},(_,i)=>c(966000+i,`Alice ${i}`,1000,1000,11));
  const deckB = Array.from({length:40},(_,i)=>c(967000+i,`Bruno ${i}`,1000,1000,22));
  const game = createGame({duelId:164, user1:{id:11,username:'Alice'}, user2:{id:22,username:'Bruno'},deck1:deckA,deck2:deckB});
  for (const id of game.playerOrder) {
    const p=game.players[id];p.field.monsters=[null,null,null,null,null];p.field.spells=[null,null,null,null,null];p.field.fieldSpell=null;p.hand=[];
  }
  game.turn=2;game.phase='MAIN1';game.activePlayerId=11;
  game.players[11].field.monsters[0]=c(64631466,'Relinquished',0,0,11,{level:1,summonMethod:'ritual',properlySummoned:true});
  return game;
}
function absorb(g, stats={}) {
  const rival=g.players[22];
  rival.field.monsters[0]=c(89631139,'Blue-Eyes White Dragon',3000,2500,22,{
    instanceId:'relin-016164-victim',...stats
  });
  const start=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});
  assert.equal(start.ok,true,start.reason);
  assert.equal(g.pendingChoice?.type,'effect_target');
  const choice=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
  assert.equal(choice.ok,true,choice.reason);
  const equip=g.players[11].field.spells.find(x=>x?.relinquishedEquip);
  assert.ok(equip,'monstro absorvido deve estar equipado');
  return equip;
}
function battle(g, attackerId=22, targetSlot=0) {
  g.turn=3;g.phase='BATTLE';g.activePlayerId=attackerId;
  const result=applyAction(g,attackerId,{type:'ATTACK',attackerSlot:0,targetSlot});
  assert.equal(result.ok,true,result.reason);
}

test('0.16.164: Renunciado copia atributos impressos, não bônus/penalidades temporárias',()=>{
  const g=setup();
  g.turn=2;
  const original=c(89631139,'Blue-Eyes White Dragon',3000,2500,22,{
    instanceId:'relin-016164-victim',temporaryAtkBonus:700,temporaryDefBonus:350,temporaryStatsUntilTurn:3
  });
  g.players[22].field.monsters[0]=original;
  const shown=viewFor(g,11).players['22'].field.monsters[0];
  assert.equal(shown.atk,3700);assert.equal(shown.def,2850);
  const equip=absorb(g,{temporaryAtkBonus:700,temporaryDefBonus:350,temporaryStatsUntilTurn:3});
  assert.equal(equip.relinquishedCopiedAtk,3000);
  assert.equal(equip.relinquishedCopiedDef,2500);
  const monster=viewFor(g,11).players['11'].field.monsters[0];
  assert.equal(monster.atk,3000);assert.equal(monster.def,2500);
});

test('0.16.164: como defensor em ATK com equipamento, só o atacante sofre o dano',()=>{
  const g=setup();absorb(g);
  g.players[22].field.monsters[0]=c(996001,'Ataque superior',3500,3500,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22-500);
  assert.ok(g.players[11].field.monsters[0]);
  assert.ok(!g.players[11].field.spells.some(x=>x?.relinquishedEquip));
});

test('0.16.164: ao atacar monstro mais forte com equipamento, só o adversário sofre',()=>{
  const g=setup();absorb(g);
  g.players[22].field.monsters[0]=c(996002,'Defensor superior',3600,3400,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g,11);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22-600);
  assert.ok(g.players[11].field.monsters[0]);
  assert.ok(!g.players[11].field.spells.some(x=>x?.relinquishedEquip));
});

test('0.16.164: contra DEF maior, atacante equipado causa dano apenas ao adversário',()=>{
  const g=setup();absorb(g);
  g.players[22].field.monsters[0]=c(996003,'Muralha',100,3600,22,{position:'defense'});
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g,11);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22-600);
  assert.ok(g.players[11].field.spells.some(x=>x?.relinquishedEquip));
});

test('0.16.164: Renunciado equipado em DEF só redireciona o dano perfurante real',()=>{
  const g=setup();absorb(g);
  g.players[11].field.monsters[0].position='defense';
  g.players[22].field.monsters[0]=c(79870141,'Mad Sword Beast',2800,100,22,{type:'Effect Monster'});
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22-300);
  assert.ok(g.players[11].field.monsters[0]);
});

test('0.16.164: sem monstro equipado, controlador recebe normalmente dano em ATK',()=>{
  const g=setup();
  g.players[22].field.monsters[0]=c(996005,'Ataque 1500',1500,100,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11-1500);
  assert.equal(g.players[22].lifePoints,lp22);
  assert.equal(g.players[11].field.monsters[0],null);
});

test('0.16.164: sem monstro equipado, DEF também causa dano normal ao controlador',()=>{
  const g=setup();g.players[11].field.monsters[0].position='defense';
  g.players[22].field.monsters[0]=c(996006,'Ataque 1500',1500,100,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22);
  assert.equal(g.players[11].field.monsters[0],null);
});

test('0.16.164: Waboku bloqueia dano para os dois e protege o equipamento',()=>{
  const g=setup();absorb(g);
  g.players[11].wabokuUntilTurn=3;
  g.players[22].field.monsters[0]=c(996007,'Ataque 3500',3500,100,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11);
  assert.equal(g.players[22].lifePoints,lp22);
  assert.ok(g.players[11].field.spells.some(x=>x?.relinquishedEquip));
});

test('0.16.164: Skill Drain nega o redirecionamento mesmo se houver equipamento',()=>{
  const g=setup();absorb(g);
  g.players[22].field.spells[0]=c(82732705,'Skill Drain',0,0,22,{
    type:'Trap Card',activated:true,continuous:true,faceDown:false
  });
  g.players[22].field.monsters[0]=c(996008,'Ataque 3500',3500,100,22);
  const lp11=g.players[11].lifePoints,lp22=g.players[22].lifePoints;
  battle(g);
  assert.equal(g.players[11].lifePoints,lp11-3500);
  assert.equal(g.players[22].lifePoints,lp22);
});
