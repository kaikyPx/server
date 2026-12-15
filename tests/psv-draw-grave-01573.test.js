'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,race:'Warrior',atk:1000,def:1000,level:4,first_tcg_date:'2002-10-20',...extra});
function g(){const x=createGame({duelId:1573,user1:{id:1,username:'P1'},user2:{id:2,username:'P2'},deck1:Array.from({length:40},(_,i)=>c(10000+i,'Deck 1 '+i)),deck2:Array.from({length:40},(_,i)=>c(20000+i,'Deck 2 '+i))});for(const id of [1,2]){x.players[id].hand=[];x.players[id].field.monsters.fill(null);x.players[id].field.spells.fill(null);x.players[id].graveyard=[];x.players[id].banished=[];}x.turn=4;x.activePlayerId=2;x.phase='MAIN1';return x;}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)}: ${r.reason}`);return r;}
function clear(g){for(let i=0;i<15 && (g.chain || g.pendingActivationReveal);i++){if(g.pendingActivationReveal)act(g,g.pendingActivationReveal.playerId,{type:'CONFIRM_ACTIVATION_REVEAL',revealId:g.pendingActivationReveal.id});else act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});}assert.equal(g.chain,null);}
function set(g,id,name,n,slot=0){g.players[id].field.spells[slot]=c(n,name,'Trap Card',{race:'Continuous',instanceId:`${name}${slot}`,ownerId:id,faceDown:true,setTurn:1,activated:false});}
test('Appropriate e Michizure registrados pelos IDs oficiais sem duplicar cartas do PSV',()=>{for(const [id,name,key] of [[48539234,'Appropriate','appropriate'],[37580756,'Michizure','michizure']]){const v=c(id,name,'Trap Card');assert.equal(getEffectDefinition(v)?.key,key);assert.equal(hasValidatedEffect(v),true);assert.equal(isApprovedGameCard(v),true);assert.equal(buildPsvCandidates([v,v],[v]).filter(q=>Number(q.id)===id).length,1);}});
test('Appropriate não pode ser ativada fora de uma compra extra',()=>{const x=g();set(x,1,'Appropriate',48539234);assert.equal(applyAction(x,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);});
test('Appropriate abre janela após compra extra, sem comprar na própria ativação; compras futuras concedem duas',()=>{const x=g();set(x,1,'Appropriate',48539234);x.players[2].hand.push(c(55144522,'Pot of Greed','Spell Card',{ownerId:2,instanceId:'pot'}));
 const before=x.players[1].hand.length;act(x,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(x.players[2].hand.length,2);assert.equal(x.chain?.context.kind,'psvDraw');
 const result=act(x,1,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(result.ok,true);clear(x);
 assert.equal(x.players[1].hand.length,before,'a compra que permitiu a ativação não gera cartas');
 assert.equal(x.players[1].field.spells[0].activated,true);
 x.players[2].hand.push(c(55144522,'Pot of Greed','Spell Card',{ownerId:2,instanceId:'pot2'}));act(x,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:2});clear(x);
 assert.equal(x.players[1].hand.length,before+2);
});
test('Appropriate não dispara na Draw Phase ou enquanto Jinzo estiver face-up',()=>{const x=g();x.players[1].field.spells[0]=c(48539234,'Appropriate','Trap Card',{ownerId:1,instanceId:'approp',faceDown:false,activated:true,race:'Continuous'});x.phase='END';x.activePlayerId=1;const handBefore=x.players[1].hand.length;act(x,1,{type:'ADVANCE_PHASE'});assert.equal(x.players[1].hand.length,handBefore);
 x.phase='MAIN1';x.activePlayerId=2;x.players[1].field.monsters[0]=c(77585513,'Jinzo','Effect Monster',{ownerId:1,instanceId:'jinzo',faceDown:false,position:'attack'});
 x.players[2].hand.push(c(55144522,'Pot of Greed','Spell Card',{ownerId:2,instanceId:'pot2'}));act(x,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:x.players[2].hand.length-1});clear(x);assert.equal(x.players[1].hand.length,0);
});
test('Michizure responde ao envio de monstro do campo ao próprio Cemitério e destrói alvo escolhido',()=>{const x=g();set(x,1,'Michizure',37580756);x.players[1].field.monsters[0]=c(301,'Weakling','Normal Monster',{ownerId:1,instanceId:'weak',faceDown:false,position:'attack'});x.players[2].field.monsters[0]=c(302,'Big','Normal Monster',{ownerId:2,instanceId:'big',faceDown:false,position:'attack',atk:2500});x.phase='BATTLE';act(x,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(x.chain?.context?.kind,'psvMonsterGrave');act(x,1,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:2,zone:'monster',slot:0,instanceId:'big'}});clear(x);assert.equal(x.players[2].field.monsters[0],null);assert.ok(x.players[2].graveyard.some(a=>a.instanceId==='big'));});
test('Michizure não ativa sem gatilho e Banisher impede o evento de Cemitério',()=>{const x=g();set(x,1,'Michizure',37580756);assert.equal(applyAction(x,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);x.players[1].field.monsters[0]=c(301,'Weakling','Normal Monster',{ownerId:1,instanceId:'weak',faceDown:false,position:'attack'});x.players[2].field.monsters[0]=c(302,'Big','Normal Monster',{ownerId:2,instanceId:'big',faceDown:false,position:'attack',atk:2500});x.players[2].field.monsters[1]=c(61528025,'Banisher of the Light','Effect Monster',{ownerId:2,instanceId:'banisher',faceDown:false,position:'attack'});x.phase='BATTLE';act(x,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(x.players[1].graveyard.some(v=>v.instanceId==='weak'),false);assert.notEqual(x.chain?.context?.kind,'psvMonsterGrave');});
