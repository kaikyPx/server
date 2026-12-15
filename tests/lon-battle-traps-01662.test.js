'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const CARD_LIST=[[69122763,'Deal of Phantom'],[5616412,'Destruction Punch'],[68400115,"The Emperor's Holiday"]];
function c(id,name,type='Normal Monster',options={}) {return {id,name,type,card_type:type,first_tcg_date:'2003-03-01',race:type==='Trap Card'?'Normal':'Warrior',atk:1500,def:1500,level:4,attribute:'EARTH',...options};}
function setup(){
 const mk=id=>Array.from({length:40},(_,i)=>c(id*10000+i,`Deck ${id}-${i}`,'Normal Monster',{ownerId:id,instanceId:`deck-${id}-${i}`}));
 const g=createGame({duelId:1662,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:mk(11),deck2:mk(22)});
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;p.normalSummoned=false;p.graveyard=[];}
 return g;
}
function mon(g,owner,slot,id,name,opts={}){const m=c(id,name,'Normal Monster',{ownerId:owner,instanceId:`m-${owner}-${slot}-${id}`,position:'attack',faceDown:false,hasAttacked:false,summonedThisTurn:false,...opts});g.players[owner].field.monsters[slot]=m;return m;}
function trap(g,owner,slot,id,name,race='Normal'){const x=c(id,name,'Trap Card',{ownerId:owner,instanceId:`t-${owner}-${slot}-${id}`,race,faceDown:true,setTurn:1});g.players[owner].field.spells[slot]=x;return x;}
function ok(g,owner,action){const r=applyAction(g,owner,action);assert.equal(r.ok,true,r.reason);return r;}
function chain(g,owner,slot){const a=ok(g,owner,{type:'CHAIN_ACTIVATE',source:'spell',slot});if(g.chain)ok(g,Number(g.chain.priorityPlayerId),{type:'CHAIN_PASS'});return a;}
test('LON 0.16.62: tres passcodes canonicos registrados, aprovados e elegiveis ao booster, sem alias falsos',()=>{
 for(const [id,name] of CARD_LIST){const x=c(id,name,'Trap Card',{race:name.includes('Holiday')?'Continuous':'Normal'});assert.equal(getEffectDefinition(x)?.ids?.includes(String(id)),true);assert.equal(hasValidatedEffect(x),true,name);assert.equal(isApprovedGameCard(x),true,name);assert.equal(VERIFIED_EFFECT_IDS[name],id);assert.equal(hasValidatedEffect(c(id+1,name,'Trap Card')),false,name);}
 const enabled=CARD_LIST.map(([id,name])=>c(id,'Nome traduzido '+name,'Trap Card',{is_in_game:true}));
 const result=buildLonCandidates([],enabled);for(const [id,name] of CARD_LIST)assert.ok(result.some(row=>row.id===id && row.name===name),name);
});
test('Deal of Phantom: fixa bonus de ataque no numero de monstros no Cemiterio quando resolve, nao recalcula depois',()=>{
 const g=setup();const target=mon(g,22,0,500,'Defensor',{atk:1400});trap(g,11,0,69122763,'Deal of Phantom');
 g.players[11].graveyard=[c(100,'A'),c(101,'B'),c(102,'Magia','Spell Card')];
 ok(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'monster',slot:0,instanceId:target.instanceId}});
 assert.equal(viewFor(g,11).players['22'].field.monsters[0].atk,1600);
 g.players[11].graveyard.push(c(103,'C'));
 assert.equal(viewFor(g,11).players['22'].field.monsters[0].atk,1600);
 g.turn+=1;assert.equal(viewFor(g,11).players['22'].field.monsters[0].atk,1400);
});
test('Deal of Phantom: pode mirar monstro aliado, mas nao um baixado; bonus vale apenas o turno',()=>{
 const g=setup();let a=mon(g,11,0,500,'Aliado',{atk:1100});const b=mon(g,22,0,501,'Baixado',{faceDown:true,position:'defense'});
 trap(g,11,0,69122763,'Deal of Phantom');g.players[11].graveyard=[c(600,'M')];
 const invalid=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'monster',slot:0,instanceId:b.instanceId}});assert.equal(invalid.ok,false);
 ok(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:a.instanceId}});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1200);
});
test("The Emperor's Holiday: suprime bonus de Equipamentos e restaura quando sai do campo",()=>{
 const g=setup();const m=mon(g,11,0,510,'Guerreiro',{atk:1500,def:1000});
 g.players[11].hand=[c(83746708,'Mage Power','Spell Card',{ownerId:11,instanceId:'mage-1662',race:'Equip'})];
 ok(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:m.instanceId}});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2000);
 const holiday=trap(g,22,0,68400115,"The Emperor's Holiday",'Continuous');g.activePlayerId=22;
 ok(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1500);
 g.players[22].field.spells[0]=null;
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2000);
});
test("The Emperor's Holiday: Jinzo suspende a Armadilha, sem a destruir",()=>{
 const g=setup();const m=mon(g,11,0,520,'Guerreiro',{atk:1500});g.players[11].hand=[c(83746708,'Mage Power','Spell Card',{ownerId:11,instanceId:'mage-2',race:'Equip'})];
 ok(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:m.instanceId}});
 const holiday=trap(g,22,0,68400115,"The Emperor's Holiday",'Continuous');g.activePlayerId=22;ok(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1500);
 mon(g,11,1,77585513,'Jinzo',{type:'Effect Monster',race:'Machine'});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,2000);
 g.players[11].field.monsters[1]=null;assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1500);
});
test('Destruction Punch: calcula dano antes de destruir atacante, somente ataque a Defesa com DEF maior',()=>{
 const g=setup();mon(g,11,0,600,'Atacante',{atk:1500,def:500});mon(g,22,0,601,'Defesa',{position:'defense',def:2000});
 trap(g,22,0,5616412,'Destruction Punch');g.activePlayerId=11;g.phase='BATTLE';
 const hp=g.players[11].lifePoints;
 const start=ok(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(start.chainOpened,true);
 chain(g,22,0);
 assert.equal(g.players[11].lifePoints,hp-500,'dano da DEF maior foi aplicado');
 assert.equal(g.players[11].field.monsters[0],null,'ataque destruido depois da batalha');
 assert.equal(g.players[22].field.monsters[0]?.id,601);
});
test('Destruction Punch: nao ativa quando a Defesa e menor ou no ataque direto',()=>{
 const g=setup();mon(g,11,0,600,'Atacante',{atk:2100});mon(g,22,0,601,'Defesa',{position:'defense',def:2000});trap(g,22,0,5616412,'Destruction Punch');
 g.activePlayerId=11;g.phase='BATTLE';
 ok(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 const r=applyAction(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(r.ok,false);
});
test("The Emperor's Holiday: negacao de Snatch Steal devolve controle e reativacao retoma controle, sem destruir Equipamento",()=>{
 const g=setup();const m=mon(g,22,2,710,'Monstro alvo',{atk:1900});
 g.players[11].hand=[c(45986603,'Snatch Steal','Spell Card',{ownerId:11,instanceId:'snatch-1662',race:'Equip'})];
 ok(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'monster',slot:2,instanceId:m.instanceId}});
 assert.ok(g.players[11].field.monsters.some(x=>x?.instanceId===m.instanceId));
 trap(g,22,0,68400115,"The Emperor's Holiday",'Continuous');g.activePlayerId=22;
 ok(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
 assert.ok(g.players[22].field.monsters.some(x=>x?.instanceId===m.instanceId),'monstro deve retornar quando Snatch e negado');
 assert.ok(g.players[11].field.spells.some(x=>x?.id===45986603),'Snatch deve permanecer no campo');
 g.players[22].hand=[c(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:22,instanceId:'mst-1662',race:'Quick-Play'})];
 const holiday=g.players[22].field.spells[0];
 ok(g,22,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'spell',slot:0,instanceId:holiday.instanceId}});
 assert.ok(g.players[11].field.monsters.some(x=>x?.instanceId===m.instanceId),'controle via Snatch deve retornar ao ativador quando negacao acaba');
});
test('Deal of Phantom: duas copias empilham seus bonus na mesma rodada',()=>{
 const g=setup();const m=mon(g,11,0,420,'Alvo',{atk:1400});g.players[11].graveyard=[c(100,'Monstro')];
 trap(g,11,0,69122763,'Deal of Phantom');trap(g,11,1,69122763,'Deal of Phantom');
 for(let slot=0;slot<2;slot++)ok(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot,target:{ownerId:11,zone:'monster',slot:0,instanceId:m.instanceId}});
 assert.equal(viewFor(g,11).players['11'].field.monsters[0].atk,1600);
});
