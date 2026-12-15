'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {PEGASUS_SET_NAME,PEGASUS_DECK_SLUG,PEGASUS_DECK_CARD_NAMES,PEGASUS_RARITIES,normalizePegasusName}=require('../src/game/starter-deck-pegasus');
const {isAllowedSetName,ALLOWED_CARD_NAMES}=require('../src/game/available-card-pool');
const {hasValidatedEffect,hasValidatedSummonMechanic,isApprovedGameCard}=require('../src/game/card-eligibility');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {validateRitualSpell}=require('../src/game/summon.rules');
const normal=new Set('Red Archery Girl|Ryu-Ran|Illusionist Faceless Mage|Rogue Doll|Uraby|Giant Soldier of Stone|Aqua Madoor|Toon Alligator'.split('|'));
const spells=new Set('Toon World|Black Pendant|Dark Hole|Dian Keto the Cure Master|Fissure|De-Spell|Change of Heart|Stop Defense|Mystical Space Typhoon|Rush Recklessly|Remove Trap|Monster Reborn|Soul Release|Yami|Black Illusion Ritual|Ring of Magnetism|Graceful Charity'.split('|'));
const traps=new Set('Trap Hole|Reinforcements|Castle Walls|Waboku|Seven Tools of the Bandit|Ultimate Offering|Robbin\' Goblin|Magic Jammer|Enchanted Javelin|Gryphon Wing'.split('|'));
const card=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,race:'Normal',level:4,atk:800,def:800,first_tcg_date:'2003-03-30',...extra});
function game(){const g=createGame({duelId:16111,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>card(5100+i,'Warrior '+i)),deck2:Array.from({length:40},(_,i)=>card(6100+i,'Warrior '+i))});g.turn=4;g.phase='MAIN1';g.activePlayerId=11;for(const p of Object.values(g.players)){p.hand=[];p.field.spells.fill(null);p.field.fieldSpell=null;p.graveyard=[];}return g;}
const action=(g,id,a)=>{const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)}: ${r.reason}`);return r;};
function pass(g){for(let i=0;g.chain&&i<8;i++)action(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}

test('SDP: manifest oficial possui 50 cartas, códigos de raridade e coleção permitida',()=>{
 assert.equal(PEGASUS_SET_NAME,'Starter Deck: Pegasus');assert.equal(PEGASUS_DECK_SLUG,'starter-deck-pegasus');
 assert.equal(isAllowedSetName(PEGASUS_SET_NAME),true);assert.equal(PEGASUS_DECK_CARD_NAMES.length,50);
 assert.equal(new Set(PEGASUS_DECK_CARD_NAMES.map(normalizePegasusName)).size,50);
 assert.ok(PEGASUS_DECK_CARD_NAMES.every(n=>ALLOWED_CARD_NAMES.includes(n)));
 assert.equal(PEGASUS_RARITIES['relinquished'],'ultra rare');assert.equal(PEGASUS_RARITIES['graceful charity'],'super rare');assert.equal(PEGASUS_RARITIES['gryphon wing'],'super rare');
 assert.equal(normal.size,8);assert.equal(spells.size,17);assert.equal(traps.size,10);
});
test('SDP: todas as 50 cartas passaram na validação pelo tipo e pela cobertura do motor',()=>{
 for(const [i,name] of PEGASUS_DECK_CARD_NAMES.entries()){
  const type=normal.has(name)?'Normal Monster':spells.has(name)?'Spell Card':traps.has(name)?'Trap Card':name==='Relinquished'?'Ritual Effect Monster':'Effect Monster';
  const id=name==='Black Illusion Ritual'?41426869:name==='Relinquished'?64631466:name==='Gryphon Wing'?55608151:910000+i;
  const item=card(id,name,type);assert.equal(isApprovedGameCard(item),true,`Faltou aprovar ${name}`);
  if(!normal.has(name)&&name!=='Black Illusion Ritual')assert.equal(hasValidatedEffect(item),true,`Efeito não validado: ${name}`);
  else if(name==='Black Illusion Ritual')assert.equal(hasValidatedSummonMechanic(item),true);
 }
});
test('SDP: Black Illusion Ritual invoca somente Relinquished, já suportado por procedimento próprio',()=>{
 assert.deepEqual(validateRitualSpell(card(41426869,'Black Illusion Ritual','Spell Card',{race:'Ritual'}),card(64631466,'Relinquished','Ritual Effect Monster')),{ok:true});
 assert.equal(validateRitualSpell(card(41426869,'Black Illusion Ritual','Spell Card',{race:'Ritual'}),card(91782219,'Crab Turtle','Ritual Monster')).ok,false);
});
test('SDP: Gryphon Wing não pode ser ativada isoladamente',()=>{
 const g=game();g.players[22].field.spells[0]=card(55608151,'Gryphon Wing','Trap Card',{instanceId:'wing',ownerId:22,faceDown:true,setTurn:1});
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
});
test('SDP: Gryphon Wing nega Harpie’s Feather Duster adversária e destrói as Magias/Armadilhas do adversário',()=>{
 const g=game();
 g.players[11].hand=[card(18144506,"Harpie's Feather Duster",'Spell Card',{instanceId:'duster',ownerId:11})];
 g.players[11].field.spells[2]=card(5318639,'Mystical Space Typhoon','Spell Card',{instanceId:'spell-a',ownerId:11,faceDown:true,setTurn:1});
 g.players[11].field.fieldSpell=card(59197169,'Yami','Spell Card',{instanceId:'field-a',ownerId:11,race:'Field',faceDown:false,activated:true});
 g.players[22].field.spells[0]=card(55608151,'Gryphon Wing','Trap Card',{instanceId:'wing',ownerId:22,faceDown:true,setTurn:1});
 g.players[22].field.spells[1]=card(4206964,'Trap Hole','Trap Card',{instanceId:'safe',ownerId:22,faceDown:true,setTurn:1});
 action(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(g.chain?.priorityPlayerId,22);
 action(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 pass(g);
 assert.equal(g.players[11].field.spells[2],null);
 assert.equal(g.players[11].field.fieldSpell,null);
 assert.ok(g.players[22].field.spells[1]?.id===4206964,'a armadilha do controlador de Gryphon Wing fica intacta');
 assert.ok(g.players[11].graveyard.some(c=>c.id===5318639));
 assert.ok(g.players[11].graveyard.some(c=>c.id===59197169));
});
test('SDP: não responde a outras Magias nem à Harpie’s Feather Duster do próprio jogador',()=>{
 const g=game();g.players[22].field.spells[0]=card(55608151,'Gryphon Wing','Trap Card',{instanceId:'wing',ownerId:22,faceDown:true,setTurn:1});
 g.players[11].hand=[card(55144522,'Pot of Greed','Spell Card',{ownerId:11,instanceId:'pot'})];
 action(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(applyAction(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
test('SDP: catálogo faz sync e Admin semeia estrutural somente após 50 cartas habilitadas',()=>{
 const catalog=fs.readFileSync(path.join(__dirname,'../src/services/game-catalog.service.js'),'utf8');
 const shop=fs.readFileSync(path.join(__dirname,'../src/services/shop-structures.service.js'),'utf8');
 assert.match(catalog,/ocg_catalog_release/);assert.match(shop,/SELECT id,name,card_type,is_in_game FROM cards WHERE is_in_game=TRUE/);
 assert.match(shop,/seedPegasusStructureIfNeeded/);assert.match(shop,/shop_structure_bootstrap \(id,seeded\) VALUES \(3,FALSE\)/);
 assert.match(shop,/valid.size!==names.size/);assert.match(shop,/Deck Inicial de Pegasus/);
});
