'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');
const card = (id, name, type='Normal Monster', props={}) => ({ id, name, type, card_type:type, first_tcg_date:'2002-10-20',
  atk:900, def:600, level:3, race:'Beast', ...props });
function setup() {
  const g = createGame({duelId:1571,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},
    deck1:Array.from({length:40},(_,i)=>card(881000+i,`A${i}`)),
    deck2:Array.from({length:40},(_,i)=>card(882000+i,`B${i}`))});
  for (const id of [11,22]) {g.players[id].hand=[];g.players[id].field.monsters.fill(null);g.players[id].field.spells.fill(null);}
  g.turn=3;g.phase='MAIN1';g.activePlayerId=11;return g;
}
const vermin = (instanceId='vermin-1',ext={}) => card(6104968,'Bubonic Vermin','Flip Effect Monster',{
  ownerId:11,instanceId,position:'defense',faceDown:true,setTurn:0,...ext
});
function flip(g){ const result=applyAction(g,11,{type:'FLIP_SUMMON',slot:0});assert.equal(result.ok,true,result.reason);return result; }
function pick(g){const choice=g.pendingChoice?.candidates[0];assert.ok(choice); const result=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});assert.equal(result.ok,true,result.reason);return result;}

test('PSV 01557: registro, aprovação de Bubonic Vermin e The Fiend Megacyber apenas como monstros',()=>{
  for(const [name,key] of [['Bubonic Vermin','bubonic_vermin'],['The Fiend Megacyber','the_fiend_megacyber']]) {
    const c=card(name==='Bubonic Vermin'?6104968:888321,name,'Effect Monster');
    assert.equal(getEffectDefinition(c)?.key,key);
    assert.equal(hasValidatedEffect(c),true);
    assert.equal(isApprovedGameCard(c),true);
    assert.equal(hasValidatedEffect(card(c.id,name,'Trap Card')),false);
  }
  assert.equal(isApprovedGameCard(card(99999,'Imperial Order','Trap Card')),false);
});
test('Bubonic Vermin: Invoca outra cópia do Deck em Defesa oculta e embaralha o Deck',()=>{
  const g=setup(), p=g.players[11];p.field.monsters[0]=vermin();p.deck=[card(1,'Outro'),vermin('vermin-2',{faceDown:false})];
  flip(g);assert.equal(g.pendingChoice?.type,'psv_bubonic_vermin');assert.equal(g.pendingChoice.canDecline,true);
  const rivalView=viewFor(g,22);assert.equal(rivalView.pendingChoice.waiting,true);assert.equal(rivalView.pendingChoice.candidates,undefined);
  pick(g);assert.equal(p.deck.length,1);assert.equal(p.field.monsters[1].name,'Bubonic Vermin');
  assert.equal(p.field.monsters[1].position,'defense');assert.equal(p.field.monsters[1].faceDown,true);
  assert.equal(p.field.monsters[1].specialSummonedThisTurn,true);
  assert.equal(viewFor(g,22).players['11'].field.monsters[1].name,undefined);
});
test('Bubonic Vermin: o controlador pode recusar sem retirar cartas do Deck',()=>{
  const g=setup(),p=g.players[11];p.field.monsters[0]=vermin();p.deck=[vermin('vermin-2')];flip(g);
  const r=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',decline:true});assert.equal(r.ok,true,r.reason);
  assert.equal(p.deck.length,1);assert.equal(p.field.monsters[1],null);
});
test('Bubonic Vermin: não oferece invocação sem espaço ou sem cópia do Deck',()=>{
  const g=setup(),p=g.players[11];p.field.monsters[0]=vermin();p.deck=[card(1,'Outro')];flip(g);assert.equal(g.pendingChoice,null);
  const h=setup();h.players[11].field.monsters[0]=vermin();h.players[11].deck=[vermin('vermin-2')];
  for(let i=1;i<5;i++)h.players[11].field.monsters[i]=card(100+i,'Ocupado');flip(h);assert.equal(h.pendingChoice,null);
});
test('Bubonic Vermin: Skill Drain impede o efeito de Virar',()=>{
  const g=setup();g.players[11].field.monsters[0]=vermin();g.players[11].deck=[vermin('vermin-2')];
  g.players[22].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{ownerId:22,instanceId:'skill-drain',faceDown:false,activated:true});
  flip(g);assert.equal(g.pendingChoice,null);assert.equal(g.players[11].deck.length,1);
});
test('Bubonic Vermin: Light of Intervention faz a Invocação em Defesa com a face para cima',()=>{
  const g=setup();g.players[11].field.monsters[0]=vermin();g.players[11].deck=[vermin('vermin-2')];
  g.players[22].field.spells[0]=card(62867251,'Light of Intervention','Trap Card',{ownerId:22,instanceId:'light',faceDown:false,activated:true});
  flip(g);pick(g);assert.equal(g.players[11].field.monsters[1].faceDown,false);assert.equal(g.players[11].field.monsters[1].position,'defense');
});
test('Bubonic Vermin: escolha fraudulenta não remove cartas e a mudança de Deck invalida o alvo',()=>{
  const g=setup();g.players[11].field.monsters[0]=vermin();g.players[11].deck=[vermin('vermin-2')];flip(g);
  let r=applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});assert.equal(r.ok,false);
  r=applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:'invalid'});assert.equal(r.ok,false);
  g.players[11].deck=[];r=pick(g);assert.equal(r.choiceInvalidated,true);assert.equal(g.players[11].field.monsters[1],null);
});
const mega = (extra={})=>card(66362965,'The Fiend Megacyber','Effect Monster',{atk:2200,def:1200,level:6,race:'Warrior',...extra});
test('The Fiend Megacyber: Invocação Especial em Ataque quando o rival tem dois monstros a mais',()=>{
  const g=setup(),p=g.players[11],q=g.players[22];p.hand=[mega()];
  q.field.monsters[0]=card(20,'Rival 1');q.field.monsters[1]=card(21,'Rival 2');
  const r=applyAction(g,11,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});
  assert.equal(r.ok,true,r.reason);assert.equal(p.hand.length,0);assert.equal(p.field.monsters[0].name,'The Fiend Megacyber');
  assert.equal(p.field.monsters[0].faceDown,false);assert.equal(p.normalSummoned,false);
});
test('The Fiend Megacyber: condição insuficiente bloqueia a Invocação e preserva a mão',()=>{
  const g=setup(),p=g.players[11];p.hand=[mega()];g.players[22].field.monsters[0]=card(20,'Rival 1');
  const r=applyAction(g,11,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});
  assert.equal(r.ok,false);assert.match(r.reason,/2 monstros/);assert.equal(p.hand.length,1);
});
test('The Fiend Megacyber: conta a diferença atual e nasce face-up mesmo em Defesa',()=>{
  const g=setup(),p=g.players[11],q=g.players[22];p.hand=[mega()];p.field.monsters[0]=card(1,'Aliado');
  for(let i=0;i<3;i++)q.field.monsters[i]=card(20+i,'Rival');
  const r=applyAction(g,11,{type:'SPECIAL_SUMMON',handIndex:0,position:'defense'});assert.equal(r.ok,true,r.reason);
  assert.equal(p.field.monsters[1].position,'defense');assert.equal(p.field.monsters[1].faceDown,false);
  assert.equal(p.normalSummoned,false);
});
test('The Fiend Megacyber: zona cheia impede Invocação Especial sem perder a carta',()=>{
  const g=setup(),p=g.players[11];p.hand=[mega()];for(let i=0;i<5;i++)p.field.monsters[i]=card(40+i,'Aliado');
  for(let i=0;i<5;i++)g.players[22].field.monsters[i]=card(60+i,'Rival');
  const r=applyAction(g,11,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});assert.equal(r.ok,false);assert.equal(p.hand.length,1);
});
test('Catálogo PSV: reutiliza IDs já existentes de ambos os monstros sem duplicação',()=>{
  const available=[card(6104968,'Bubonic Vermin','Flip Effect Monster'),mega(),card(77585513,'Jinzo','Effect Monster'),mega()];
  const selected=buildPsvCandidates(available,available);
  assert.equal(selected.length,3);assert.equal(new Set(selected.map(entry=>entry.id)).size,3);
  assert.equal(selected.find(entry=>entry.name==='Bubonic Vermin').id,6104968);
  assert.equal(selected.find(entry=>entry.name==='The Fiend Megacyber').id,66362965);
});
