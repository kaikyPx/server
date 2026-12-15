'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const root = path.resolve(__dirname, '..');
let nextId = 0;
const card = (id, name, type='Normal Monster', opts={}) => ({ id, name, type,
  card_type:type, atk:1800, def:1000, level:4, race:'Warrior', attribute:'EARTH',
  instanceId:`lock-${++nextId}`, ...opts });
function setup(phase='MAIN1') {
  const deck = n => Array.from({length:40},(_,i)=>card(n*1000+i,`Deck ${n}-${i}`));
  const game = createGame({duelId:16124,user1:{id:1,username:'Um'},user2:{id:2,username:'Dois'},deck1:deck(1),deck2:deck(2)});
  game.turn=5; game.phase=phase; game.activePlayerId=1;
  for(const p of Object.values(game.players)){p.hand=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);}
  return game;
}
function monster(g,id,slot,options={}) {
  const m=card(20000+id*10+slot,`Monstro ${id}-${slot}`,'Normal Monster',
    {ownerId:id,faceDown:false,position:'attack',...options});
  g.players[id].field.monsters[slot]=m;return m;
}
function cardRef(id,zone,slot,instanceId){return {ownerId:id,zone,slot,instanceId};}
function lock(g,id){return viewFor(g,id).publicTargeting;}
function pass(g){for(let i=0;i<12&&g.chain;i++){const r=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(r.ok,true,r.reason);}}

test('0.16.124: alvos de Magia/Armadilha aparecem para os dois duelistas durante a corrente e somem ao resolver',()=>{
  const g=setup();const target=monster(g,2,3,{faceDown:true});
  const caster=card(42,'Magia de exemplo','Spell Card',{ownerId:1});g.players[1].field.spells[2]=caster;
  g.chain={id:'effect-chain',context:{kind:'effect'},links:[{id:'link1',playerId:1,sourceZone:'spell',sourceSlot:2,
    sourceCard:{...caster},target:cardRef(2,'monster',3,target.instanceId),card:{...caster}}],priorityPlayerId:2,consecutivePasses:0};
  const one=lock(g,1),two=lock(g,2);
  assert.deepEqual(one,two);
  assert.deepEqual(one[0].targets,[{ownerId:2,zone:'monster',slot:3}]);
  assert.deepEqual(one[0].source,{ownerId:1,zone:'spell',slot:2});
  assert.equal(viewFor(g,1).players[2].field.monsters[3].hidden,true,'nunca revela monstro oculto');
  assert.equal(JSON.stringify(one).includes(target.instanceId),false,'não divulga IDs internos de cartas');
  assert.equal(JSON.stringify(one).includes(target.name),false,'não divulga nome de carta oculta');
  g.chain=null;assert.deepEqual(lock(g,1),[]);
});

test('0.16.124: múltiplos alvos e elos suportados; candidatos, mão e cemitério não são marcados',()=>{
  const g=setup();const a=monster(g,1,0),b=monster(g,2,4);
  g.chain={id:'multi',context:{kind:'effect'},links:[
    {id:'first',playerId:2,sourceZone:'hand',target:{targets:[cardRef(1,'monster',0,a.instanceId),
      cardRef(2,'monster',4,b.instanceId),cardRef(2,'monster',4,b.instanceId),{ownerId:1,zone:'hand',slot:0}]},card:card(1,'Feitiço','Spell Card')},
    {id:'second',playerId:1,sourceZone:'hand',target:{ownerId:1,zone:'graveyard',slot:0},card:card(2,'Reviver','Spell Card')}
  ],priorityPlayerId:1};
  const entries=lock(g,1);assert.equal(entries.length,1);
  assert.deepEqual(entries[0].targets,[{ownerId:1,zone:'monster',slot:0},{ownerId:2,zone:'monster',slot:4}]);
  assert.equal(entries[0].source,null);
});

test('0.16.124: não transfere a marcação para outra carta que ocupou o slot de um alvo antigo',()=>{
  const g=setup();const target=monster(g,2,1);
  g.chain={id:'stale',context:{kind:'effect'},links:[{id:'effect',playerId:1,card:card(55,'Origem','Spell Card'),target:cardRef(2,'monster',1,target.instanceId)}]};
  monster(g,2,1);assert.deepEqual(lock(g,1),[]);
});

test('0.16.124: ataques reais mantêm alvo e atacante no campo até passar a janela de resposta',()=>{
  const g=setup('BATTLE');monster(g,1,0,{atk:2000});monster(g,2,1,{atk:1200});
  g.players[2].field.spells[0]=card(12607053,'Waboku','Trap Card',{ownerId:2,setTurn:3,faceDown:true});
  const outcome=applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:1});
  assert.equal(outcome.ok,true);assert.equal(outcome.chainOpened,true);
  const one=lock(g,1),two=lock(g,2);
  assert.deepEqual(one,two);
  assert.deepEqual(one.find(e=>e.kind==='attack').source,{ownerId:1,zone:'monster',slot:0});
  assert.deepEqual(one.find(e=>e.kind==='attack').targets,[{ownerId:2,zone:'monster',slot:1}]);
  pass(g);assert.deepEqual(lock(g,1),[],'resolução efetiva elimina marcador');
});

test('0.16.124: ataque direto indica LP enquanto aguarda resposta e apaga após resolução',()=>{
  const g=setup('BATTLE');monster(g,1,2,{atk:1700});
  g.players[2].field.spells[0]=card(12607053,'Waboku','Trap Card',{ownerId:2,setTurn:3,faceDown:true});
  assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:2,targetSlot:null}).ok,true);
  assert.deepEqual(lock(g,2).find(e=>e.kind==='attack').targets,[{ownerId:2,zone:'lifePoints',slot:null}]);
  pass(g);assert.deepEqual(lock(g,2),[]);
});

test('0.16.124: escolha de moeda no ataque mantém indicação durante pendência',()=>{
  const g=setup('BATTLE');const m=monster(g,1,0);
  m.id=94773007;m.name='Jirai Gumo';
  const result=applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null});
  assert.equal(result.ok,true);
  assert.equal(g.pendingChoice?.type,'jirai_gumo_coin_call');
  assert.equal(lock(g,2).some(e=>e.kind==='attack'),true);
});

test('0.16.124: replay sem alvo original mostra atacante e não aponta para carta errada',()=>{
  const g=setup();const original=monster(g,2,1), attacker=monster(g,1,0);
  g.pendingChoice={type:'attack_replay',playerId:1,attackContext:{kind:'attack',playerId:1,attackerSlot:0,
    attackerInstanceId:attacker.instanceId,targetSlot:1,targetInstanceId:original.instanceId},
    candidates:[],id:'pending-replay'};
  g.players[2].field.monsters[1]=null;
  const entry=lock(g,2).find(e=>e.kind==='attack');
  assert.ok(entry);assert.deepEqual(entry.targets,[]);
  assert.deepEqual(entry.source,{ownerId:1,zone:'monster',slot:0});
  g.pendingChoice=null;assert.deepEqual(lock(g,1),[]);
});

test('0.16.124: resolução suspensa conserva alvos de elos restantes e fim da partida limpa',()=>{
  const g=setup();const victim=monster(g,2,1);
  g.pendingResolution={chain:{links:[{id:'pending',playerId:1,target:cardRef(2,'monster',1,victim.instanceId)}]},nextIndex:-1};
  assert.equal(lock(g,1).length,1);
  g.status='finished';assert.deepEqual(lock(g,1),[]);
});

test('0.16.124: integração real — magia com alvo fica destacada na revelação e na resposta',()=>{
  const { completePendingActivationReveal } = require('../src/game/duel.engine');
  const g=setup();
  const mst=card(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:1});
  const trap=card(12607053,'Waboku','Trap Card',{ownerId:2,faceDown:true,setTurn:2});
  g.players[1].hand=[mst];g.players[2].field.spells[0]=trap;
  const outcome=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:cardRef(2,'spell',0,trap.instanceId)},{deferSpellTrapReveal:true});
  assert.equal(outcome.ok,true,outcome.reason);
  assert.equal(outcome.activationRevealPending,true);
  const reveal=lock(g,2).find(t=>t.kind==='effect');
  assert.deepEqual(reveal.targets,[{ownerId:2,zone:'spell',slot:0}]);
  assert.deepEqual(reveal.source,{ownerId:1,zone:'spell',slot:0},'magia ativada fica visível na zona');
  assert.equal(viewFor(g,1).players[2].field.spells[0].hidden,true,'não mostra o nome da armadilha baixada');
  const done=completePendingActivationReveal(g,outcome.activationRevealId);
  assert.equal(done.ok,true);
  if(g.chain) assert.equal(lock(g,1).some(t=>t.kind==='effect'),true,'destaque continua na resposta');
  pass(g);
  assert.deepEqual(lock(g,2),[],'alvo apagado depois que a magia resolveu');
});
