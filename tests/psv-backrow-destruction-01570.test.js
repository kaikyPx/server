'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { getCardBanlistInfo } = require('../src/game/banlist');
const { PSV_ROWS, buildPsvCandidates } = require('../src/game/pharaohs-servant');
const c=(id,name,type='Spell Card',race='Normal')=>({id,name,type,card_type:type,race,level:4,atk:1000,def:1000,first_tcg_date:'2002-10-20'});
const gust=()=>c(73079365,'Gust','Trap Card');
const snow=()=>c(473469,'Driving Snow','Trap Card');
const mst=()=>c(5318639,'Mystical Space Typhoon','Spell Card','Quick-Play');
const storm=()=>c(19613556,'Heavy Storm','Spell Card');
const filler=(name='Spell alvo')=>c(190092,name);
function game(){const g=createGame({duelId:1570,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>c(601+i,'A'+i,'Normal Monster')),deck2:Array.from({length:40},(_,i)=>c(801+i,'B'+i,'Normal Monster'))});for(const p of Object.values(g.players)){p.hand=[];p.field.spells.fill(null);p.field.monsters.fill(null);p.graveyard=[];}g.activePlayerId=11;g.phase='MAIN1';g.turn=3;return g;}
function set(g,id,slot,card){g.players[id].field.spells[slot]={...card,ownerId:id,instanceId:`${id}-s${slot}`,faceDown:true,setTurn:1};}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true, `${JSON.stringify(a)}: ${r.reason}`);return r;}
function pass(g){for(let i=0;g.chain&&i<8;i++)act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function destroyWithMst(g, victim=22, slot=1, owner=11){g.players[owner].hand=[mst()];act(g,owner,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:victim,zone:'spell',slot}});if(g.chain&&g.chain.context.kind==='effect')pass(g);}
test('Gust e Driving Snow usam IDs oficiais e constam uma vez no pool PSV',()=>{
 assert.equal(PSV_ROWS.length,105);
 for(const [card,key] of [[gust(),'gust'],[snow(),'driving_snow']]){
  assert.equal(getEffectDefinition(card)?.key,key);assert.equal(isApprovedGameCard(card),true);assert.equal(hasValidatedEffect(card),true);
  assert.equal(buildPsvCandidates([card,card],[card]).filter(x=>Number(x.id)===card.id).length,1);
 }
 assert.equal(getCardBanlistInfo(61740673,'Imperial Order').maxCopies,0);
});
test('Gust abre janela apenas após Magia destruída pelo efeito rival e destrói alvo escolhido',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,filler());set(g,11,0,filler('Alvo de Gust'));
 destroyWithMst(g);
 assert.equal(g.players[22].field.spells[1],null);assert.equal(g.chain?.context.kind,'backrowDestroyed');
 assert.equal(g.chain?.context.destroyedKind,'spell');assert.equal(g.chain?.priorityPlayerId,22);
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:11,zone:'spell',slot:0}});
 pass(g);
 assert.equal(g.players[11].field.spells[0],null);
 assert.ok(g.players[22].graveyard.some(card=>card.id===73079365));
});
test('Driving Snow responde à destruição rival de Armadilha e pode destruir Magia de Campo',()=>{
 const g=game();set(g,22,0,snow());set(g,22,1,c(447,'Armadilha-alvo','Trap Card'));
 g.players[11].field.fieldSpell={...c(59197169,'Yami','Spell Card','Field'),ownerId:11,instanceId:'campo',faceDown:false,activated:true};
 destroyWithMst(g);
 assert.equal(g.chain?.context.destroyedKind,'trap');
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:11,zone:'fieldSpell'}});pass(g);
 assert.equal(g.players[11].field.fieldSpell,null);
});
test('Armadilhas não ativam em MAIN1 sem evento de destruição ou com evento da classe errada',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,snow());
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:1}).ok,false);
 set(g,22,2,c(447,'Alvo','Trap Card'));destroyWithMst(g,22,2);
 assert.equal(g.chain?.context.destroyedKind,'trap');
 assert.equal(applyAction(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:22,zone:'spell',slot:1}}).ok,false);
});
test('Destruir Magia própria por efeito próprio não dispara Gust',()=>{
 const g=game();set(g,11,0,gust());set(g,11,1,filler());destroyWithMst(g,11,1);
 assert.equal(g.chain,null);assert.ok(g.players[11].field.spells[0]);
});
test('Heavy Storm destrói as Armadilhas antes de qualquer resposta tardia',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,snow());set(g,22,2,filler());
 g.players[11].hand=[storm()];act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);
 assert.equal(g.chain,null);assert.equal(g.players[22].field.spells[0],null);assert.equal(g.players[22].field.spells[1],null);
});
test('Banisher of the Light impede o gatilho quando a carta vai banida em vez do Cemitério',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,filler());
 g.players[11].field.monsters[0]={...c(61528025,'Banisher of the Light','Effect Monster','Fairy'),ownerId:11,instanceId:'banisher',faceDown:false,position:'attack'};
 destroyWithMst(g);
 assert.equal(g.chain,null);assert.ok(g.players[22].banished.some(card=>card.id===190092));
});
test('Destruição de Armadilha não permite usar Gust mesmo que ele esteja colocado',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,c(447,'Armadilha','Trap Card'));
 destroyWithMst(g);
 assert.equal(g.chain,null);assert.ok(g.players[22].field.spells[0]);
});
test('Gust não reage se estiver colocada no mesmo turno do gatilho',()=>{
 const g=game();set(g,22,0,gust());set(g,22,1,filler());g.players[22].field.spells[0].setTurn=3;
 destroyWithMst(g);
 assert.equal(g.chain,null);assert.ok(g.players[22].field.spells[0]);
});
test('Uma Magia de Campo destruída por Dust Tornado também habilita Gust',()=>{
 const g=game();set(g,22,0,gust());set(g,11,0,c(60082869,'Dust Tornado','Trap Card'));
 g.players[22].field.fieldSpell={...c(59197169,'Yami','Spell Card','Field'),ownerId:22,instanceId:'22-campo',faceDown:false,activated:true};
 g.players[11].field.spells[1]={...filler('Alvo Gust'),ownerId:11,instanceId:'11-s1',faceDown:true,setTurn:1};
 act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'fieldSpell'}});
 if(g.chain?.context.kind==='effect')pass(g);
 assert.equal(g.chain?.context.kind,'backrowDestroyed');assert.equal(g.chain?.context.destroyedKind,'spell');
});
