'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasImplementedEffect, hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { validateRitualSpell, parseFusionRecipe } = require('../src/game/summon.rules');
const {
 SET_NAME, SET_SLUG, TOURNAMENT_CARDS_PER_PACK, TOURNAMENT_CHIPS_PRICE,
 TOURNAMENT_PACK_2_NAMES, TOURNAMENT_PACK_2_RARITIES, buildTournamentPack2Candidates
} = require('../src/game/tournament-pack-2');
const { getBoosterCover } = require('../src/game/booster-cover-art');
function card(id,name,type='Normal Monster',o={}) {
 return { id,name,type,card_type:type,atk:1000,def:1000,level:4,race:'Warrior',attribute:'EARTH',imageUrl:null, ...o };
}
function fixture() {
 const deck1=Array.from({length:40},(_,i)=>card(9900000+i,`A ${i}`,'Normal Monster',{ownerId:11,instanceId:`dA${i}`}));
 const deck2=Array.from({length:40},(_,i)=>card(9800000+i,`B ${i}`,'Normal Monster',{ownerId:22,instanceId:`dB${i}`}));
 const game=createGame({duelId:99122,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bruno'},deck1,deck2});
 game.turn=2;game.phase='MAIN1';game.activePlayerId=11;
 for (const id of game.playerOrder){ const p=game.players[id];p.hand=[];p.normalSummoned=false;p.field.monsters.fill(null);p.field.spells.fill(null); }
 return game;
}
test('TP2 contém precisamente 30 cartas: 15 comuns, 10 raras, 4 super-raras, 1 ultra-rara',()=>{
 assert.equal(SET_NAME,'Tournament Pack: 2nd Season');
 assert.equal(SET_SLUG,'tournament-pack-2nd-season');
 assert.equal(TOURNAMENT_PACK_2_NAMES.length,30);
 assert.deepEqual(TOURNAMENT_PACK_2_NAMES.reduce((a,n)=>(a[TOURNAMENT_PACK_2_RARITIES[n]]=(a[TOURNAMENT_PACK_2_RARITIES[n]]||0)+1,a),{}),{'ultra rare':1,'super rare':4,rare:10,common:15});
 assert.equal(TOURNAMENT_CARDS_PER_PACK,3);
 assert.equal(TOURNAMENT_CHIPS_PRICE,10);
 const cover=getBoosterCover(SET_SLUG);assert.match(cover,/^\/assets\/packs\/[a-z0-9-]+\.svg$/);
 assert.match(fs.readFileSync(path.join(__dirname,'../frontend/public',cover),'utf8'),/<svg/);
});
test('TP2 concilia cartas remotas e locais por nome oficial sem incluir outras coleções',()=>{
 const names=TOURNAMENT_PACK_2_NAMES;
 const local=names.map((name,i)=>({id:900000+i,name}));
 const remote=local.slice(0,16).map(row=>({...row,sets:[{setName:SET_NAME}]}));
 remote.push({id:99999,name:'Obelisk'});
 const result=buildTournamentPack2Candidates(remote,local);
 assert.equal(result.length,30);
 assert.equal(new Set(result.map(x=>x.id)).size,30);
 assert.equal(result.find(x=>x.name==='Morphing Jar').rarity,'ultra rare');
 assert.ok(result.every(x=>x.weight>0));
 assert.equal(buildTournamentPack2Candidates([],[]).length,0);
});
test('TP2: Soul of the Pure recupera exatamente 800 LP',()=>{
 const game=fixture();game.players[11].lifePoints=6100;
 game.players[11].hand=[card(47852924,'Soul of the Pure','Spell Card',{ownerId:11,instanceId:'soul'})];
 const result=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(result.ok,true,result.reason);assert.equal(game.players[11].lifePoints,6900);
 assert.ok(game.players[11].graveyard.some(x=>x.id===47852924));
});
test('TP2: Exile of the Wicked destrói Demônios dos dois lados, preserva outros tipos',()=>{
 const game=fixture();
 game.players[11].hand=[card(26725158,'Exile of the Wicked','Spell Card',{ownerId:11,instanceId:'exile'})];
 game.players[11].field.monsters[0]=card(1,'Fiend A','Normal Monster',{race:'Fiend',ownerId:11,instanceId:'fiendA'});
 game.players[22].field.monsters[1]=card(2,'Fiend B','Normal Monster',{race:'Fiend',ownerId:22,instanceId:'fiendB'});
 game.players[22].field.monsters[2]=card(3,'Dragon C','Normal Monster',{race:'Dragon',ownerId:22,instanceId:'dragonC'});
 const result=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(result.ok,true,result.reason);
 assert.equal(game.players[11].field.monsters[0],null);
 assert.equal(game.players[22].field.monsters[1],null);
 assert.equal(game.players[22].field.monsters[2]?.instanceId,'dragonC');
});
test('TP2: Morphing Jar descarta as mãos dos dois e compra 5 para cada um ao virar',()=>{
 const game=fixture();const a=game.players[11],b=game.players[22];
 a.hand=[card(71,'From Hand A','Normal Monster',{ownerId:11,instanceId:'hand-a'})];
 b.hand=[card(72,'From Hand B','Normal Monster',{ownerId:22,instanceId:'hand-b'})];
 a.field.monsters[0]=card(33508719,'Morphing Jar','Flip Effect Monster',{ownerId:11,instanceId:'morph',race:'Rock',faceDown:true,position:'defense',setTurn:0});
 const result=applyAction(game,11,{type:'FLIP_SUMMON',slot:0});
 assert.equal(result.ok,true,result.reason);
 assert.ok(a.graveyard.some(x=>x.instanceId==='hand-a'));
 assert.ok(b.graveyard.some(x=>x.instanceId==='hand-b'));
 assert.equal(a.hand.length,5);assert.equal(b.hand.length,5);
});
test('TP2: Dragon Seeker, ao ser Invocado normalmente, oferece Dragão aberto como alvo e destrói o escolhido',()=>{
 const game=fixture();const a=game.players[11],b=game.players[22];
 a.hand=[card(28563545,'Dragon Seeker','Effect Monster',{ownerId:11,instanceId:'seeker',atk:1000,def:1000,race:'Fiend'})];
 b.field.monsters[0]=card(7001,'Dragão Azul','Normal Monster',{ownerId:22,instanceId:'dragon-target',race:'Dragon'});
 b.field.monsters[1]=card(7002,'Dragão Oculto','Normal Monster',{ownerId:22,instanceId:'dragon-hidden',race:'Dragon',faceDown:true,position:'defense'});
 const result=applyAction(game,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(result.ok,true,result.reason);
 assert.equal(game.pendingChoice?.effectKey,'dragon_seeker');
 assert.equal(game.pendingChoice?.candidates?.length,1);
 const choice=game.pendingChoice.candidates[0];
 assert.equal(choice.card.instanceId,'dragon-target');
 const chosen=applyAction(game,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:choice.choiceId});
 assert.equal(chosen.ok,true,chosen.reason);
 assert.equal(b.field.monsters[0],null);
 assert.equal(b.field.monsters[1]?.instanceId,'dragon-hidden');
 assert.equal(game.pendingChoice,null);
});
test('TP2: Call of the Grave responde somente a Monster Reborn adversário e impede a ressurreição',()=>{
 const game=fixture();const a=game.players[11],b=game.players[22];
 a.graveyard=[card(123,'Graveyard target','Normal Monster',{ownerId:11,instanceId:'revive-target'})];
 a.hand=[card(83764718,'Monster Reborn','Spell Card',{ownerId:11,instanceId:'reborn'})];
 b.field.spells[0]=card(16970158,'Call of the Grave','Trap Card',{ownerId:22,instanceId:'call',faceDown:true,setTurn:1});
 const source=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'graveyard',index:0,instanceId:'revive-target'}});
 assert.equal(source.ok,true,source.reason);
 assert.equal(game.chain?.links?.at(-1)?.effectKey,'monster_reborn');
 const resp=applyAction(game,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(resp.ok,true,resp.reason);
 assert.equal(a.field.monsters.filter(Boolean).length,0);
 assert.ok(b.graveyard.some(c=>c.id===16970158));
});
test('TP2: Mystical Sheep #1 substitui exatamente um material nomeado de Fusão',()=>{
 const {validateFusionMaterials}=require('../src/game/summon.rules');
 const fusion=card(56413937,'Warrior of Tradition','Fusion Monster');
 const headhuntress=card(1001,'Beautiful Headhuntress');
 const sonic=card(1002,'Sonic Maid');
 const sheep=card(30451366,'Mystical Sheep #1','Effect Monster');
 assert.equal(validateFusionMaterials(fusion,[sheep,headhuntress]).ok,true);
 assert.equal(validateFusionMaterials(fusion,[sheep,sonic]).ok,true);
 assert.equal(validateFusionMaterials(fusion,[sheep,sheep]).ok,false);
});
test('TP2: novos Rituais e Fusão mantêm receitas corretas, sem materiais inventados',()=>{
 const ritualPairs=[[3627449,'Skull Guardian',43694075,"Novox's Prayer"],[99721536,'Dokurorider',31066283,'Revival of Dokurorider']];
 for(const [id,name,spellId,spellName] of ritualPairs){
  const ritual=card(id,name,'Ritual Monster',{level:7});const spell=card(spellId,spellName,'Spell Card');
  assert.equal(validateRitualSpell(spell,ritual).ok,true,name);
  assert.equal(validateRitualSpell(spell,card(333,'Wrong','Ritual Monster')).ok,false,name);
 }
 const fusion=card(56413937,'Warrior of Tradition','Fusion Monster');
 const materialNames=JSON.stringify(parseFusionRecipe(fusion)).toLowerCase();
 assert.match(materialNames,/sonic maid/);assert.match(materialNames,/beautiful headhuntress/);
});

test('TP2: 6 efeitos estão registrados e aprovados no motor',()=>{
 const effects=[[33508719,'Morphing Jar','Flip Effect Monster','morphing_jar'],[28563545,'Dragon Seeker','Effect Monster','dragon_seeker'],[30451366,'Mystical Sheep #1','Effect Monster','mystical_sheep_1'],[26725158,'Exile of the Wicked','Spell Card','exile_of_the_wicked'],[16970158,'Call of the Grave','Trap Card','call_of_the_grave'],[47852924,'Soul of the Pure','Spell Card','soul_of_the_pure']];
 for (const [id,name,type,key] of effects){
  const c=card(id,name,type,{first_tcg_date:'2002-10-01'});
  assert.equal(getEffectDefinition(c)?.key,key);
  assert.ok(hasImplementedEffect(c),name);
  assert.ok(hasValidatedEffect(c),name);
  assert.ok(isApprovedGameCard(c),name);
 }
});
