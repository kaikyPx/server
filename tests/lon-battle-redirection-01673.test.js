'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const SPRITE=8687195,JAMDEF=21558682,JAM=31709826;
let seq=0;
const c=(id,name,type='Normal Monster',props={})=>({id,name,type,card_type:type,level:4,atk:1400,def:900,attribute:'EARTH',race:/trap/i.test(type)?'Continuous':'Warrior',first_tcg_date:'2003-03-01',instanceId:`card-${++seq}`,...props});
function setup(){
 const d=id=>Array.from({length:40},(_,i)=>c(id*10000+i,`Carta ${id}-${i}`));
 const g=createGame({duelId:1673,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:d(1),deck2:d(2)});
 g.turn=5;g.phase='BATTLE';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;
}
function mon(g,owner,slot,id,name,props={}) {const m=c(id,name,'Effect Monster',{ownerId:owner,position:'attack',faceDown:false,hasAttacked:false,...props});g.players[owner].field.monsters[slot]=m;return m;}
function trap(g,owner,slot,id=JAMDEF,props={}) {const x=c(id,'Jam Defender','Trap Card',{ownerId:owner,race:'Continuous',setTurn:2,faceDown:true,...props});g.players[owner].field.spells[slot]=x;return x;}
function act(g,id,type,extra={}){const x=applyAction(g,id,{type,...extra});assert.equal(x.ok,true,`${type} (${id}) ${x.reason}`);return x;}
function chainResolve(g){let n=0;while(g.chain&&n++<30){act(g,g.chain.priorityPlayerId,'CHAIN_PASS');}assert.equal(g.chain,null,'corrente presa');}
function choose(g,id,index=0){const ch=g.pendingChoice;assert.ok(ch,'escolha esperada');return act(g,id,'RESOLVE_PENDING_CHOICE',{choiceId:ch.candidates[index].choiceId});}
test('01673: cadastro, whitelist, IDs canonicos e booster localizado',()=>{
 for(const [id,name,key,type] of [[SPRITE,'Dreamsprite','dreamsprite','Effect Monster'],[JAMDEF,'Jam Defender','jam_defender','Trap Card'],[JAM,'Revival Jam','revival_jam','Effect Monster']]){
  const card=c(id,name,type);assert.equal(getEffectDefinition(card)?.key,key);
  assert.ok(isApprovedGameCard(card));assert.ok(hasValidatedEffect(card));assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.ok(buildLonCandidates([],[{id,name:'Nome Traduzido',is_in_game:true}]).some(x=>x.id===id));
  assert.equal(hasValidatedEffect(c(id+1,name,type)),false,'nao liberar id falsificado');
  assert.equal(hasValidatedEffect(c(id,name,'Spell Card')),false,'nao liberar tipo errado');
 }
});
test('Dreamsprite: obriga o defensor a selecionar outro monstro antes do combate',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2300});mon(g,2,0,SPRITE,'Dreamsprite',{atk:300,def:200});const saved=mon(g,2,1,122,'Outro alvo',{atk:1200});
 const a=act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(a.choicePending,true);assert.equal(g.pendingChoice.type,'lon_dreamsprite_redirect');
 assert.equal(g.pendingChoice.playerId,2);const n=choose(g,2);assert.equal(n.attackRedirected,true);chainResolve(g);
 assert.equal(g.players[2].field.monsters[0]?.id,SPRITE);
 assert.equal(g.players[2].field.monsters[1],null);
 assert.equal(g.players[2].lifePoints,8000-(2300-1200));
});
test('Dreamsprite: carta com a face para baixo também redireciona para outro monstro SET',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2000});const sprite=mon(g,2,0,SPRITE,'Dreamsprite',{position:'defense',faceDown:true});const hidden=mon(g,2,1,123,'Defesa',{position:'defense',faceDown:true,def:2500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(g.pendingChoice?.type,'lon_dreamsprite_redirect');
 choose(g,2);chainResolve(g);assert.equal(sprite.faceDown,true);assert.equal(g.players[2].field.monsters[1]?.faceDown,false);
 assert.equal(g.players[1].lifePoints,7500);
});
test('Dreamsprite: sem outro monstro e sob Skill Drain não redireciona',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2000});mon(g,2,0,SPRITE,'Dreamsprite',{atk:300});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(g.pendingChoice,null);assert.equal(g.players[2].field.monsters[0],null);
 const h=setup();mon(h,1,0,121,'Atacante',{atk:2000});mon(h,2,0,SPRITE,'Dreamsprite',{atk:300});mon(h,2,1,123,'Outro',{atk:1000});
 trap(h,2,2,82732705,{faceDown:false,activated:true});act(h,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(h.pendingChoice,null);
 assert.equal(h.players[2].field.monsters[0],null);assert.notEqual(h.players[2].field.monsters[1],null);
});
test('Dreamsprite: escolha forjada é rejeitada, ataque fica pendente',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2000});mon(g,2,0,SPRITE,'Dreamsprite');mon(g,2,1,122,'Segundo');
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});let r=applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'fake'});assert.equal(r.ok,false);
 r=applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});assert.equal(r.ok,false);
 assert.equal(g.players[2].field.monsters[0]?.id,SPRITE);choose(g,2);
});
test('Jam Defender: só responde a ataque rival dirigido a outro monstro com Revival Jam face-up',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:1800});mon(g,2,0,122,'Alvo',{atk:1000});mon(g,2,1,JAM,'Revival Jam',{atk:1500,def:500});trap(g,2,0);
 const a=act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(a.chainOpened,true);
 const r=act(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0,target:{ownerId:2,zone:'monster',slot:1,instanceId:g.players[2].field.monsters[1].instanceId}});
 chainResolve(g);assert.equal(g.players[2].field.monsters[0]?.id,122);assert.equal(g.players[2].field.monsters[1],null);
 assert.equal(g.players[2].field.spells[0]?.id,JAMDEF,'armadilha continua permanece no campo');
 assert.equal(g.pendingChoice?.type,'lon_revival_jam_cost');
});
test('Jam Defender: não permite escolher monstro diferente de Revival Jam nem alvo externo',()=>{
 const g=setup();mon(g,1,0,121,'Ataque');mon(g,2,0,122,'Alvo');mon(g,2,1,JAM,'Revival Jam');mon(g,2,2,124,'Falso');trap(g,2,0);
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});
 const r=applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:2,zone:'monster',slot:2,instanceId:g.players[2].field.monsters[2].instanceId}});
 assert.equal(r.ok,false);assert.equal(g.players[2].field.spells[0]?.faceDown,true);
});
test('Jam Defender: não responde a ataque direto, sem Revival Jam ou com Jam oculto',()=>{
 for(const mode of ['direct','absent','hidden']){
  const g=setup();mon(g,1,0,121,'Atacante',{atk:2000});trap(g,2,0);
  if(mode!=='direct')mon(g,2,0,123,'Alvo');
  if(mode==='hidden')mon(g,2,1,JAM,'Revival Jam',{faceDown:true,position:'defense'});
  if(mode==='direct')act(g,1,'ATTACK',{attackerSlot:0,targetSlot:null});
  else act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});
  assert.equal(g.chain,null,`nao deve abrir chain para ${mode}`);
 }
});
test('Jam Defender: Jinzo bloqueia ativação mesmo com Revival Jam',()=>{
 const g=setup();mon(g,1,0,77585513,'Jinzo',{atk:2400});mon(g,2,0,122,'Alvo');mon(g,2,1,JAM,'Revival Jam');trap(g,2,0);
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(g.players[2].field.spells[0]?.faceDown,true);
});
test('Revival Jam: ao ser destruído por batalha, oferece custo opcional e cobra apenas após escolha',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(g.pendingChoice?.type,'lon_revival_jam_cost');
 assert.equal(g.players[2].lifePoints,8000);choose(g,2);assert.equal(g.players[2].lifePoints,7000);
 assert.equal(g.players[2].graveyard.find(x=>x.id===JAM)?.lonRevivalJamDueTurn,6);
});
test('Revival Jam: após pagar, retorna na próxima Preparação própria em Defesa',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});choose(g,2);
 act(g,1,'SELECT_PHASE',{phase:'END'});
 assert.equal(g.activePlayerId,2);assert.equal(g.players[2].field.monsters.filter(x=>x?.id===JAM).length,1);
 assert.equal(g.players[2].field.monsters.find(x=>x?.id===JAM).position,'defense');
 assert.equal(g.players[2].lifePoints,7000);
 assert.equal(g.players[2].graveyard.some(x=>x.id===JAM),false);
});
test('Revival Jam: recusa não paga nem cria retorno',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});act(g,2,'RESOLVE_PENDING_CHOICE',{decline:true});
 assert.equal(g.players[2].lifePoints,8000);act(g,1,'SELECT_PHASE',{phase:'END'});
 assert.equal(g.players[2].field.monsters.some(x=>x?.id===JAM),false);
});
test('Revival Jam: Jowgen impede retorno mas não devolve custo pago',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});choose(g,2);
 mon(g,1,2,41855169,'Jowgen the Spiritualist',{atk:200});
 act(g,1,'SELECT_PHASE',{phase:'END'});
 assert.equal(g.players[2].field.monsters.some(x=>x?.id===JAM),false);
 assert.ok(g.players[2].graveyard.some(x=>x.id===JAM));assert.equal(g.players[2].lifePoints,7000);
});
test('Revival Jam: caso enviado por efeito/tributo não deve abrir opção de retorno',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 // Destroy without combat using Raigeki in MAIN1
 g.phase='MAIN1';g.activePlayerId=1;
 g.players[1].hand=[c(12580477,'Raigeki','Spell Card',{ownerId:1})];
 act(g,1,'ACTIVATE_EFFECT',{source:'hand',handIndex:0});chainResolve(g);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[2].graveyard.some(x=>x.id===JAM),true);
});
test('Revival Jam: pagamento falso ou sem PV é rejeitado',()=>{
 const g=setup();mon(g,1,0,121,'Atacante',{atk:2500});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});const pc=g.pendingChoice;
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'falso'}).ok,false);
 g.players[2].lifePoints=1000;
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:pc.candidates[0].choiceId}).ok,false);
 assert.equal(g.players[2].lifePoints,1000);
});
test('Jam Defender: carta contínua face-up pode redirecionar outro ataque no mesmo turno',()=>{
 const g=setup();mon(g,1,0,201,'Primeiro atacante',{atk:100,def:100});mon(g,1,1,202,'Segundo atacante',{atk:100,def:100});
 mon(g,2,0,203,'Alvo',{position:'defense',def:3000});mon(g,2,1,JAM,'Revival Jam',{position:'defense',def:2000});trap(g,2,0);
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});act(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0,
  target:{ownerId:2,zone:'monster',slot:1,instanceId:g.players[2].field.monsters[1].instanceId}});chainResolve(g);
 assert.equal(g.players[2].field.spells[0]?.faceDown,false);assert.equal(g.players[2].field.monsters[1]?.id,JAM);
 const a=act(g,1,'ATTACK',{attackerSlot:1,targetSlot:0});assert.equal(a.chainOpened,true);
 act(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0,target:{ownerId:2,zone:'monster',slot:1,
  instanceId:g.players[2].field.monsters[1].instanceId}});chainResolve(g);
 assert.equal(g.players[2].field.monsters[1]?.id,JAM);
 assert.equal(g.players[2].field.monsters[0]?.id,203);
});
test('Dreamsprite + Jam Defender: alvo redirecionado pelo defensor pode ser novamente desviado para Revival Jam',()=>{
 const g=setup();mon(g,1,0,201,'Atacante',{atk:2300});mon(g,2,0,SPRITE,'Dreamsprite',{atk:300});
 mon(g,2,1,203,'Segundo alvo',{atk:500});mon(g,2,2,JAM,'Revival Jam',{position:'defense',def:500});trap(g,2,0);
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});assert.equal(g.pendingChoice?.type,'lon_dreamsprite_redirect');
 const ch=g.pendingChoice.candidates.find(x=>x.ref.slot===1);act(g,2,'RESOLVE_PENDING_CHOICE',{choiceId:ch.choiceId});
 assert.equal(g.chain?.context?.targetSlot,1);
 act(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0,target:{ownerId:2,zone:'monster',slot:2,
  instanceId:g.players[2].field.monsters[2].instanceId}});chainResolve(g);
 assert.equal(g.players[2].field.monsters[0]?.id,SPRITE);
 assert.equal(g.players[2].field.monsters[1]?.id,203);
 assert.equal(g.players[2].field.monsters[2],null);
 assert.equal(g.pendingChoice?.type,'lon_revival_jam_cost');
});
test('Revival Jam: copia que sai do Cemiterio não retorna artificialmente na Preparação',()=>{
 const g=setup();mon(g,1,0,201,'Atacante',{atk:2300});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});choose(g,2);
 const [removed]=g.players[2].graveyard.splice(g.players[2].graveyard.findIndex(x=>x.id===JAM),1);
 g.players[2].banished.push(removed);
 act(g,1,'SELECT_PHASE',{phase:'END'});
 assert.equal(g.players[2].field.monsters.some(x=>x?.id===JAM),false);
 assert.equal(g.players[2].lifePoints,7000);
});
test('Revival Jam: zona de Monstros cheia impede retorno, custo permanece pago',()=>{
 const g=setup();mon(g,1,0,201,'Atacante',{atk:2300});mon(g,2,0,JAM,'Revival Jam',{position:'defense',def:500});
 act(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});choose(g,2);
 for(let i=0;i<5;i++) mon(g,2,i,300+i,'Ocupado');
 act(g,1,'SELECT_PHASE',{phase:'END'});
 assert.equal(g.players[2].field.monsters.some(x=>x?.id===JAM),false);
 assert.equal(g.players[2].graveyard.find(x=>x.id===JAM)?.lonRevivalJamDueTurn,undefined);
 assert.equal(g.players[2].lifePoints,7000);
});
