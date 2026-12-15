'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const BOARD=94212438,IDS=[31893528,67287533,94772232,30170981];
const NAMES=['Spirit Message "I"','Spirit Message "N"','Spirit Message "A"','Spirit Message "L"'];
let seq=0;
function c(id,name,type='Normal Monster',other={}){return {id,name,type,card_type:type,first_tcg_date:'2003-03-01',instanceId:`lon89-${++seq}`,level:4,atk:700,def:1100,race:'Warrior',attribute:'EARTH',...other}}
const board=id=>c(BOARD,'Destiny Board','Trap Card',{race:'Continuous',ownerId:id});
const letter=(i,id)=>c(IDS[i],NAMES[i],'Spell Card',{race:'Continuous',ownerId:id});
const monster=id=>c(239319,'Reserva','Normal Monster',{ownerId:id});
function setup(){ const deck=id=>Array.from({length:35},(_,i)=>c(id*100000+i+5000,`Reserva ${id}/${i}`,'Normal Monster',{ownerId:id}));
 const g=createGame({duelId:1689,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.extraDeck=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;}
function ok(g,id,act){const r=applyAction(g,id,act);assert.equal(r.ok,true,`${act.type}: ${r.reason}`);return r;}
function pass(g){for(let i=0;i<20&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function setBoard(g,id=1,slot=0){const b=board(id);Object.assign(b,{activated:true,faceDown:false,continuous:true,setTurn:1});g.players[id].field.spells[slot]=b;return b;}
function put(g,id,i,slot){const x=letter(i,id);Object.assign(x,{activated:true,faceDown:false,continuous:true,lonFinalPlacedByBoard:true});g.players[id].field.spells[slot]=x;return x;}
function end(g,id){g.activePlayerId=id;g.phase='END';g.finalPhaseWindow=null;return ok(g,id,{type:'END_TURN'});}
function lettersOn(g,id=1){return g.players[id].field.spells.filter(x=>x&&IDS.includes(x.id));}
function initDeck(g,id=1){g.players[id].deck.push(...IDS.map((_,i)=>letter(i,id)));}

test('LON 01689: 5 IDs aprovados com tipos precisos, rejeitando IDs e tipos falsificados',()=>{
 for (const [id,name,type,key] of [[BOARD,'Destiny Board','Trap Card','destiny_board'],...IDS.map((id,i)=>[id,NAMES[i],'Spell Card','spirit_message_'+ 'inal'[i]])]) {
  const v=c(id,name,type);assert.equal(getEffectDefinition(v)?.key,key);assert.equal(hasValidatedEffect(v),true);assert.equal(isApprovedGameCard(v),true);
  assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(isApprovedGameCard(c(id+1,name,type)),false);assert.equal(isApprovedGameCard(c(id,name,'Normal Monster')),false);
  assert.equal(hasValidatedEffect(c(id,name,'Trap Card'===type?'Spell Card':'Trap Card')),false);
  assert.ok(buildLonCandidates([],[{id,name,is_in_game:true}]).some(item=>item.id===id));
 }
});
test('Destiny Board: ativação real de armadilha colocada e permanência contínua',()=>{
 const g=setup(),p=g.players[1];p.field.spells[0]={...board(1),faceDown:true,setTurn:4};
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});pass(g);
 assert.equal(p.field.spells[0]?.activated,true);assert.equal(p.field.spells[0]?.faceDown,false);
});
test('Destiny Board: mensagens não podem ser baixadas da mão',()=>{
 const g=setup(),p=g.players[1];p.hand=[letter(0,1)];const r=applyAction(g,1,{type:'SET',handIndex:0});
 assert.equal(r.ok,false);assert.equal(p.hand.length,1);assert.equal(p.field.spells.filter(Boolean).length,0);
});
test('Destiny Board: mensagens não podem ser ativadas da mão nem das zonas',()=>{
 const g=setup(),p=g.players[1];p.hand=[letter(0,1)];
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
 p.field.spells[0]={...letter(0,1),faceDown:true,setTurn:4};
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 assert.equal(p.hand.length,1);
});
test('Destiny Board: nunca coloca letra no turno do próprio controlador',()=>{
 const g=setup();setBoard(g);initDeck(g);end(g,1);
 assert.equal(lettersOn(g).length,0);
});
test('Destiny Board: coloca I na Fase Final rival, primeiro da mão',()=>{
 const g=setup(),p=g.players[1];setBoard(g);const original=letter(0,1);p.hand=[original];p.deck.push(letter(0,1));
 end(g,2);assert.equal(lettersOn(g).length,1);assert.equal(lettersOn(g)[0].instanceId,original.instanceId);assert.equal(p.hand.some(x=>x.instanceId===original.instanceId),false);
});
test('Destiny Board: pega do Deck e embaralha após colocar I',()=>{
 const g=setup(),p=g.players[1];setBoard(g);initDeck(g);const old=p.deck.length;
 end(g,2);assert.equal(p.deck.length,old-2); // Uma letra colocada e a compra da nova Main Phaseassert.equal(lettersOn(g)[0].id,IDS[0]);
});
test('Destiny Board: quatro Fases Finais rivais completam FINAL e geram vitória',()=>{
 const g=setup();setBoard(g);initDeck(g);
 for(let i=0;i<4;i++){
  g.turn=6+i*2;end(g,2);
  assert.deepEqual(lettersOn(g).map(x=>x.id),IDS.slice(0,i+1));
  if(i<3)assert.equal(g.status,'active');
 }
 assert.equal(g.status,'finished');assert.equal(g.winnerId,1);assert.equal(g.winCondition,'destiny_board');
 assert.match(g.finishReason,/FINAL/);
});
test('Destiny Board: carta ausente I bloqueia avanço, não pula para N',()=>{
 const g=setup();setBoard(g);g.players[1].deck.push(letter(1,1));end(g,2);
 assert.equal(lettersOn(g).length,0);assert.equal(g.status,'active');
});
test('Destiny Board: com cinco zonas cheias não coloca cartas',()=>{
 const g=setup(),p=g.players[1];setBoard(g);for(let i=1;i<5;i++)p.field.spells[i]=c(10000+i,'Armadilha','Trap Card',{ownerId:1,activated:true,faceDown:false});initDeck(g);end(g,2);
 assert.equal(lettersOn(g).length,0);
});
test('Destiny Board: Jinzo suprime a armadilha e impede colocar I',()=>{
 const g=setup();setBoard(g);initDeck(g);g.players[2].field.monsters[0]=c(77585513,'Jinzo','Effect Monster',{ownerId:2,faceDown:false});end(g,2);
 assert.equal(lettersOn(g).length,0);
});
test('Destiny Board: peça removida por MST leva todas as peças FINAL do controlador ao Cemitério',()=>{
 const g=setup();setBoard(g);const x=put(g,1,0,1);put(g,1,1,2);g.players[2].hand=[c(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:2,race:'Quick-Play'})];g.activePlayerId=2;
 ok(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'spell',slot:1,instanceId:x.instanceId}});pass(g);
 assert.equal(g.players[1].field.spells.some(x=>x&&[BOARD,...IDS].includes(x.id)),false);
 assert.equal(g.players[1].graveyard.filter(x=>[BOARD,...IDS].includes(x.id)).length,3);
});
test('Destiny Board: destruir a própria Tábua remove todas as mensagens',()=>{
 const g=setup();const b=setBoard(g);put(g,1,0,1);put(g,1,1,2);g.players[2].hand=[c(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:2,race:'Quick-Play'})];g.activePlayerId=2;
 ok(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'spell',slot:0,instanceId:b.instanceId}});pass(g);
 assert.equal(g.players[1].graveyard.filter(x=>[BOARD,...IDS].includes(x.id)).length,3);
});
test('Destiny Board: devolver peça por Spiritualism também desfaz a sequência',()=>{
 const g=setup();setBoard(g);const x=put(g,1,0,1);put(g,1,1,2);g.players[2].hand=[c(15866454,'Spiritualism','Spell Card',{ownerId:2})];g.activePlayerId=2;
 ok(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'spell',slot:1,instanceId:x.instanceId}});pass(g);
 assert.equal(g.players[1].hand.some(x=>x.id===IDS[0]),true);
 assert.equal(g.players[1].field.spells.some(x=>x&&[BOARD,...IDS].includes(x.id)),false);
});
test('Destiny Board: efeito de uma Tábua não opera com outra face-down ou negada',()=>{
 const g=setup();setBoard(g);g.players[1].field.spells[0].faceDown=true;initDeck(g);end(g,2);
 assert.equal(lettersOn(g).length,0);
});
test('Destiny Board: não coloca carta do deck ou mão do adversário',()=>{
 const g=setup();setBoard(g);g.players[2].deck.push(letter(0,2));g.players[2].hand.push(letter(0,2));end(g,2);
 assert.equal(lettersOn(g).length,0);
});
