'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const root = path.resolve(__dirname, '..');

const card = (id, name, type = 'Normal Monster', extra = {}) => ({
  id, name, type, card_type: type, atk: 1000, def: 1000, level: 4, race: 'Warrior', attribute: 'EARTH',
  ownerId: 1, instanceId: `chance-${id}`, ...extra
});
function fixture() {
  const deck = id => Array.from({length:40},(_,n) => card(800000+id*100+n, `Carta ${n}`, 'Normal Monster', {ownerId:id, instanceId:`deck-${id}-${n}`}));
  const game = createGame({duelId:169900, user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:deck(1),deck2:deck(2)});
  game.turn=5; game.phase='MAIN1'; game.activePlayerId=1;
  for (const p of Object.values(game.players)) {p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);}
  return game;
}
function rng(value, fn) { const previous = Math.random; Math.random = () => value; try { return fn(); } finally { Math.random=previous; } }

test('0.16.99: Blind Destruction informa face do dado 1..6 sem alterar o sorteio do motor', () => {
  const game=fixture(); const a=game.players[1];
  game.activePlayerId=2;game.phase='END';
  a.field.spells[0]=card(32015116,'Blind Destruction','Trap Card',{race:'Continuous',activated:true,faceDown:false,instanceId:'blind-1'});
  rng(.56, () => { const result=applyAction(game,2,{type:'END_TURN'}); assert.equal(result.ok,true,result.reason); });
  const item=game.log.findLast(e=>e.chanceRoll?.kind==='dice');
  assert.ok(item, 'o servidor deve registrar o evento de dado');
  assert.deepEqual(item.chanceRoll.outcomes,[4]);
  assert.equal(item.chanceRoll.cardId,32015116);
  assert.deepEqual(viewFor(game,1).log.findLast(e=>e.chanceRoll?.kind==='dice').chanceRoll.outcomes,[4]);
  assert.deepEqual(viewFor(game,2).log.findLast(e=>e.chanceRoll?.kind==='dice').chanceRoll.outcomes,[4]);
});

test('0.16.99: Fairy Box expõe apenas o resultado público da moeda aos dois jogadores', () => {
  const game=fixture();
  game.phase='BATTLE';
  game.players[1].field.monsters[0]=card(1001,'Atacante','Normal Monster',{atk:2500,ownerId:1,position:'attack',faceDown:false});
  game.players[2].field.monsters[0]=card(1002,'Defensor','Normal Monster',{atk:700,def:1200,ownerId:2,position:'defense',faceDown:false});
  game.players[2].field.spells[0]=card(21598948,'Fairy Box','Trap Card',{race:'Continuous',ownerId:2,activated:true,faceDown:false});
  const attack=applyAction(game,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(attack.ok,true,attack.reason);
  assert.equal(game.pendingChoice?.type,'lon_fairy_box_coin');
  const select=game.pendingChoice.candidates.find(c=>c.option==='heads');
  rng(.1,()=> {const result=applyAction(game,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:select.choiceId});assert.equal(result.ok,true,result.reason);});
  const event=game.log.findLast(entry=>entry.chanceRoll?.kind==='coin');
  assert.equal(event.chanceRoll.cardId,21598948);
  assert.deepEqual(event.chanceRoll.outcomes,['heads']);
  assert.equal(viewFor(game,1).log.findLast(e=>e.chanceRoll?.kind==='coin').chanceRoll.id,
    viewFor(game,2).log.findLast(e=>e.chanceRoll?.kind==='coin').chanceRoll.id);
});
