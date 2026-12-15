'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS,CURATED_FUSION_MONSTER_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const {validateFusionMaterials}=require('../src/game/summon.rules');
const MACHINE=21770260, SLIME=46821314, WORM=73216412, FUSION=5600127;
let ix=0;
const card=(id,name,type='Normal Monster',extras={})=>({id,name,type,card_type:type,race:type.includes('Spell')?'Continuous':'Aqua',attribute:'WATER',level:4,atk:800,def:2000,first_tcg_date:'2003-03-01',instanceId:`unit-${++ix}`,...extras});
function game(){const make=n=>Array.from({length:40},(_,i)=>card(n*1000+i,'Deck '+n+' '+i));const g=createGame({duelId:1674,user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:make(1),deck2:make(2)});g.turn=5;g.phase='MAIN1';g.activePlayerId=1;for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);}return g;}
function putMachine(g,who=1,slot=0,props={}){const c=card(MACHINE,'Jam Breeding Machine','Spell Card',{race:'Continuous',ownerId:who,faceDown:false,activated:true,...props});g.players[who].field.spells[slot]=c;return c;}
function ok(g,player,action){const result=applyAction(g,player,action);assert.equal(result.ok,true,`${action.type}: ${result.reason}`);return result;}
function pass(g){for(let n=0;n<20&&g.chain;n++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function standbyOwn(g,who=1){g.activePlayerId=who===1?2:1;g.phase='MAIN1';ok(g,g.activePlayerId,{type:'SELECT_PHASE',phase:'END'});return g.players[who];}
test('01674: cadastro ID, tipos, aprovacao e whitelist booster por passcode',()=>{
  const names=[[MACHINE,'Jam Breeding Machine','Spell Card'],[SLIME,'Humanoid Slime','Normal Monster'],[WORM,'Worm Drake','Normal Monster'],[FUSION,'Humanoid Worm Drake','Fusion Monster']];
  for(const [id,name,type] of names){assert.ok(id===MACHINE ? CURATED_CARD_IDS.includes(id) : !CURATED_CARD_IDS.includes(id));assert.equal(isApprovedGameCard(card(id,name,type)),true,`${name} aprovado`);assert.equal(VERIFIED_EFFECT_IDS[name],id);assert.ok(buildLonCandidates([],[{id,name:'Tradução PT-BR',is_in_game:true}]).some(x=>x.id===id));}
  assert.equal(getEffectDefinition(card(MACHINE,'Jam Breeding Machine','Spell Card')).key,'jam_breeding_machine');
  assert.ok(hasValidatedEffect(card(MACHINE,'Jam Breeding Machine','Spell Card')));
  assert.equal(hasValidatedEffect(card(MACHINE+1,'Jam Breeding Machine','Spell Card')),false);
  assert.equal(hasValidatedEffect(card(MACHINE,'Jam Breeding Machine','Trap Card')),false);
  assert.ok(CURATED_FUSION_MONSTER_IDS.includes(FUSION));
  assert.equal(isApprovedGameCard(card(FUSION+1,'Humanoid Worm Drake','Fusion Monster')),false);
});
test('Fusao valida exatamente os dois materiais canonicos com nomes traduzidos',()=>{
  const fusion=card(FUSION,'Humanoid Worm Drake','Fusion Monster',{level:7,atk:2200,def:2000});
  assert.equal(validateFusionMaterials(fusion,[card(WORM,'Verme efêmero'),card(SLIME,'Limo Humanóide')]).ok,true);
  assert.equal(validateFusionMaterials(fusion,[card(WORM,'Worm Drake'),card(WORM,'Worm Drake')]).ok,false);
  assert.equal(validateFusionMaterials(fusion,[card(WORM,'Worm Drake'),card(SLIME+1,'Humanoid Slime')]).ok,false);
});
test('Polimerizacao Invoca Humanoid Worm Drake do Extra Deck e consome exatamente materiais',()=>{
  const g=game(),p=g.players[1];p.extraDeck=[card(FUSION,'Humanoid Worm Drake','Fusion Monster',{level:7,atk:2200,def:2000})];
  p.hand=[card(24094653,'Polymerization','Spell Card',{race:'Normal'}),card(WORM,'Worm Drake'),card(SLIME,'Humanoid Slime')];
  const result=ok(g,1,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellHandIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});pass(g);
  assert.equal(result.cardId,FUSION);assert.ok(p.field.monsters.some(m=>m?.id===FUSION));assert.equal(p.extraDeck.length,0);assert.equal(p.hand.length,0);
  assert.equal(p.graveyard.filter(m=>[WORM,SLIME].includes(m.id)).length,2);
});
test('Jam Breeding Machine ativa da mao, permanece continua e bloqueia Invocacoes',()=>{
  const g=game(),p=g.players[1];p.hand=[card(MACHINE,'Jam Breeding Machine','Spell Card',{race:'Continuous',ownerId:1})];
  ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);assert.ok(p.field.spells.find(m=>m?.id===MACHINE)?.activated);
  p.hand=[card(SLIME,'Humanoid Slime')];let s=applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});assert.equal(s.ok,false);assert.match(s.reason,/Jam Breeding Machine/);
  assert.equal(p.hand.length,1);assert.equal(p.graveyard.length,0);
  s=ok(g,1,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[]});assert.equal(s.type,'SUMMON');
  assert.equal(p.field.monsters.filter(Boolean).length,1);assert.equal(p.field.monsters.find(Boolean).faceDown,true);
});
test('Jam Breeding Machine bloqueia Fusao, Invocacao-Especial e Flip sem consumir custos',()=>{
  const g=game(),p=g.players[1];putMachine(g);p.extraDeck=[card(FUSION,'Humanoid Worm Drake','Fusion Monster')];
  p.hand=[card(24094653,'Polymerization','Spell Card'),card(WORM,'Worm Drake'),card(SLIME,'Humanoid Slime')];
  let result=applyAction(g,1,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellHandIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});
  assert.equal(result.ok,false);assert.equal(p.hand.length,3);assert.equal(p.extraDeck.length,1);assert.equal(p.graveyard.length,0);
  p.field.monsters[2]=card(SLIME,'Humanoid Slime','Normal Monster',{ownerId:1,faceDown:true,position:'defense'});
  result=applyAction(g,1,{type:'FLIP_SUMMON',slot:2});assert.equal(result.ok,false);
  p.hand.push(card(45894482,'Gilasaurus','Effect Monster'));
  result=applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:3,position:'attack'});assert.equal(result.ok,false);
});
test('Uma ficha por copia ativa na Preparacao propria, com atributos e zonas certas',()=>{
  const g=game();putMachine(g,1,0);putMachine(g,1,1);const p=standbyOwn(g,1);
  const tokens=p.field.monsters.filter(Boolean);assert.equal(tokens.length,2);for(const t of tokens){assert.equal(t.name,'Slime Token');assert.equal(t.isToken,true);assert.equal(t.type,'Token Monster');assert.equal(t.level,1);assert.equal(t.attribute,'WATER');assert.equal(t.race,'Aqua');assert.equal(t.atk,500);assert.equal(t.def,500);assert.equal(t.position,'attack');assert.equal(t.faceDown,false);}
  assert.equal(p.graveyard.length,0);
});
test('Copia virada, inativa ou suprimida nao produz Ficha; zona cheia tambem impede',()=>{
  const g=game();putMachine(g,1,0,{faceDown:true});putMachine(g,1,1,{activated:false});const p=standbyOwn(g,1);assert.equal(p.field.monsters.filter(Boolean).length,0);
  const h=game();putMachine(h);for(let i=0;i<5;i++)h.players[1].field.monsters[i]=card(i+10,'Defensor '+i);standbyOwn(h,1);
  assert.equal(h.players[1].field.monsters.filter(c=>c?.isToken).length,0);
  const i=game();putMachine(i);i.psvMysticProbeTurn=6;standbyOwn(i,1);assert.equal(i.players[1].field.monsters.filter(Boolean).length,0);
});
test('Jowgen impede a ficha, mas remover Jowgen permite nova Preparacao',()=>{
  const g=game();putMachine(g);g.players[2].field.monsters[0]=card(41855169,'Jowgen the Spiritualist','Effect Monster',{faceDown:false,ownerId:2});standbyOwn(g,1);
  assert.equal(g.players[1].field.monsters.filter(Boolean).length,0);
  g.players[2].field.monsters[0]=null;g.turn=7;standbyOwn(g,1);assert.equal(g.players[1].field.monsters.filter(c=>c?.isToken).length,1);
});
test('Quando Maquina sai do campo, jogador pode invocar novamente',()=>{
  const g=game(),p=g.players[1];putMachine(g);p.hand=[card(SLIME,'Humanoid Slime')];assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack'}).ok,false);
  p.field.spells[0]=null;const result=ok(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});assert.equal(result.type,'SUMMON');
});
test('Ficha desaparece ao sair do campo; jamais entra no Cemiterio',()=>{
  const g=game();putMachine(g,1);standbyOwn(g,1);const token=g.players[1].field.monsters.find(m=>m?.isToken);assert.ok(token);
  const attacker=card(998,'Grande Atacante','Normal Monster',{atk:1800,def:1000,ownerId:2,faceDown:false,position:'attack'});
  g.players[2].field.monsters[0]=attacker;g.phase='BATTLE';g.activePlayerId=2;const slot=g.players[1].field.monsters.findIndex(m=>m?.isToken);
  ok(g,2,{type:'ATTACK',attackerSlot:0,targetSlot:slot});pass(g);
  assert.equal(g.players[1].field.monsters[slot],null);
  assert.ok(!g.players[1].graveyard.some(m=>m.name==='Slime Token'));
});
test('UI e registros de efeito expõem botao de ativacao da Magia Contínua',()=>{
  const coverage=require('../src/game/effect-coverage');assert.ok(coverage.IMPLEMENTED_EFFECT_KEYS.has('jam_breeding_machine'));assert.ok(coverage.VALIDATED_EFFECT_KEYS.has('jam_breeding_machine'));
});
