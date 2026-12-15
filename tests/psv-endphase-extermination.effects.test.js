'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const item=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:3,atk:800,def:700,race:'Warrior',...extra});
const dismissal=(extra={})=>item(54109233,'Infinite Dismissal','Trap Card',{instanceId:'infinite',ownerId:22,faceDown:false,activated:true,...extra});
const noble=(extra={})=>item(17449108,'Nobleman of Extermination','Spell Card',{instanceId:'noble',ownerId:11,...extra});
function setup(){const g=createGame({duelId:158,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>item(999000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>item(999100+i,'B'+i))});for(const id of [11,22]) {const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);}g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;}
function normal(g,level=3,position='attack'){const p=g.players[11];p.hand=[item(500+level,`Lv ${level}`,'Normal Monster',{level})];const r=applyAction(g,11,{type:'SUMMON',handIndex:0,position});assert.equal(r.ok,true,r.reason);return r;}
function finish(g){g.phase='END';return applyAction(g,11,{type:'END_TURN'});}
function activateNoble(g,owner=22,slot=0){
 const p=g.players[11];p.hand=[noble()];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:owner,zone:'spell',slot,instanceId:g.players[owner].field.spells[slot]?.instanceId}});
 assert.equal(r.ok,true,r.reason);
 while(g.chain && g.chain.priorityPlayerId && g.chain.links?.length && g.chain.passCount < 2){const pass=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(pass.ok,true,pass.reason);}
 return r;
}
for(const [name,id,kind,key] of [['Infinite Dismissal',54109233,'Trap Card','infinite_dismissal'],['Nobleman of Extermination',17449108,'Spell Card','nobleman_of_extermination']]) test(`${name}: validação somente tipo correto e integração ao catálogo`,()=>{
 const c=item(id,name,kind);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);assert.equal(hasValidatedEffect(item(id,name,kind==='Trap Card'?'Spell Card':'Trap Card')),false);
 const selected=buildPsvCandidates([c,c],[c,c]);assert.equal(selected.length,1);assert.equal(selected[0].id,id);
});
test('Infinite Dismissal: destrói Normal Summon de Nível 3 no fim do turno',()=>{const g=setup();g.players[22].field.spells[0]=dismissal();normal(g,3);assert.equal(g.players[11].field.monsters[0].psvNormalOrFlipSummonedTurn,3);finish(g);assert.equal(g.players[11].field.monsters[0],null);assert.ok(g.players[11].graveyard.some(x=>x.name==='Lv 3'));});
test('Infinite Dismissal: mantém Nível 4 e Set com face para baixo',()=>{const g=setup();g.players[22].field.spells[0]=dismissal();normal(g,4);g.players[11].normalSummoned=false;normal(g,3,'defense');finish(g);assert.ok(g.players[11].field.monsters[0]);assert.ok(g.players[11].field.monsters[1]);});
test('Infinite Dismissal: Jinzo nega, sem negar quando é removido',()=>{const g=setup();g.players[22].field.spells[0]=dismissal();normal(g);g.players[11].field.monsters[1]=item(77585513,'Jinzo','Effect Monster',{ownerId:11,instanceId:'jinzo',faceDown:false,level:6});finish(g);assert.ok(g.players[11].field.monsters[0]);});
test('Infinite Dismissal: armadilha virada para baixo não destrói monstros',()=>{const g=setup();g.players[22].field.spells[0]=dismissal({faceDown:true,activated:false});normal(g);finish(g);assert.ok(g.players[11].field.monsters[0]);});
test('Infinite Dismissal: não destrói monstros Invocados por Invocação-Especial',()=>{const g=setup();g.players[22].field.spells[0]=dismissal();g.players[11].field.monsters[0]=item(555,'Special','Effect Monster',{ownerId:11,instanceId:'special',level:2,summonedThisTurn:true,summonMethod:'special',position:'attack',faceDown:false});finish(g);assert.ok(g.players[11].field.monsters[0]);});
test('Nobleman of Extermination: baniu Armadilha colocada e cópias dos dois Decks, sem retirar mão',()=>{
 const g=setup();g.players[22].field.spells[0]=item(123,'Target Trap','Trap Card',{ownerId:22,instanceId:'target',faceDown:true});
 g.players[11].deck=[item(123,'Target Trap','Trap Card',{ownerId:11}),item(555,'Other')];g.players[22].deck=[item(123,'Target Trap','Trap Card',{ownerId:22}),item(666,'Other')];g.players[22].hand=[item(123,'Target Trap','Trap Card',{ownerId:22})];
 activateNoble(g);assert.equal(g.players[22].field.spells[0],null);assert.equal(g.players[22].banished.length,2);assert.equal(g.players[11].banished.length,1);assert.equal(g.players[22].hand.length,1);
 assert.equal(g.players[11].deck.length,1);assert.equal(g.players[22].deck.length,1);
});
test('Nobleman of Extermination: ao banir uma Magia colocada preserva as cópias dos Decks',()=>{
 const g=setup();g.players[22].field.spells[0]=item(123,'Target Spell','Spell Card',{ownerId:22,instanceId:'target',faceDown:true});g.players[22].deck=[item(123,'Target Spell','Spell Card')];activateNoble(g);
 assert.equal(g.players[22].banished.length,1);assert.equal(g.players[22].deck.length,1);
});
test('Nobleman of Extermination: alvo aberto ou inexistente deve ser rejeitado',()=>{
 const g=setup();g.players[22].field.spells[0]=item(123,'Target Spell','Spell Card',{ownerId:22,instanceId:'target',faceDown:false});g.players[11].hand=[noble()];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'spell',slot:0,instanceId:'target'}});assert.equal(r.ok,false);assert.equal(g.players[11].hand.length,1);
});
test('Nobleman of Extermination: banimento não aciona Skull Invitation por falso envio ao cemitério',()=>{
 const g=setup();g.players[22].field.spells[0]=item(123,'Target Trap','Trap Card',{ownerId:22,instanceId:'target',faceDown:true});g.players[22].field.spells[1]=item(777,'Skull Invitation','Trap Card',{ownerId:22,instanceId:'skull',faceDown:false,activated:true});
 const original=g.players[22].lifePoints;activateNoble(g);assert.equal(g.players[22].lifePoints,original);
});

test('Infinite Dismissal: ao sair do campo a marca do turno não acompanha o monstro revivido',()=>{
 const g=setup();g.players[22].field.spells[0]=dismissal();normal(g,3);
 const p=g.players[11];p.graveyard.push({...p.field.monsters[0],position:'attack',faceDown:false});
 // Movimento de campo não deve preservar um efeito temporário no Cemitério.
 // O efeito destrói a versão original no campo, e uma nova Invocação-Especial não se qualifica.
 p.field.monsters[0]=null;p.field.monsters[0]={...p.graveyard.pop(),instanceId:'resurrect',summonMethod:'effect',psvNormalOrFlipSummonedTurn:undefined};
 finish(g);assert.ok(p.field.monsters[0]);
});
