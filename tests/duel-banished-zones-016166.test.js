'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createGame, viewFor } = require('../src/game/duel.engine');

const mkCard = (id, name, ownerId, attrs={}) => ({
  id, name, ownerId, instanceId: `unique-${id}-${ownerId}`,
  imageUrl: `https://example.invalid/${id}.png`, description: `Efeito ${name}`,
  type: 'Effect Monster', atk: 1800, def: 600, level: 4, race: 'Spellcaster', attribute: 'DARK', ...attrs
});
function game() {
  const deck = id => Array.from({length: 40}, (_,i) => mkCard(id*1000+i, `Deck ${id}-${i}`, id));
  return createGame({duelId:'ban166', user1:{id:11,username:'Primeiro'},user2:{id:22,username:'Segundo'},deck1:deck(11),deck2:deck(22)});
}
test('o servidor expõe cartas banidas públicas de ambos sem revelar a identidade das ocultas adversárias', () => {
  const g=game();
  g.players[11].banished.push(mkCard(100,'Meu monstro',11), mkCard(101,'Meu segredo',11,{faceDown:true}));
  g.players[22].banished.push(mkCard(200,'Monstro público',22), mkCard(201,'NOME_ULTRA_SECRETO_DO_OPONENTE',22,{faceDown:true,psvLightforceHidden:true}));
  const a=viewFor(g,11);const mine=a.players['11'], opponent=a.players['22'];
  assert.equal(mine.banishedCount,2);
  assert.equal(mine.banished[1].name,'Meu segredo');
  assert.equal(opponent.banishedCount,2);
  assert.equal(opponent.banished[0].name,'Monstro público');
  assert.equal(opponent.banished[0].atk,1800);
  assert.deepEqual(opponent.banished[1], { hidden:true, faceDown:true, index:1 });
  assert.equal(JSON.stringify(opponent.banished).includes('NOME_ULTRA_SECRETO'),false);
  assert.equal(JSON.stringify(opponent.banished).includes('unique-201'),false);
  const b=viewFor(g,22);
  assert.equal(b.players['22'].banished[1].name,'NOME_ULTRA_SECRETO_DO_OPONENTE');
  assert.equal(b.players['11'].banished[1].hidden,true);
});
