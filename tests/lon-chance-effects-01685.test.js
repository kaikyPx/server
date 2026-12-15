'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createGame,applyAction} = require('../src/game/duel.engine');
const {getEffectDefinition} = require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard} = require('../src/game/card-eligibility');
const {CURATED_CARD_IDS} = require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates} = require('../src/game/labyrinth-of-nightmare');
const FAIRY=21598948, CHOSEN=21888494;
let serial=0;
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,level:4,atk:1200,def:900,race:'Warrior',attribute:'EARTH',
 first_tcg_date:'2003-03-01',instanceId:`lon85-${++serial}`,ownerId:1,...extra});
function setup(){
 const deck=id=>Array.from({length:42},(_,i)=>c(id*10000+i,`Reserva ${id}/${i}`,'Normal Monster',{ownerId:id}));
 const game=createGame({duelId:1685,user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:deck(1),deck2:deck(2)});
 game.turn=5;game.phase='MAIN1';game.activePlayerId=1;
 for(const p of Object.values(game.players)){p.hand=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return game;
}
function act(g,player,type,more={}){const r=applyAction(g,player,{type,...more});assert.equal(r.ok,true,`${type}: ${r.reason}`);return r;}
function choice(g,player,idx=0){assert.ok(g.pendingChoice,'esperando janela de escolha');return act(g,player,'RESOLVE_PENDING_CHOICE',{choiceId:g.pendingChoice.candidates[idx].choiceId});}
function mon(g,p,slot,id=111,name='Monstro',extra={}){const card=c(id,name,'Normal Monster',{ownerId:p,faceDown:false,position:'attack',hasAttacked:false,...extra});g.players[p].field.monsters[slot]=card;return card;}
function box(g,p,slot=0,extra={}){const card=c(FAIRY,'Fairy Box','Trap Card',{ownerId:p,race:'Continuous',faceDown:false,activated:true,setTurn:3,...extra});g.players[p].field.spells[slot]=card;return card;}
function startAttack(g,slot=0,targetSlot=0){g.phase='BATTLE';g.activePlayerId=1;return act(g,1,'ATTACK',{attackerSlot:slot,targetSlot});}
function chosenHand(g){const p=g.players[1];p.hand=[c(CHOSEN,'Chosen One','Spell Card',{ownerId:1}),
 c(601,'O Monstro','Normal Monster',{ownerId:1,atk:1900,def:1300}),
 c(602,'Magia','Spell Card',{ownerId:1}),c(603,'Armadilha','Trap Card',{ownerId:1})];return p;}
function chosenWizard(g,position='attack'){
 act(g,1,'ACTIVATE_EFFECT',{source:'hand',handIndex:0});assert.equal(g.pendingChoice.type,'effect_multi_choice');
 assert.equal(g.pendingChoice.filterKey,'lon_chosen_monster');
 act(g,1,'RESOLVE_PENDING_CHOICE',{choiceIds:[g.pendingChoice.candidates[0].choiceId]});
 assert.equal(g.pendingChoice.filterKey,'lon_chosen_spells');
 act(g,1,'RESOLVE_PENDING_CHOICE',{choiceIds:g.pendingChoice.candidates.map(x=>x.choiceId)});
 assert.equal(g.pendingChoice.type,'lon_chosen_one_position');
 const picked=g.pendingChoice.candidates.find(x=>x.option===position);
 return act(g,1,'RESOLVE_PENDING_CHOICE',{choiceId:picked.choiceId});
}
function rng(value,run){const old=Math.random;Math.random=()=>value;try{return run();}finally{Math.random=old;}}

test('01685: Fairy Box e Chosen One cadastradas com ID oficial, whitelist e booster LON',()=>{
 for(const [id,name,key,type] of [[FAIRY,'Fairy Box','fairy_box','Trap Card'],[CHOSEN,'Chosen One','chosen_one','Spell Card']]){
  const card=c(id,name,type);assert.equal(getEffectDefinition(card)?.key,key);assert.equal(hasValidatedEffect(card),true);
  assert.equal(isApprovedGameCard(card),true);assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(hasValidatedEffect(c(id+1,name,type)),false);assert.equal(isApprovedGameCard(c(id,name,'Effect Monster')),false);
  assert.ok(buildLonCandidates([],[{id,name:'Nome localizado',is_in_game:true}]).some(item=>item.id===id));
 }
});

test('Fairy Box: ao ser atacado o controlador declara Cara ou Coroa antes do calculo',()=>{
 const g=setup();mon(g,1,0,111,'Atacante',{atk:2500});mon(g,2,0,222,'Defesa',{position:'defense',def:1000});box(g,2);
 startAttack(g);assert.equal(g.pendingChoice?.type,'lon_fairy_box_coin');assert.equal(g.pendingChoice.playerId,2);
 assert.deepEqual(g.pendingChoice.candidates.map(x=>x.option),['heads','tails']);
 assert.equal(g.players[1].lifePoints,8000);assert.ok(g.players[2].field.monsters[0]);
});
test('Fairy Box: acerto na moeda zera ATK do atacante e defesa revida com dano',()=>{
 const g=setup();const attacker=mon(g,1,0,111,'Atacante',{atk:2500});mon(g,2,0,222,'Defesa',{position:'defense',def:1000});box(g,2);
 rng(.05,()=>{startAttack(g);choice(g,2,0);});
 assert.equal(attacker.lonFairyBoxZeroTurn,5);assert.equal(g.players[1].lifePoints,7000);
 assert.equal(g.players[2].field.monsters[0]?.id,222);assert.equal(g.pendingChoice,null);
 assert.ok(g.log.some(x=>x.message?.includes('Fairy Box:')&&x.message.includes('resultado Cara')));
});
test('Fairy Box: erro na moeda preserva ATK e permite destruir defesa adversaria',()=>{
 const g=setup();const attacker=mon(g,1,0,111,'Atacante',{atk:2500});mon(g,2,0,222,'Defesa',{position:'defense',def:1000});box(g,2);
 rng(.99,()=>{startAttack(g);choice(g,2,0);});
 assert.equal(attacker.lonFairyBoxZeroTurn,undefined);assert.equal(g.players[1].lifePoints,8000);
 assert.equal(g.players[2].field.monsters[0],null);
});
test('Fairy Box: ataque direto com moeda certa causa zero dano',()=>{
 const g=setup();mon(g,1,0,111,'Atacante',{atk:2500});box(g,2);
 rng(.2,()=>{startAttack(g,0,null);choice(g,2,0);});
 assert.equal(g.players[2].lifePoints,8000);
});
test('Fairy Box: moedas independentes com duas copias, uma erra e a outra acerta',()=>{
 const g=setup();mon(g,1,0,111,'Atacante',{atk:2500});box(g,2,0);box(g,2,1);
 const real=Math.random;let i=0;Math.random=()=>[.99,.01][i++];
 try{startAttack(g,0,null);assert.equal(g.pendingChoice.type,'lon_fairy_box_coin');choice(g,2,0);
 assert.equal(g.pendingChoice.type,'lon_fairy_box_coin');choice(g,2,0);}finally{Math.random=real;}
 assert.equal(g.players[2].lifePoints,8000);assert.equal(i,2);assert.equal(g.pendingChoice,null);
});
test('Fairy Box: Jinzo nega moeda e nao abre janela',()=>{
 const g=setup();mon(g,1,0,111,'Atacante',{atk:2500});box(g,2);mon(g,2,1,77585513,'Jinzo',{atk:2400});
 startAttack(g,0,1);assert.equal(g.pendingChoice,null);assert.equal(g.players[2].lifePoints,7900);
});
test('Fairy Box: escolha inexistente ou jogador errado nao altera o ataque',()=>{
 const g=setup();mon(g,1,0,111,'Atacante',{atk:2500});box(g,2);startAttack(g,0,null);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'fake'}).ok,false);
 assert.equal(g.players[2].lifePoints,8000);assert.equal(g.pendingChoice.type,'lon_fairy_box_coin');
});
test('Fairy Box: manutencao oferece pagar 500 PV ou destruir na propria Preparacao',()=>{
 const g=setup();box(g,1);g.activePlayerId=2;g.phase='END';
 act(g,2,'END_TURN');assert.equal(g.pendingChoice?.type,'lon_fairy_box_upkeep');
 assert.equal(g.pendingChoice.playerId,1);assert.deepEqual(g.pendingChoice.candidates.map(x=>x.option),['pay','destroy']);
 choice(g,1,0);assert.equal(g.players[1].lifePoints,7500);assert.equal(g.players[1].field.spells[0]?.id,FAIRY);
});
test('Fairy Box: recusar manutencao destrói a carta sem cobrar PV',()=>{
 const g=setup();box(g,1);g.activePlayerId=2;g.phase='END';act(g,2,'END_TURN');choice(g,1,1);
 assert.equal(g.players[1].lifePoints,8000);assert.equal(g.players[1].field.spells[0],null);
});
test('Fairy Box: 500 PV ou menos impede pagamento, mas permite destruir',()=>{
 const g=setup();box(g,1);g.players[1].lifePoints=500;g.activePlayerId=2;g.phase='END';act(g,2,'END_TURN');
 assert.deepEqual(g.pendingChoice.candidates.map(x=>x.option),['destroy']);choice(g,1,0);
 assert.equal(g.players[1].lifePoints,500);assert.equal(g.players[1].field.spells[0],null);
});
test('Fairy Box: cada copia exige manutencao, uma por vez',()=>{
 const g=setup();box(g,1,0);box(g,1,1);g.activePlayerId=2;g.phase='END';act(g,2,'END_TURN');
 assert.equal(g.pendingChoice.type,'lon_fairy_box_upkeep');choice(g,1,0);
 assert.equal(g.pendingChoice.type,'lon_fairy_box_upkeep');choice(g,1,1);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[1].lifePoints,7500);
 assert.equal(g.players[1].field.spells.filter(x=>x?.id===FAIRY).length,1);
});
test('Fairy Box: efeito de Preparacao nao dispara com carta baixada, Jinzo ou pulo de fase',()=>{
 for(const mode of ['set','jinzo','skipped']){
  const g=setup();box(g,1,0,{faceDown:mode==='set',activated:mode!=='set'});
  if(mode==='jinzo')mon(g,2,1,77585513,'Jinzo');
  if(mode==='skipped')g.players[1].psvSkipNextStandby=true;
  g.activePlayerId=2;g.phase='END';act(g,2,'END_TURN');
  assert.notEqual(g.pendingChoice?.type,'lon_fairy_box_upkeep',mode);
  assert.equal(g.players[1].lifePoints,8000);
 }
});

test('Chosen One: exige selecionar monstro e duas Magias/Armadilhas da mao',()=>{
 const g=setup();const p=chosenHand(g);const r=act(g,1,'ACTIVATE_EFFECT',{source:'hand',handIndex:0});
 assert.equal(r.choicePending,true);assert.equal(g.pendingChoice.filterKey,'lon_chosen_monster');
 assert.equal(p.hand.length,4);assert.equal(p.graveyard.length,0);
 act(g,1,'RESOLVE_PENDING_CHOICE',{choiceIds:[g.pendingChoice.candidates[0].choiceId]});
 assert.equal(g.pendingChoice.filterKey,'lon_chosen_spells');
 assert.equal(g.pendingChoice.minSelect,2);assert.equal(g.pendingChoice.maxSelect,2);
 assert.equal(g.pendingChoice.candidates.length,2);
});
test('Chosen One: acerto de 1 em 3 Invoca monstro em Ataque e envia outras duas ao Cemiterio',()=>{
 const g=setup();const p=chosenHand(g);rng(.01,()=>chosenWizard(g,'attack'));
 assert.equal(g.pendingChoice,null);assert.equal(p.field.monsters.find(Boolean)?.id,601);
 assert.equal(p.field.monsters.find(Boolean)?.position,'attack');
 assert.equal(p.hand.length,0);assert.ok(p.graveyard.some(x=>x.id===CHOSEN));
 assert.equal(p.graveyard.filter(x=>[602,603].includes(x.id)).length,2);
});
test('Chosen One: pode Invocar Monstro sorteado em Defesa face-up',()=>{
 const g=setup();chosenHand(g);rng(.01,()=>chosenWizard(g,'defense'));
 assert.equal(g.players[1].field.monsters.find(Boolean)?.position,'defense');
 assert.equal(g.players[1].field.monsters.find(Boolean)?.faceDown,false);
});
test('Chosen One: falha de 2 em 3 manda as tres cartas ao Cemiterio e nao Invoca',()=>{
 for(const chance of [.4,.9]){
  const g=setup();const p=chosenHand(g);rng(chance,()=>chosenWizard(g,'attack'));
  assert.equal(p.field.monsters.some(Boolean),false);assert.equal(p.hand.length,0);
  assert.equal(p.graveyard.filter(x=>[601,602,603].includes(x.id)).length,3);
 }
});
test('Chosen One: material insuficiente bloqueia ativacao sem consumir a Magia',()=>{
 const g=setup();const p=chosenHand(g);p.hand.pop();const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,false);assert.equal(p.hand.length,3);assert.equal(g.pendingChoice,null);
});
test('Chosen One: nao permite Monstro de Ritual como material principal',()=>{
 const g=setup();const p=chosenHand(g);p.hand[1]=c(49064413,'The Masked Beast','Ritual Monster',{ownerId:1,level:8});
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,false);assert.equal(p.hand.length,4);
});
test('Chosen One: nao permite forjar referencias ou selecionar cartas repetidas',()=>{
 const g=setup();const p=chosenHand(g);const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
  lonChosenOneRefs:[{ownerId:1,zone:'hand',index:1,instanceId:p.hand[1].instanceId},
   {ownerId:1,zone:'hand',index:2,instanceId:p.hand[2].instanceId},
   {ownerId:1,zone:'hand',index:2,instanceId:p.hand[2].instanceId}],lonChosenOnePosition:'attack'});
 assert.equal(r.ok,false);assert.equal(p.hand.length,4);assert.equal(g.pendingChoice,null);
});
test('Chosen One: Jam Breeding Machine impede o sorteio antes de consumir cartas',()=>{
 const g=setup();const p=chosenHand(g);p.field.spells[0]=c(21770260,'Jam Breeding Machine','Spell Card',{ownerId:1,activated:true,faceDown:false});
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,false);assert.equal(p.hand.length,4);assert.equal(g.pendingChoice,null);
});
test('Chosen One: escolhas nao podem ser feitas pelo oponente',()=>{
 const g=setup();chosenHand(g);act(g,1,'ACTIVATE_EFFECT',{source:'hand',handIndex:0});
 const pick=g.pendingChoice.candidates[0].choiceId;
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[pick]}).ok,false);
 assert.equal(g.pendingChoice.filterKey,'lon_chosen_monster');
});
