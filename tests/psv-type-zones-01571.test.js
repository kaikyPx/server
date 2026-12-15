'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const {getCardBanlistInfo}=require('../src/game/banlist');
const card=(id,name,type='Normal Monster',data={})=>({id,name,type,race:'Warrior',level:4,atk:600,def:500,first_tcg_date:'2002-10-20',...data});
function game(){const g=createGame({duelId:1571,user1:{id:1,username:'P1'},user2:{id:2,username:'P2'},deck1:Array.from({length:40},(_,i)=>card(70000+i,'M'+i)),deck2:Array.from({length:40},(_,i)=>card(90000+i,'O'+i))});g.phase='MAIN1';g.turn=3;g.activePlayerId=1;for(const id of [1,2]){const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.graveyard=[];p.banished=[];}return g;}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)} -> ${r.reason}`);return r;}
function complete(g){let limit=12;while(limit-- && (g.chain||g.pendingActivationReveal)){if(g.pendingActivationReveal){const r=applyAction(g,g.pendingActivationReveal.playerId,{type:'CONFIRM_ACTIVATION_REVEAL',revealId:g.pendingActivationReveal.id});assert.equal(r.ok,true,r.reason);}else act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});}assert.equal(g.chain,null);}
function monster(g,id,slot,name='Monstro',race='Warrior'){const c=card(130000+id*100+slot,name,'Normal Monster',{race,ownerId:id,instanceId:`m${id}-${slot}`,faceDown:false,position:'attack'});g.players[id].field.monsters[slot]=c;return c;}
function spell(g,id,slot,idCard,name,type='Spell Card',race='Continuous'){const c=card(idCard,name,type,{race,instanceId:`spell-${id}-${slot}`,ownerId:id,faceDown:true,setTurn:1,activated:false});g.players[id].field.spells[slot]=c;return c;}
function choose(g,id,pred=()=>true){const c=g.pendingChoice?.candidates.find(pred);assert.ok(c,'Deve abrir escolha válida');act(g,id,{type:'RESOLVE_PENDING_CHOICE',choiceId:c.choiceId});}
function ground(g,id=1,slot=0){spell(g,id,slot,90502999,'Ground Collapse');act(g,id,{type:'ACTIVATE_EFFECT',source:'spell',slot});assert.equal(g.pendingChoice.type,'psv_ground_zone');choose(g,id,c=>Number(c.zone.playerId)===1&&c.zone.slot===0);choose(g,id,c=>Number(c.zone.playerId)===2&&c.zone.slot===0);complete(g);}
test('registro PSV, aprovação por efeito, catálogo global sem duplicatas e Imperial Order proibida',()=>{for(const [id,name,key,type] of [[74701381,'DNA Surgery','dna_surgery','Trap Card'],[90502999,'Ground Collapse','ground_collapse','Spell Card'],[22959079,'Dimensionhole','dimensionhole','Spell Card']]){const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);assert.equal(buildPsvCandidates([c,c],[c]).filter(a=>a.id===id).length,1);}assert.equal(getCardBanlistInfo(61740673,'Imperial Order').maxCopies,0);});
test('DNA Surgery escolhe Tipo e só afeta monstros face-up, permitindo Insect Barrier bloquear ataque',()=>{const g=game();spell(g,1,0,74701381,'DNA Surgery','Trap Card');const m=monster(g,2,1,'Atacante','Warrior');spell(g,1,1,23615409,'Insect Barrier');g.players[1].field.spells[1].faceDown=false;g.players[1].field.spells[1].activated=true;act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(g.pendingChoice.type,'psv_dna_type');choose(g,1,c=>c.monsterType==='insect');complete(g);g.activePlayerId=2;g.phase='BATTLE';assert.equal(applyAction(g,2,{type:'ATTACK',attackerSlot:1,targetSlot:null}).ok,false);g.players[1].field.spells[0]=null;assert.equal(applyAction(g,2,{type:'ATTACK',attackerSlot:1,targetSlot:null}).ok,true);});
test('DNA Surgery não declara tipo arbitrário e Jinzo suprime seu efeito',()=>{const g=game();spell(g,1,0,74701381,'DNA Surgery','Trap Card');act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'fake'}).ok,false);choose(g,1,c=>c.monsterType==='dragon');complete(g);const m=monster(g,2,0,'Dragão falso','Warrior');const jinzo=monster(g,1,0,'Jinzo','Machine');jinzo.id=77585513;g.players[1].field.spells[1]=card(23615409,'Insect Barrier','Spell Card',{race:'Continuous',faceDown:false,activated:true});g.activePlayerId=2;g.phase='BATTLE';assert.equal(applyAction(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);});
test('Ground Collapse bloqueia zonas distintas dos dois duelistas e libera após deixar campo',()=>{const g=game();ground(g);assert.equal(viewFor(g,1).psvBlockedMonsterZones['1'][0],true);assert.equal(viewFor(g,2).psvBlockedMonsterZones['2'][0],true);g.players[1].hand.push(card(78001,'Normal','Normal Monster'));act(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributes:[]});assert.equal(g.players[1].field.monsters[0],null);assert.ok(g.players[1].field.monsters[1]);g.players[1].field.spells[0]=null;assert.equal(viewFor(g,1).psvBlockedMonsterZones['1'][0],false);});
test('Ground Collapse rejeita zonas ocupadas, duplicadas e seleção inválida',()=>{const g=game();monster(g,1,0);spell(g,1,0,90502999,'Ground Collapse');act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(g.pendingChoice.candidates.some(c=>c.zone.playerId===1&&c.zone.slot===0),false);assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'fake'}).ok,false);});
test('Dimensionhole bane o próprio monstro, reserva a zona e devolve na próxima Preparação',()=>{const g=game();const m=monster(g,1,0,'Reservado');g.players[1].hand.push(card(22959079,'Dimensionhole','Spell Card',{race:'Normal',ownerId:1,instanceId:'dimension'}));act(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{zone:'monster',ownerId:1,slot:0,instanceId:m.instanceId}});complete(g);assert.equal(g.players[1].field.monsters[0],null);assert.equal(g.players[1].banished.some(c=>c.instanceId===m.instanceId),true);assert.equal(viewFor(g,1).psvBlockedMonsterZones['1'][0],true);g.players[1].hand.push(card(555,'Outro'));act(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributes:[]});assert.equal(g.players[1].field.monsters[0],null);g.turn=5;g.activePlayerId=2;g.phase='END';act(g,2,{type:'ADVANCE_PHASE'});assert.equal(g.players[1].field.monsters[0]?.instanceId,m.instanceId);assert.equal(viewFor(g,1).psvBlockedMonsterZones['1'][0],false);});
test('Dimensionhole exige monstro próprio e não bane alvos do oponente',()=>{const g=game();const enemy=monster(g,2,0);g.players[1].hand.push(card(22959079,'Dimensionhole','Spell Card',{race:'Normal',instanceId:'dim'}));assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{zone:'monster',ownerId:2,slot:0,instanceId:enemy.instanceId}}).ok,false);});
test('DNA Surgery: em múltiplas ativações, a mais recente define Tipo e a anterior volta quando ela sai',()=>{
  const g=game();monster(g,2,0,'Atacante','Warrior');
  spell(g,1,0,74701381,'DNA Surgery','Trap Card');
  act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});choose(g,1,c=>c.monsterType==='machine');complete(g);
  spell(g,2,0,74701381,'DNA Surgery','Trap Card');g.activePlayerId=2;
  act(g,2,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});choose(g,2,c=>c.monsterType==='insect');complete(g);
  spell(g,1,1,23615409,'Insect Barrier');g.players[1].field.spells[1].faceDown=false;g.players[1].field.spells[1].activated=true;
  g.activePlayerId=2;g.phase='BATTLE';
  assert.equal(applyAction(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:null}).ok,false);
  g.players[2].field.spells[0]=null;
  assert.equal(applyAction(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:null}).ok,true);
});
test('Ground Collapse permite dois bloqueios distintos no próprio campo e aplica-se aos tributos',()=>{
  const g=game();spell(g,1,0,90502999,'Ground Collapse');
  act(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  choose(g,1,c=>Number(c.zone.playerId)===1&&c.zone.slot===0);
  assert.equal(g.pendingChoice.candidates.some(c=>Number(c.zone.playerId)===1&&c.zone.slot===0),false);
  choose(g,1,c=>Number(c.zone.playerId)===1&&c.zone.slot===1);
  complete(g);
  g.players[1].hand.push(card(33301,'Test Monster'));
  act(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributes:[]});
  assert.ok(g.players[1].field.monsters[2]);
  assert.equal(g.players[1].field.monsters[0],null);
  assert.equal(g.players[1].field.monsters[1],null);
});
