'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const SAFE=57953380,SUMMONER=14644902,FUSION=5600127;
let serial=0;
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,first_tcg_date:'2003-03-01',level:4,atk:1500,def:1500,race:'Warrior',attribute:'EARTH',instanceId:`lon88-${++serial}`,...extra});
const safe=id=>c(SAFE,'Card of Safe Return','Spell Card',{race:'Continuous',ownerId:id});
const summoner=id=>c(SUMMONER,'Summoner of Illusions','Flip Effect Monster',{level:3,atk:800,def:900,race:'Spellcaster',ownerId:id,faceDown:true,position:'defense',summonedThisTurn:false,setTurn:1});
const fusion=id=>c(FUSION,'Humanoid Worm Drake','Fusion Monster',{level:7,atk:2200,def:2000,ownerId:id});
const monster=id=>c(778831,'Guerreiro','Normal Monster',{ownerId:id});
function setup(){const deck=id=>Array.from({length:30},(_,i)=>c(id*100000+i+1234,`Reserva ${id}-${i}`,'Normal Monster',{ownerId:id}));
 const g=createGame({duelId:1688,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.extraDeck=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;
}
function ok(g,id,action){const result=applyAction(g,id,action);assert.equal(result.ok,true,`${action.type}: ${result.reason}`);return result;}
function pass(g){for(let i=0;i<12&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function select(g,id,index=0){assert.ok(g.pendingChoice,'deveria ter escolha');const value=g.pendingChoice.candidates[index];assert.ok(value);return ok(g,id,{type:'RESOLVE_PENDING_CHOICE',choiceId:value.choiceId});}
function flip(g){const p=g.players[1];p.field.monsters[0]=summoner(1);p.field.monsters[1]=monster(1);p.extraDeck=[fusion(1)];ok(g,1,{type:'FLIP_SUMMON',slot:0});pass(g);return g.pendingChoice;}
function activateSafe(g,id=1,slot=0){const s=safe(id);Object.assign(s,{faceDown:false,activated:true,continuous:true});g.players[id].field.spells[slot]=s;return s;}
function resurrect(g,id=1){const p=g.players[id],m=monster(id);p.graveyard.push(m);p.hand=[c(83764718,'Monster Reborn','Spell Card',{ownerId:id})];const result=applyAction(g,id,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:id,zone:'graveyard',instanceId:m.instanceId}});assert.equal(result.ok,true,result.reason);pass(g);if(g.pendingChoice?.type==='special_summon_position')select(g,id,0);pass(g);return m;}

test('LON 01688: IDs canonicos, regras e catálogos, rejeitando IDs falsos e tipos errados',()=>{
 for(const [id,name,type,key] of [[SAFE,'Card of Safe Return','Spell Card','card_of_safe_return'],[SUMMONER,'Summoner of Illusions','Flip Effect Monster','summoner_of_illusions']]){
  const card=c(id,name,type);assert.equal(getEffectDefinition(card)?.key,key);
  assert.equal(hasValidatedEffect(card),true);assert.equal(isApprovedGameCard(card),true);
  assert.equal(hasValidatedEffect(c(id+1,name,type)),false);
  assert.equal(isApprovedGameCard(c(id,name,'Trap Card')),false);
  assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.ok(buildLonCandidates([],[{id,name,is_in_game:true}]).some(x=>x.id===id));
 }
});
test('Summoner of Illusions: oferece outro monstro como Tributo e Invoca Fusion sem Polimerizacao',()=>{
 const g=setup(),p=g.players[1];const pending=flip(g);assert.equal(pending?.type,'lon_summoner_tribute');
 select(g,1);assert.equal(p.graveyard.length,1);assert.equal(g.pendingChoice?.type,'lon_summoner_fusion');
 select(g,1);pass(g);
 const f=p.field.monsters.find(x=>x?.id===FUSION);assert.ok(f);assert.equal(f.properlySummoned,false);
 assert.equal(f.lonIllusionDestroyTurn,5);assert.equal(p.extraDeck.length,0);assert.ok(p.field.monsters[0]?.id===SUMMONER);
});
test('Summoner of Illusions: Fusion invocada desaparece na Fase Final daquele turno',()=>{
 const g=setup();flip(g);select(g,1);select(g,1);pass(g);
 g.phase='END';g.finalPhaseWindow=null;ok(g,1,{type:'END_TURN'});
 const p=g.players[1];assert.equal(p.field.monsters.some(m=>m?.id===FUSION),false);
 assert.ok(p.graveyard.some(m=>m.id===FUSION));
});
test('Summoner of Illusions: recusado sem custo, sem Fusion e com Mask of Restrict',()=>{
 for(const which of ['noTribute','noFusion','mask']){
  const g=setup(),p=g.players[1];p.field.monsters[0]=summoner(1);p.field.monsters[1]=monster(1);p.extraDeck=[fusion(1)];
  if(which==='noTribute')p.field.monsters[1]=null;
  if(which==='noFusion')p.extraDeck=[];
  if(which==='mask')g.players[2].field.spells[0]=c(29549364,'Mask of Restrict','Trap Card',{ownerId:2,activated:true,faceDown:false});
  ok(g,1,{type:'FLIP_SUMMON',slot:0});pass(g);assert.equal(g.pendingChoice,null);
  assert.ok(p.field.monsters[0]);assert.equal(p.extraDeck.length,which==='noFusion'?0:1);
 }
});
test('Summoner of Illusions: nao pode tributar a propria instancia e valida escolha injetada',()=>{
 const g=setup(),p=g.players[1];flip(g);
 const r=applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'inventado'});assert.equal(r.ok,false);
 assert.equal(p.graveyard.length,0);assert.equal(g.pendingChoice?.type,'lon_summoner_tribute');
});
test('Summoner of Illusions: nao permite escolher Fusion forjada ou duplicada',()=>{
 const g=setup(),p=g.players[1];flip(g);select(g,1);
 const r=applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'ilícito'});assert.equal(r.ok,false);
 assert.equal(p.extraDeck.length,1);assert.equal(p.field.monsters.some(m=>m?.id===FUSION),false);
});
test('Summoner of Illusions: destruicao adiada nao acontece se a Fusao deixou o campo antes',()=>{
 const g=setup(),p=g.players[1];flip(g);select(g,1);select(g,1);pass(g);
 const i=p.field.monsters.findIndex(m=>m?.id===FUSION);p.field.monsters[i]=null;
 g.phase='END';g.finalPhaseWindow=null;ok(g,1,{type:'END_TURN'});
 assert.equal(p.graveyard.some(m=>m.id===FUSION),false);
});
test('Card of Safe Return: continua no campo quando ativada',()=>{
 const g=setup(),p=g.players[1];p.hand=[safe(1)];ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});pass(g);
 assert.equal(p.field.spells.find(m=>m?.id===SAFE)?.activated,true);
});
test('Card of Safe Return: reviver do proprio Cemiterio oferece compra opcional',()=>{
 const g=setup(),p=g.players[1];activateSafe(g);const old=p.deck.length;resurrect(g);
 assert.equal(g.pendingChoice?.type,'lon_safe_return_draw');select(g,1);
 assert.equal(p.deck.length,old-1);assert.equal(p.hand.length,1);
});
test('Card of Safe Return: jogador pode recusar sem comprar',()=>{
 const g=setup(),p=g.players[1];activateSafe(g);const old=p.deck.length;resurrect(g);
 assert.equal(g.pendingChoice?.type,'lon_safe_return_draw');ok(g,1,{type:'RESOLVE_PENDING_CHOICE',decline:true});
 assert.equal(p.deck.length,old);assert.equal(g.pendingChoice,null);
});
test('Card of Safe Return: duas Magias desencadeiam duas compras independentes',()=>{
 const g=setup(),p=g.players[1];activateSafe(g,1,0);activateSafe(g,1,1);const old=p.deck.length;resurrect(g);
 assert.equal(g.pendingChoice?.type,'lon_safe_return_draw');select(g,1);
 assert.equal(g.pendingChoice?.type,'lon_safe_return_draw');select(g,1);
 assert.equal(p.deck.length,old-2);
});
test('Card of Safe Return: nao compra quando Invocacao sai da mao e nao do cemiterio',()=>{
 const g=setup(),p=g.players[1];activateSafe(g);p.hand=[monster(1)];
 ok(g,1,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(g.pendingChoice,null);
});
test('Card of Safe Return: sem Magia ativa e sem deck nao oferece compra',()=>{
 const g=setup(),p=g.players[1];const s=activateSafe(g);s.faceDown=true;resurrect(g);assert.equal(g.pendingChoice,null);
 s.faceDown=false;p.deck=[]; // ainda pode usar o jogo para validar o efeito sem compra
 p.graveyard.push(monster(1));p.hand=[c(83764718,'Monster Reborn','Spell Card',{ownerId:1})];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'graveyard',instanceId:p.graveyard.at(-1).instanceId}});pass(g);if(g.pendingChoice?.type==='special_summon_position')select(g,1,0);pass(g);
 assert.equal(g.pendingChoice,null);
});
test('Card of Safe Return: uma ressurreicao rival nao ativa Magia do outro jogador',()=>{
 const g=setup();activateSafe(g,1);g.activePlayerId=2;g.turn=6;resurrect(g,2);assert.equal(g.pendingChoice,null);
});
test('Summoner of Illusions: escolha obrigatoria nao permite recusar custo de Virar',()=>{
 const g=setup(),p=g.players[1];flip(g);
 assert.notEqual(g.pendingChoice?.canDecline,true);
 const result=applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',decline:true});assert.equal(result.ok,false);
 assert.equal(p.field.monsters.filter(Boolean).length,2);assert.equal(p.graveyard.length,0);
});
test('Summoner of Illusions: Jowgen impede Fusao temporaria antes de pagar Tributo',()=>{
 const g=setup(),p=g.players[1];p.field.monsters[0]=summoner(1);p.field.monsters[1]=monster(1);p.extraDeck=[fusion(1)];
 g.players[2].field.monsters[0]=c(41855169,'Jowgen the Spiritualist','Effect Monster',{ownerId:2,faceDown:false,position:'attack'});
 ok(g,1,{type:'FLIP_SUMMON',slot:0});pass(g);assert.equal(g.pendingChoice,null);assert.equal(p.graveyard.length,0);
});
test('Summoner of Illusions: Fusao temporaria e destruida mesmo se mudou de controlador',()=>{
 const g=setup(),p=g.players[1];flip(g);select(g,1);select(g,1);pass(g);
 const index=p.field.monsters.findIndex(m=>m?.id===FUSION);
 const [f]=p.field.monsters.splice(index,1);p.field.monsters.push(null);g.players[2].field.monsters[1]=f;
 g.phase='END';g.finalPhaseWindow=null;ok(g,1,{type:'END_TURN'});
 assert.equal(g.players[2].field.monsters[1],null);assert.ok(p.graveyard.some(c=>c.id===FUSION));
});
test('Card of Safe Return: De-Fusion revive dois materiais e oferece somente uma compra por Magia',()=>{
 const g=setup(),p=g.players[1];activateSafe(g);
 const mat1=monster(1),mat2=c(558882,'Segundo material','Normal Monster',{ownerId:1});
 p.graveyard.push(mat1,mat2);
 const f={...fusion(1),position:'attack',faceDown:false,properlySummoned:true,
   fusionMaterialInstances:[{instanceId:mat1.instanceId,id:mat1.id,ownerId:1},{instanceId:mat2.instanceId,id:mat2.id,ownerId:1}]};
 p.field.monsters[0]=f;
 p.hand=[c(95286165,'De-Fusion','Spell Card',{race:'Quick-Play',ownerId:1})];
 const deckBefore=p.deck.length;
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:f.instanceId}});pass(g);
 assert.equal(g.pendingChoice?.type,'lon_de_fusion_materials');
 ok(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceIds:[g.pendingChoice.candidates[0].choiceId]});pass(g);
 assert.equal(p.field.monsters.filter(Boolean).length,2);
 assert.equal(g.pendingChoice?.type,'lon_safe_return_draw');select(g,1);
 assert.equal(p.deck.length,deckBefore-1);assert.equal(g.pendingChoice,null);
});
