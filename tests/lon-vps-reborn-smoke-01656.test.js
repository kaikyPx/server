'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');

function monster(id,name) {return {id,name,type:'Effect Monster',atk:1200,def:900,level:4,race:'Warrior'};}
function cardDeck(seed) {return Array.from({length:40},(_,i)=>monster(seed+i,`Carta ${seed+i}`));}
function makeGame() {
 const game=createGame({duelId:1656,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1:cardDeck(1),deck2:cardDeck(101)});
 game.turn=2;game.phase='MAIN1';game.activePlayerId=11;
 const p=game.players[11];p.hand=[{id:83764718,name:'Monster Reborn',type:'Spell Card',atk:0,def:0,level:0,ownerId:11,instanceId:'reborn-spell'}];
 game.players[22].graveyard=[{...monster(920,'Alvo do outro Cemitério'),instanceId:'revive-target',ownerId:22}];
 return game;
}
function revive(position,i){
 const game=makeGame();const source=game.players[11],target=game.players[22];
 const activation=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'graveyard',index:0,instanceId:'revive-target'}});
 const debug=()=>JSON.stringify({iteration:i,position,activation,choice:game.pendingChoice?.type,chain:game.chain?.context,grave:target.graveyard.map(x=>x.instanceId),field:source.field.monsters.map(x=>x?.instanceId),lastLogs:game.log.slice(-5).map(x=>x.message)});
 assert.equal(activation.ok,true,debug());
 if(game.chain){const priority=Number(game.chain.priorityPlayerId);const pass=applyAction(game,priority,{type:'CHAIN_PASS'});assert.equal(pass.ok,true,debug());}
 assert.equal(game.pendingChoice?.type,'special_summon_position',debug());
 const result=applyAction(game,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:position});
 assert.equal(result.ok,true,debug());
 assert.equal(result.specialSummon,true,debug());
 assert.equal(source.field.monsters.filter(Boolean).length,1,debug());
 assert.equal(source.field.monsters.find(Boolean).instanceId,'revive-target',debug());
 assert.equal(source.field.monsters.find(Boolean).position,position,debug());
 assert.equal(target.graveyard.length,0,debug());
}
test('01656: 100 resoluções de Monstro Renascido do outro Cemitério, em Ataque e Defesa, sem perder o monstro',()=>{
 for(let i=0;i<100;i++) revive(i%2?'defense':'attack',i);
});
test('01656: efeitos LON da remessa 2 seguem registrados depois da consolidação',()=>{
 const {getEffectDefinition}=require('../src/game/effects.registry');
 const cases=[[85802526,'Cure Mermaid'],[53530069,'Spirit of the Breeze'],[90925163,'Dancing Fairy'],[57579381,'Darklord Marie'],[64752646,'Fire Princess'],[55226821,'Lightning Blade'],[19230407,'Offerings to the Doomed']];
 for(const [id,name] of cases){assert.ok(getEffectDefinition({id,name,type:id===55226821||id===19230407?'Spell Card':'Effect Monster'}),name);}
});
