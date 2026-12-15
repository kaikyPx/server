'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createGame, applyAction} = require('../src/game/duel.engine');
const slifer = {id:10000020,name:'Slifer the Sky Dragon',type:'Effect Monster',level:10,atk:-1,def:-1,race:'Divine-Beast',attribute:'DIVINE',instanceId:'slifer-ui-1648',ownerId:1};
const normal = (id,level=4) => ({id,name:'Monster '+id,type:'Normal Monster',level,atk:1200,def:1000,instanceId:'monster-'+id,ownerId:1});
test('0.16.48: Slifer é Invocado no motor com 3 tributos (zonas 0, 1 e 2) sem erro',()=>{
  const monster=(id)=>({...normal(id),position:'attack',faceDown:false});
  const g=createGame({duelId:1648,user1:{id:1,username:'Player'},user2:{id:2,username:'Rival'},
    deck1:Array.from({length:35},(_,i)=>monster(i+1000)),deck2:Array.from({length:35},(_,i)=>monster(i+2000))});
  g.turn=2;g.activePlayerId=1;g.phase='MAIN1';g.players[1].hand=[{...slifer}];
  for(let n=0;n<3;n++)g.players[1].field.monsters[n]=monster(3000+n);
  const result=applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0,1,2]});
  assert.equal(result.ok,true,result.reason||'Falha de invocação');
  assert.ok(g.players[1].field.monsters.some(c=>c?.id===10000020));
  assert.equal(g.players[1].graveyard.length,3);});

