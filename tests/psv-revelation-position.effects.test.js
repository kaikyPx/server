'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const card = (id,name,type='Normal Monster',fields={}) => ({id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:4,atk:1600,def:1400,race:'Warrior',...fields});
const EYE = [34694160,'The Eye of Truth'];
const RESPECT = [8951260,'Respect Play'];
const LIGHT = [62867251,'Light of Intervention'];
function fixture(){
 const a=Array.from({length:40},(_,i)=>card(983100+i,`A ${i}`));
 const b=Array.from({length:40},(_,i)=>card(984100+i,`B ${i}`));
 const g=createGame({duelId:153,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:a,deck2:b});
 for(const id of g.playerOrder){ const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;
}
function fieldTrap(g, ownerId, [id,name],slot=0,active=true){const c=card(id,name,'Trap Card',{race:'Continuous',ownerId,instanceId:`psv-${ownerId}-${id}-${slot}`,setTurn:1,faceDown:!active,activated:active});g.players[ownerId].field.spells[slot]=c;return c;}
function end(g,owner=Number(g.activePlayerId)){g.phase='END';g.finalPhaseWindow=null;const r=applyAction(g,owner,{type:'END_TURN'});assert.equal(r.ok,true,r.reason);return r;}
for(const [id,name,key] of [[...EYE,'the_eye_of_truth'],[...RESPECT,'respect_play'],[...LIGHT,'light_of_intervention']]) {
 test(`${name}: registro seguro na whitelist, tipo certo e liberação após teste`,()=>{
  const c=card(id,name,'Trap Card');assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
  assert.equal(hasValidatedEffect(card(id,name,'Spell Card')),false,'não habilitar tipo incorreto');
 });
 test(`${name}: só ativa se colocada no turno anterior, permanece contínua`,()=>{
  const g=fixture();const trap=fieldTrap(g,11,[id,name],0,false);
  trap.setTurn=3;let r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,false);
  trap.setTurn=1;r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);
  assert.equal(g.players[11].field.spells[0]?.activated,true);assert.equal(g.players[11].field.spells[0]?.faceDown,false);
  assert.equal(g.players[11].graveyard.length,0);
 });
}
test('The Eye of Truth: só a mão do oponente do controlador é revelada, não ambos os lados',()=>{
 const g=fixture();fieldTrap(g,11,EYE);g.players[22].hand=[card(1,'Secret B'),card(2,'Other B')];g.players[11].hand=[card(3,'Secret A')];
 assert.deepEqual(viewFor(g,11).players[22].hand.map(c=>c.name),['Secret B','Other B']);
 assert.equal(viewFor(g,22).players[11].hand.length,0);
 assert.equal(viewFor(g,11).players[22].handRevealed,true);
});
test('The Eye of Truth: concede 1000 LP por cópia no Standby adversário com Magia, não pela quantidade de Magias',()=>{
 const g=fixture();fieldTrap(g,11,EYE);fieldTrap(g,11,EYE,1);g.players[22].hand=[card(1,'Raigeki','Spell Card'),card(2,'Pot of Greed','Spell Card')];
 end(g,11);assert.equal(g.players[22].lifePoints,10000);end(g,22);assert.equal(g.players[11].lifePoints,8000);
});
test('The Eye of Truth: não concede LP se o oponente não tiver Magia e Jinzo suprime',()=>{
 const g=fixture();fieldTrap(g,11,EYE);g.players[22].hand=[card(1,'Monstro')];end(g,11);assert.equal(g.players[22].lifePoints,8000);
 const h=fixture();fieldTrap(h,11,EYE);h.players[22].hand=[card(2,'Raigeki','Spell Card')];
 h.players[22].field.monsters[0]=card(77585513,'Jinzo','Effect Monster',{ownerId:22,faceDown:false,instanceId:'jinzo'});
 assert.equal(viewFor(h,11).players[22].hand.length,0);end(h,11);assert.equal(h.players[22].lifePoints,8000);
});
test('Respect Play: revela somente a mão de quem está no próprio turno',()=>{
 const g=fixture();fieldTrap(g,11,RESPECT);g.players[22].hand=[card(1,'Secret B')];g.players[11].hand=[card(2,'Secret A')];
 assert.deepEqual(viewFor(g,22).players[11].hand.map(c=>c.name),['Secret A']);
 assert.equal(viewFor(g,11).players[22].hand.length,0);
 g.activePlayerId=22;
 assert.deepEqual(viewFor(g,11).players[22].hand.map(c=>c.name),['Secret B']);
 assert.equal(viewFor(g,22).players[11].hand.length,0);
});
test('Respect Play + Eye: ambas as mãos ficam reveladas se o turno e as cartas permitirem, sem permanência após destruição',()=>{
 const g=fixture();fieldTrap(g,11,RESPECT);fieldTrap(g,22,EYE);g.players[11].hand=[card(1,'A')];g.players[22].hand=[card(2,'B')];
 assert.equal(viewFor(g,11).players[22].hand.length,0);assert.equal(viewFor(g,22).players[11].hand.length,1);
 g.activePlayerId=22;assert.equal(viewFor(g,11).players[22].hand.length,1);assert.equal(viewFor(g,22).players[11].hand.length,1);
 g.players[11].field.spells[0]=null;g.players[22].field.spells[0]=null;
 assert.equal(viewFor(g,11).players[22].hand.length,0);assert.equal(viewFor(g,22).players[11].hand.length,0);
});
test('Light of Intervention: colocar monstro em defesa torna Invocação Normal face-up e cria contexto de resposta',()=>{
 const g=fixture();fieldTrap(g,22,LIGHT);g.players[11].hand=[card(123,'Test Defender')];
 const r=applyAction(g,11,{type:'SUMMON',handIndex:0,position:'defense'});assert.equal(r.ok,true,r.reason);
 const mon=g.players[11].field.monsters.find(Boolean);assert.equal(mon.faceDown,false);assert.equal(mon.position,'defense');
 assert.equal(viewFor(g,22).players[11].field.monsters[0].name,'Test Defender');
 assert.match(g.log.map(x=>x.message).join(' '),/Light of Intervention/);
});
test('Light of Intervention: sem carta ativa, defesa continua face-down; Jinzo restaura colocação normal',()=>{
 const g=fixture();g.players[11].hand=[card(123,'Hidden')];assert.equal(applyAction(g,11,{type:'SUMMON',handIndex:0,position:'defense'}).ok,true);assert.equal(g.players[11].field.monsters[0].faceDown,true);
 const h=fixture();fieldTrap(h,22,LIGHT);h.players[22].field.monsters[0]=card(77585513,'Jinzo','Effect Monster',{ownerId:22,faceDown:false,instanceId:'jinzo'});
 h.players[11].hand=[card(123,'Hidden')];assert.equal(applyAction(h,11,{type:'SUMMON',handIndex:0,position:'defense'}).ok,true);assert.equal(h.players[11].field.monsters[0].faceDown,true);
});
test('Light of Intervention: Book of Moon não pode virar monstro face-down, sem consumir a Magia',()=>{
 const g=fixture();fieldTrap(g,22,LIGHT);g.players[22].field.monsters[0]=card(123,'Defender','Normal Monster',{ownerId:22,instanceId:'defender',faceDown:false,position:'attack'});
 g.players[11].hand=[card(14087893,'Book of Moon','Spell Card',{ownerId:11,instanceId:'book'})];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'monster',slot:0,instanceId:'defender'}});
 assert.equal(r.ok,false);assert.match(r.reason,/Light of Intervention/);
 assert.equal(g.players[11].hand.length,1);assert.equal(g.players[22].field.monsters[0].faceDown,false);
});
test('Light of Intervention: negada por Jinzo, Book of Moon volta a funcionar',()=>{
 const g=fixture();fieldTrap(g,22,LIGHT);g.players[11].field.monsters[1]=card(77585513,'Jinzo','Effect Monster',{ownerId:11,instanceId:'jinzo',faceDown:false});
 g.players[22].field.monsters[0]=card(123,'Target','Normal Monster',{ownerId:22,instanceId:'tgt',faceDown:false,position:'attack'});
 g.players[11].hand=[card(14087893,'Book of Moon','Spell Card',{ownerId:11,instanceId:'book'})];
 const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'monster',slot:0,instanceId:'tgt'}});
 assert.equal(r.ok,true,r.reason);assert.equal(g.players[22].field.monsters[0].faceDown,true);
});
test('Light of Intervention: Spear Cretin Invoca do Cemitério face-up em Defesa, sem impedir a Invocação-Especial',()=>{
 const g=fixture();fieldTrap(g,22,LIGHT);
 g.players[11].field.monsters[0]=card(58551308,'Spear Cretin','Effect Monster',{
  ownerId:11,instanceId:'spear-flip',faceDown:true,position:'defense',summonedThisTurn:false,setTurn:1,level:2,def:500
 });
 const own=card(989401,'Monstro Próprio','Normal Monster',{ownerId:11,instanceId:'own-grave'});
 const other=card(989403,'Monstro Rival','Normal Monster',{ownerId:22,instanceId:'rival-grave'});
 g.players[11].graveyard.push(own);g.players[22].graveyard.push(other);
 const flipped=applyAction(g,11,{type:'FLIP_SUMMON',slot:0});assert.equal(flipped.ok,true,flipped.reason);
 g.players[11].hand=[card(53129443,'Dark Hole','Spell Card',{ownerId:11,instanceId:'dark-hole'})];
 const cleared=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(cleared.ok,true,cleared.reason);
 assert.equal(g.pendingChoice?.type,'spear_cretin_target');
 const opt=g.pendingChoice.candidates.find(c=>c.card.instanceId===own.instanceId);
 const chosen=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:opt.choiceId});assert.equal(chosen.ok,true,chosen.reason);
 const revived=g.players[11].field.monsters.find(m=>m?.instanceId===own.instanceId);
 assert.equal(revived?.faceDown,false);
 assert.equal(revived?.position,'defense');
 assert.equal(viewFor(g,22).players[11].field.monsters.some(m=>m?.name==='Monstro Próprio'),true);
});
