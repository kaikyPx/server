'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JOEY_SET_NAME,JOEY_DECK_CARD_NAMES,JOEY_CARD_RARITIES,JOEY_FUSION_NAMES,normalizeJoeyCardName}=require('../src/game/starter-deck-joey');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {isAllowedSetName}=require('../src/game/available-card-pool');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const normal=new Set(['Red-Eyes Black Dragon','Swordsman of Landstar','Baby Dragon','Spirit of the Harp','Island Turtle',
  'Flame Manipulator','Masaki the Legendary Swordsman','7 Colored Fish','Armored Lizard','Darkfire Soldier #1','Sky Scout']);
const fusions=new Set(JOEY_FUSION_NAMES);
const spells=new Set(['Malevolent Nuzzler','Dark Hole','Dian Keto the Cure Master','Fissure','De-Spell',
  'Change of Heart','Block Attack','Giant Trunade','The Reliable Guardian','Remove Trap',
  'Monster Reborn','Polymerization','Mountain','Dragon Treasure','Eternal Rest','Shield & Sword','Scapegoat']);
const traps=new Set(['Just Desserts','Trap Hole','Reinforcements','Castle Walls','Waboku',
  'Ultimate Offering','Seven Tools of the Bandit','Fake Trap','Reverse Trap']);
const effect=new Set(JOEY_DECK_CARD_NAMES.filter(n=>!normal.has(n)&&!fusions.has(n)&&!spells.has(n)&&!traps.has(n)));
function card(id,name,type='Normal Monster',ownerId=11){return {id,name,type,ownerId,atk:1000,def:1000,level:4,race:'Warrior',attribute:'EARTH',imageUrl:null,description:''};}
function fixture(){const game=createGame({duelId:92101,user1:{id:11,username:'Joey'},user2:{id:22,username:'Rival'},deck1:Array.from({length:40},(_,i)=>card(5000+i,'Joey filler')),deck2:Array.from({length:40},(_,i)=>card(6000+i,'Rival filler','Normal Monster',22))});game.turn=2;game.phase='MAIN1';game.activePlayerId=11;return game;}

test('SDJ: lista oficial tem 50 cartas sem duplicatas, duas Fusões e raridades oficiais',()=>{
 assert.equal(JOEY_SET_NAME,'Starter Deck: Joey');
 assert.equal(isAllowedSetName(JOEY_SET_NAME),true);
 assert.equal(JOEY_DECK_CARD_NAMES.length,50);
 assert.equal(new Set(JOEY_DECK_CARD_NAMES.map(normalizeJoeyCardName)).size,50);
 assert.equal(fusions.size,2);
 assert.equal(JOEY_CARD_RARITIES['red eyes black dragon'],'ultra rare');
 assert.equal(JOEY_CARD_RARITIES['penguin soldier'],'super rare');
 assert.equal(JOEY_CARD_RARITIES['scapegoat'],'super rare');
});
test('SDJ: cartas normais, Fusões e cada efeito ficam liberados apenas quando há cobertura validada',()=>{
 assert.equal(normal.size+fusions.size+spells.size+traps.size+effect.size,50);
 for(const [i,name] of JOEY_DECK_CARD_NAMES.entries()){
   const type=normal.has(name)?'Normal Monster':fusions.has(name)?'Fusion Monster':spells.has(name)?'Spell Card':traps.has(name)?'Trap Card':'Effect Monster';
   const id=name==='Swordsman of Landstar'?3573512:name==='Scapegoat'?73915051:name==='Penguin Soldier'?93920745:name==='Thousand Dragon'?41462083:name==='Flame Swordsman'?45231177:name==='Polymerization'?24094653:800000+i;
   const candidate={id,name,card_type:type,first_tcg_date:'2003-03-30'};
   assert.equal(isApprovedGameCard(candidate),true,`Não aprovado: ${name} (${type})`);
   if(!normal.has(name)&&!fusions.has(name)&&name!=='Polymerization')assert.equal(hasValidatedEffect(candidate),true,`Efeito sem testes: ${name}`);
 }
});
test('SDJ: Scapegoat invoca quatro fichas em Defesa com ATK/DEF 0 e bloqueia Invocação-Normal em Ataque',()=>{
 const game=fixture();game.players[11].hand=[{...card(73915051,'Scapegoat','Spell Card'),instanceId:'scapegoat-one'}];
 const r=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,true,r.reason);
 const tokens=game.players[11].field.monsters.filter(c=>c?.name==='Sheep Token');
 assert.equal(tokens.length,4);
 assert.ok(tokens.every(c=>c.isToken&&c.position==='defense'&&c.faceDown===false&&c.atk===0&&c.def===0));
 game.players[11].hand=[card(813,'Warrior','Normal Monster')];
 const summon=applyAction(game,11,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});
 assert.equal(summon.ok,false);
 assert.match(summon.reason,/Scapegoat/);
});
test('SDJ: Scapegoat exige quatro espaços e não pode ser ativado após Invocação-Normal',()=>{
 const game=fixture();game.players[11].joeySummonedThisTurn=true;
 game.players[11].hand=[{...card(73915051,'Scapegoat','Spell Card'),instanceId:'goat-2'}];
 let r=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,false);
 game.players[11].joeySummonedThisTurn=false;
 for(let i=0;i<2;i++)game.players[11].field.monsters[i]={...card(777+i,'Warrior'),instanceId:`occupied${i}`,faceDown:false,position:'attack'};
 r=applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(r.ok,false);
});
test('SDJ: Penguin Soldier seleciona até dois monstros e devolve ao dono, não ao controlador',()=>{
 const game=fixture();
 const penguin={...card(93920745,'Penguin Soldier','Flip Effect Monster'),instanceId:'penguin',faceDown:true,position:'defense',summonedThisTurn:false};
 game.players[11].field.monsters[0]=penguin;
 game.players[22].field.monsters[0]={...card(81,'Rival 1','Normal Monster',22),instanceId:'rival-a',position:'attack',faceDown:false};
 game.players[22].field.monsters[1]={...card(82,'Rival 2','Normal Monster',22),instanceId:'rival-b',position:'attack',faceDown:false};
 const flipped=applyAction(game,11,{type:'FLIP_SUMMON',slot:0});
 assert.equal(flipped.ok,true,flipped.reason);
 const pending=game.pendingChoice;
 assert.ok(pending, 'o painel dos dois alvos precisa aparecer');
 assert.equal(pending.filterKey,'penguin_soldier_bounce');
 assert.equal(pending.maxSelect,2);
 const ids=pending.candidates.filter(c=>c.ownerId===22).map(c=>c.choiceId);
 const result=applyAction(game,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids});
 assert.equal(result.ok,true,result.reason);
 assert.equal(game.players[22].field.monsters[0],null);
 assert.equal(game.players[22].field.monsters[1],null);
 assert.ok(game.players[22].hand.some(c=>c.name==='Rival 1'));
 assert.ok(game.players[22].hand.some(c=>c.name==='Rival 2'));
});
test('SDJ: importação e deck estrutural João usam flag de migração separada e Extra Deck para Fusões',()=>{
 const shop=fs.readFileSync(path.join(__dirname,'../src/services/shop-structures.service.js'),'utf8');
 const catalog=fs.readFileSync(path.join(__dirname,'../src/services/game-catalog.service.js'),'utf8');
 assert.match(catalog,/ocg_catalog_release/);
 assert.match(shop,/SELECT id,name,card_type,frame_type,is_in_game FROM cards WHERE is_in_game=TRUE/);
 assert.match(shop,/seedJoeyStructureIfNeeded/);
 assert.match(shop,/shop_structure_bootstrap \(id,seeded\) VALUES \(2,FALSE\)/);
 assert.match(shop,/JOEY_FUSION_NAMES/);
});

test('SDJ: Penguin Soldier devolve Fusões ao Extra Deck e fichas deixam o duelo',()=>{
 const game=fixture();
 game.players[11].field.monsters[0]={...card(93920745,'Penguin Soldier','Flip Effect Monster'),instanceId:'penguin-extra',faceDown:true,position:'defense',summonedThisTurn:false};
 game.players[22].field.monsters[0]={...card(45231177,'Flame Swordsman','Fusion Monster',22),instanceId:'joey-fusion-test',faceDown:false,position:'attack'};
 game.players[22].field.monsters[1]={...card(0,'Sheep Token','Token Monster',22),instanceId:'joey-token-test',isToken:true,faceDown:false,position:'defense'};
 const before=game.players[22].hand.length;
 assert.equal(applyAction(game,11,{type:'FLIP_SUMMON',slot:0}).ok,true);
 const ids=game.pendingChoice.candidates.filter(item=>item.ownerId===22).map(item=>item.choiceId);
 assert.equal(ids.length,2);
 const response=applyAction(game,11,{type:'RESOLVE_PENDING_CHOICE',choiceIds:ids});
 assert.equal(response.ok,true,response.reason);
 assert.ok(game.players[22].extraDeck.some(item=>item.id===45231177));
 assert.equal(game.players[22].hand.length,before,'Fusão e Ficha não são adicionadas à mão');
 assert.equal(game.players[22].field.monsters[0],null);
 assert.equal(game.players[22].field.monsters[1],null);
});

test('SDJ: Scapegoat permite baixar monstro sem virar e Sheep Token não é Tributo no próximo turno',()=>{
 const game=fixture();
 game.players[11].hand=[{...card(73915051,'Scapegoat','Spell Card'),instanceId:'goat-set'}];
 assert.equal(applyAction(game,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,true);
 game.players[11].hand=[{...card(899,'Monstro de Teste'),instanceId:'monstro-set'}];
 const placed=applyAction(game,11,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[]});
 assert.equal(placed.ok,true,placed.reason);
 assert.ok(game.players[11].field.monsters.some(item=>item?.id===899&&item.faceDown));
 game.turn+=2;
 game.players[11].normalSummoned=false;
 game.players[11].hand=[{...card(990,'Monstro Grande'),instanceId:'monster-big',level:6}];
 const sacrifice=applyAction(game,11,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[0]});
 assert.equal(sacrifice.ok,false);
 assert.match(sacrifice.reason,/Fichas de Ovelha/);
});
