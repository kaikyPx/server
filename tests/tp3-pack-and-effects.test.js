'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard, hasValidatedSummonMechanic } = require('../src/game/card-eligibility');
const { validateFusionMaterials } = require('../src/game/summon.rules');
const { getBoosterCover } = require('../src/game/booster-cover-art');
const {
 SET_NAME, SET_SLUG, TOURNAMENT_PACK_3_NAMES, TOURNAMENT_PACK_3_RARITIES, WEIGHTS,
 TOURNAMENT_CARDS_PER_PACK, TOURNAMENT_CHIPS_PRICE, TOURNAMENT_PACK_3_CARD_IDS, TOURNAMENT_PACK_3_CATALOG_CARD_IDS, buildTournamentPack3Candidates
} = require('../src/game/tournament-pack-3');
function card(id,name,type='Normal Monster',props={}) {
 return { id,name,type,card_type:type,atk:1000,def:1000,level:4,race:'Warrior',attribute:'EARTH',...props };
}
function fixture() {
 const deck1=Array.from({length:40},(_,i)=>card(9900000+i,`A${i}`,'Normal Monster',{ownerId:11,instanceId:`a${i}`}));
 const deck2=Array.from({length:40},(_,i)=>card(9800000+i,`B${i}`,'Normal Monster',{ownerId:22,instanceId:`b${i}`}));
 const game=createGame({duelId:15081,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1,deck2});
 game.turn=2;game.phase='MAIN1';game.activePlayerId=11;
 for (const id of game.playerOrder){const p=game.players[id];p.hand=[];p.normalSummoned=false;p.field.monsters.fill(null);p.field.spells.fill(null);}
 return game;
}
test('TP3: coleção oficial possui 20 cartas com raridades impressas 11 C, 4 R, 4 SR e 1 UR',()=>{
 assert.equal(SET_NAME,'Tournament Pack: 3rd Season');assert.equal(SET_SLUG,'tournament-pack-3rd-season');
 assert.equal(TOURNAMENT_PACK_3_NAMES.length,20);
 assert.deepEqual(TOURNAMENT_PACK_3_NAMES.reduce((a,n)=>(a[TOURNAMENT_PACK_3_RARITIES[n]]=(a[TOURNAMENT_PACK_3_RARITIES[n]]||0)+1,a),{}),{'ultra rare':1,'super rare':4,rare:4,common:11});
 assert.equal(TOURNAMENT_CARDS_PER_PACK,3);assert.equal(TOURNAMENT_CHIPS_PRICE,10);
 assert.equal(TOURNAMENT_PACK_3_RARITIES['Needle Worm'],'ultra rare');
 assert.equal(TOURNAMENT_PACK_3_RARITIES['Anti Raigeki'],'super rare');
 assert.ok(getBoosterCover(SET_SLUG).endsWith('/metaduel-tournament-pack-3.svg'));
});
test('TP3: catálogo e booster exigem exatamente os 20 passcodes oficiais, mesmo com nomes localizados',()=>{
 assert.equal(TOURNAMENT_PACK_3_CATALOG_CARD_IDS.length,20);
 assert.equal(new Set(TOURNAMENT_PACK_3_CATALOG_CARD_IDS).size,20);
 const local=TOURNAMENT_PACK_3_NAMES.map((name,i)=>({id:TOURNAMENT_PACK_3_CARD_IDS[name],name:i%2?name:`Carta localizada ${i}`}));
 const remote=local.slice(0,10).map(c=>({...c,sets:[{setName:SET_NAME}]}));
 remote.push({id:999,name:'Obelisk',sets:[{setName:SET_NAME}]});
 const candidates=buildTournamentPack3Candidates(remote,local);
 assert.equal(candidates.length,20);
 assert.equal(new Set(candidates.map(x=>x.id)).size,20);
 assert.deepEqual(candidates.map(x=>x.id),TOURNAMENT_PACK_3_CATALOG_CARD_IDS);
 assert.equal(candidates[0].weight,WEIGHTS['ultra rare']);
 assert.ok(candidates.every(x=>x.weight>0));
 assert.equal(buildTournamentPack3Candidates(remote,local.slice(0,2)).length,2);
 assert.equal(buildTournamentPack3Candidates([],[]).length,0);
 // Carta de mesmo nome com passcode errado não pode entrar no TP3.
 assert.equal(buildTournamentPack3Candidates([],[{id:88888888,name:'Needle Worm'}]).length,0);
});
test('TP3: todos os 20 passcodes oficiais passam na aprovação com tipo e data clássicos',()=>{
 const types={
  'Needle Worm':'Flip Effect Monster', 'Anti Raigeki':'Trap Card',
  'Mechanicalchaser':'Normal Monster', 'Black Skull Dragon':'Fusion Monster',
  'Horn of Heaven':'Counter Trap Card', 'Axe Raider':'Normal Monster',
  'Kwagar Hercules':'Fusion Monster', 'Patrol Robo':'Effect Monster',
  'White Hole':'Trap Card', 'Dragon Capture Jar':'Continuous Trap Card',
  "Goblin's Secret Remedy":'Spell Card', 'Final Flame':'Spell Card',
  'Spirit of the Harp':'Normal Monster', 'Pot of Greed':'Spell Card',
  'Karbonala Warrior':'Fusion Monster', 'Darkfire Dragon':'Fusion Monster',
  'Elegant Egotist':'Spell Card', 'Dark Elf':'Effect Monster',
  'Little Chimera':'Effect Monster', 'Bladefly':'Effect Monster'
 };
 for(const name of TOURNAMENT_PACK_3_NAMES){
  const c=card(TOURNAMENT_PACK_3_CARD_IDS[name],name,types[name],{first_tcg_date:'2003-03-01'});
  assert.equal(isApprovedGameCard(c),true,`${name} precisa estar aprovado`);
 }
});
test('TP3: novos efeitos são vinculados somente aos passcodes corretos e tipos corretos',()=>{
 for(const [id,name,type,key] of [[81843628,'Needle Worm','Flip Effect Monster','needle_worm'],[42364257,'Anti Raigeki','Trap Card','anti_raigeki']]){
  const c=card(id,name,type,{first_tcg_date:'2003-03-01'});
  assert.equal(getEffectDefinition(c)?.key,key);
  assert.equal(hasValidatedEffect(c),true);
  assert.equal(isApprovedGameCard(c),true);
  assert.equal(isApprovedGameCard({...c,id:id+1}),false);
 }
});
test('TP3: duas novas Fusões exigem receitas próprias e são aprovadas por procedimento',()=>{
 for (const [id,name,material1,material2] of [[17881964,'Darkfire Dragon','Firegrass','Petit Dragon'],[54541900,'Karbonala Warrior','M-Warrior #1','M-Warrior #2']]) {
  const c=card(id,name,'Fusion Monster',{first_tcg_date:'2003-03-01'});
  assert.equal(hasValidatedSummonMechanic(c),true,name);
  assert.equal(isApprovedGameCard(c),true,name);
  assert.equal(validateFusionMaterials(c,[card(1,material1),card(2,material2)]).ok,true,name);
  assert.equal(validateFusionMaterials(c,[card(1,material1),card(3,'Wrong Material')]).ok,false,name);
 }
});
test('TP3: Needle Worm vira e envia exatamente cinco cartas do topo do Deck adversário ao Cemitério',()=>{
 const game=fixture(),a=game.players[11],b=game.players[22];
 const before=b.deck.length;
 const oldTop=b.deck.slice(0,5).map(x=>x.instanceId);
 a.field.monsters[0]=card(81843628,'Needle Worm','Flip Effect Monster',{ownerId:11,instanceId:'needle',faceDown:true,position:'defense',setTurn:0});
 const result=applyAction(game,11,{type:'FLIP_SUMMON',slot:0});
 assert.equal(result.ok,true,result.reason);
 assert.equal(b.deck.length,before-5);
 assert.deepEqual(b.graveyard.slice(-5).map(x=>x.instanceId),oldTop);
 assert.equal(b.hand.length,0);
 assert.equal(a.field.monsters[0]?.faceDown,false);
});
test('TP3: Needle Worm com Deck curto envia somente as cartas restantes, sem causar derrota por compra',()=>{
 const game=fixture(),a=game.players[11],b=game.players[22];
 b.deck=b.deck.slice(0,2);
 a.field.monsters[0]=card(81843628,'Needle Worm','Flip Effect Monster',{ownerId:11,instanceId:'needle2',faceDown:true,position:'defense',setTurn:0});
 const result=applyAction(game,11,{type:'FLIP_SUMMON',slot:0});
 assert.equal(result.ok,true,result.reason);assert.equal(b.deck.length,0);assert.equal(b.graveyard.length,2);
 assert.equal(game.status,'active');
});
test('TP3: Anti Raigeki nega Raigeki adversário e destrói monstros rivais',()=>{
 const game=fixture(),a=game.players[11],b=game.players[22];
 a.hand=[card(12580477,'Raigeki','Spell Card',{ownerId:11,instanceId:'raigeki'})];
 a.field.monsters[0]=card(1,'Monstro A','Normal Monster',{ownerId:11,instanceId:'monster-a'});
 b.field.monsters[0]=card(2,'Monstro B','Normal Monster',{ownerId:22,instanceId:'monster-b'});
 b.field.spells[0]=card(42364257,'Anti Raigeki','Trap Card',{ownerId:22,instanceId:'anti-set',faceDown:true,setTurn:1});
 const raigeki=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(raigeki.ok,true,raigeki.reason);
 assert.equal(game.chain?.links?.at(-1)?.effectKey,'raigeki');
 const response=applyAction(game,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(response.ok,true,response.reason);
 assert.equal(game.chain,null);
 assert.equal(a.field.monsters[0],null);
 assert.equal(b.field.monsters[0]?.instanceId,'monster-b');
 assert.ok(b.graveyard.some(x=>x.id===42364257));
});
test('TP3: Anti Raigeki não responde a Dark Hole nem ao próprio Raigeki',()=>{
 const game=fixture(),b=game.players[22];
 b.field.spells[0]=card(42364257,'Anti Raigeki','Trap Card',{ownerId:22,instanceId:'anti-invalid',faceDown:true,setTurn:1});
 game.chain={id:'other',context:{kind:'effect',chainLinks:1,sourcePlayerId:11},links:[{id:'dark',playerId:11,effectKey:'dark_hole',speed:1,card:card(53129443,'Dark Hole','Spell Card',{ownerId:11})}],priorityPlayerId:22,consecutivePasses:0};
 assert.equal(applyAction(game,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
 game.chain.links[0]={id:'own',playerId:22,effectKey:'raigeki',speed:1,card:card(12580477,'Raigeki','Spell Card',{ownerId:22})};
 assert.equal(applyAction(game,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
