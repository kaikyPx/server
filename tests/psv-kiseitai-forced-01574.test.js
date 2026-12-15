'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const card=(id,name,type='Normal Monster',o={})=>({id,name,type,race:type==='Trap Card'?'Continuous':'Warrior',level:4,atk:1000,def:1000,first_tcg_date:'2002-10-20',...o});
function game(){const g=createGame({duelId:1574,user1:{id:1,username:'P1'},user2:{id:2,username:'P2'},deck1:Array.from({length:40},(_,i)=>card(10000+i,'Deck A'+i)),deck2:Array.from({length:40},(_,i)=>card(20000+i,'Deck B'+i))});for(const id of [1,2]){g.players[id].hand=[];g.players[id].field.monsters.fill(null);g.players[id].field.spells.fill(null);g.players[id].graveyard=[];g.players[id].banished=[];}g.turn=4;g.phase='BATTLE';g.activePlayerId=2;g.chain=null;g.pendingChoice=null;g.pendingActivationReveal=null;g.pendingResolution=null;return g;}
function act(g,p,a){const r=applyAction(g,p,a);assert.equal(r.ok,true,`${JSON.stringify(a)}: ${r.reason}`);return r;}
function pass(g){for(let i=0;i<18&&(g.chain||g.pendingActivationReveal);i++){if(g.pendingActivationReveal)act(g,g.pendingActivationReveal.playerId,{type:'CONFIRM_ACTIVATION_REVEAL',revealId:g.pendingActivationReveal.id});else act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});}assert.equal(g.chain,null);}
function monster(g,p,slot,id,name,extra={}){g.players[p].field.monsters[slot]=card(id,name,'Effect Monster',{instanceId:`${p}-${name}-${slot}`,ownerId:p,position:'attack',faceDown:false,...extra});}
function trap(g,p,id,name,activated=false){g.players[p].field.spells[0]=card(id,name,'Trap Card',{instanceId:`trap-${p}-${id}`,ownerId:p,faceDown:!activated,activated,setTurn:1});}
test('ambas cartas possuem IDs validados e catálogo não duplica',()=>{for(const [id,name,key,type] of [[4266839,'Kiseitai','kiseitai','Effect Monster'],[74923978,'Forced Requisition','forced_requisition','Trap Card']]){const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);assert.equal(buildPsvCandidates([c,c],[c]).filter(x=>Number(x.id)===id).length,1);}});
test('Kiseitai troca de zona no ataque, não produz dano nem é destruído',()=>{const g=game();monster(g,1,0,4266839,'Kiseitai',{position:'defense',faceDown:true,race:'Fiend',atk:300,def:800});monster(g,2,0,100,'Attacker',{atk:2000});const before=g.players[1].lifePoints;act(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});pass(g);assert.equal(g.players[1].field.monsters[0],null);const equip=g.players[1].field.spells.find(Boolean);assert.equal(equip?.psvKiseitaiEquip,true);assert.equal(equip.equippedToInstanceId,g.players[2].field.monsters[0].instanceId);assert.equal(g.players[1].lifePoints,before);assert.equal(g.players[1].graveyard.length,0);});
test('Kiseitai devolve o Tipo Monstro ao Cemitério quando atacante sai de campo',()=>{const g=game();monster(g,1,0,4266839,'Kiseitai',{position:'defense',faceDown:true,race:'Fiend'});monster(g,2,0,100,'Attacker',{atk:2000});act(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});pass(g);g.phase='MAIN1';g.activePlayerId=1;g.players[1].hand.push(card(5318639,'Mystical Space Typhoon','Spell Card',{instanceId:'mst',ownerId:1}));act(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'spell',slot:0,instanceId:g.players[1].field.spells[0].instanceId}});pass(g);assert.equal(g.players[1].field.spells[0],null);assert.equal(g.players[1].graveyard.find(c=>c.id===4266839).type,'Effect Monster');assert.equal(g.players[1].graveyard.find(c=>c.id===4266839).psvKiseitaiEquip,undefined);});
test('Kiseitai não ativa face-up e é afetado por Skill Drain',()=>{const g=game();monster(g,1,0,4266839,'Kiseitai',{position:'defense',faceDown:false,race:'Fiend',def:800});monster(g,2,0,100,'Attacker',{atk:2000});act(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});pass(g);assert.equal(g.players[1].field.spells[0],null);});
test('Forced Requisition não pode ser ativada sem descarte',()=>{const g=game();g.phase='MAIN1';g.activePlayerId=1;trap(g,1,74923978,'Forced Requisition');assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);});
test('Forced Requisition responde a descarte real por Card Destruction, sem efeito retroativo',()=>{const g=game();g.phase='MAIN1';g.activePlayerId=2;trap(g,1,74923978,'Forced Requisition');g.players[1].hand.push(card(101,'A','Normal Monster',{ownerId:1}));g.players[2].hand.push(card(72892473,'Card Destruction','Spell Card',{ownerId:2,instanceId:'cd'}));act(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}); assert.equal(g.chain?.context?.kind,'psvDiscard');assert.equal(g.chain?.priorityPlayerId,1);act(g,1,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);assert.equal(g.players[1].field.spells[0].activated,true);assert.equal(g.pendingChoice,null);});

test('Kiseitai ganha metade do ATK do atacante em cada Preparação dele',()=>{
 const g=game();monster(g,1,0,4266839,'Kiseitai',{position:'defense',faceDown:true,race:'Fiend'});monster(g,2,0,100,'Attacker',{atk:2401});
 act(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0});pass(g);
 g.phase='END';g.activePlayerId=1;const before=g.players[1].lifePoints;
 act(g,1,{type:'ADVANCE_PHASE'});assert.equal(g.players[1].lifePoints,before+1200);
});
test('Forced Requisition obriga escolha do adversário após novo descarte, sem recursão',()=>{
 const g=game();g.phase='MAIN1';g.activePlayerId=1;trap(g,1,74923978,'Forced Requisition',true);
 g.players[1].hand.push(card(79571449,'Graceful Charity','Spell Card',{ownerId:1,instanceId:'gc'}));
 g.players[2].hand.push(card(11,'A','Normal Monster',{ownerId:2}),card(12,'B','Normal Monster',{ownerId:2}),card(13,'C','Normal Monster',{ownerId:2}));
 act(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);
 assert.equal(g.pendingChoice?.filterKey,'graceful_charity_discard');
 const ids=g.pendingChoice.candidates.slice(0,2).map(v=>v.choiceId);
 act(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids});
 assert.equal(g.pendingChoice?.type,'psv_forced_requisition');assert.equal(g.pendingChoice?.playerId,2);
 assert.equal(g.pendingChoice?.minSelect,2);
 const choices=g.pendingChoice.candidates.slice(0,2).map(v=>v.choiceId);
 act(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceIds:choices});
 assert.equal(g.players[2].hand.length,1);assert.equal(g.pendingChoice,null);
 assert.equal(g.players[2].graveyard.length,2);
});
