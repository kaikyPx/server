'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {getCardBanlistInfo}=require('../src/game/banlist');
const {PSV_ROWS,buildPsvCandidates}=require('../src/game/pharaohs-servant');
const c=(id,name,type='Normal Monster',race='Warrior')=>({id,name,type,card_type:type,race,level:4,atk:1000,def:1000,attribute:'DARK',first_tcg_date:'2002-10-20'});
const glass=()=>c(36868108,'Armored Glass','Trap Card','Normal');
const suppression=()=>c(12253117,'World Suppression','Trap Card','Normal');
const equip=()=>c(37120512,'Sword of Dark Destruction','Spell Card','Equip');
const field=()=>c(59197169,'Yami','Spell Card','Field');
function game(){const g=createGame({duelId:1567,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:Array.from({length:40},(_,i)=>c(39000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>c(49000+i,'B'+i))});for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.field.spells.fill(null);p.field.monsters.fill(null);p.field.fieldSpell=null;}g.activePlayerId=11;g.phase='MAIN1';g.turn=3;return g;}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)}: ${r.reason}`);return r;}
function pass(g){for(let i=0;g.chain&&i<5;i++)act(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function visibleAtk(g,id=11,slot=0){return viewFor(g,id).players[id].field.monsters[slot].atk;}
test('PSV: registros oficiais, sem duplicações, Imperial Order continua 0 cópias',()=>{
 assert.equal(PSV_ROWS.length,105);
 for(const card of [glass(),suppression()]){assert.equal(getEffectDefinition(card)?.kind,'trap');assert.ok(hasValidatedEffect(card));assert.ok(isApprovedGameCard(card));}
 assert.equal(buildPsvCandidates([glass(),suppression(),glass()],[glass(),suppression()]).length,2);
 assert.equal(getCardBanlistInfo(61740673,'Imperial Order').maxCopies,0);
});
test('Armadilhas não podem ativar fora de seus gatilhos',()=>{const g=game();g.players[22].field.spells[0]={...glass(),ownerId:22,instanceId:'glass',faceDown:true,setTurn:1};g.players[22].field.spells[1]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};for(let slot=0;slot<2;slot++)assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot}).ok,false);});
test('World Suppression: responde a Magia de Campo aberta na zona, nega bônus só até fim do turno',()=>{
 const g=game();g.players[11].field.monsters[0]={...c(11,'Mago','Normal Monster','Spellcaster'),ownerId:11,instanceId:'mage',faceDown:false};
 g.players[22].field.spells[0]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];act(g,11,{type:'SET',handIndex:0,faceDown:false});
 assert.equal(g.chain?.context?.kind,'fieldSpell');
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(visibleAtk(g),1000);assert.ok(g.players[11].field.fieldSpell);assert.equal(g.players[22].graveyard.some(x=>x.id===12253117),true);
 g.turn=4;assert.equal(visibleAtk(g),1200);
});
test('World Suppression: não afeta outra Magia de Campo ativada posteriormente',()=>{
 const g=game();g.players[22].field.spells[0]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];act(g,11,{type:'SET',handIndex:0,faceDown:false});act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(g.psvWorldSuppression?.turn,3);g.players[11].field.fieldSpell={...field(),ownerId:11,instanceId:'new-field',faceDown:false,activated:true};
 assert.equal(g.psvWorldSuppression.instanceId==='new-field',false);
});
test('World Suppression: Magia de Campo Baixada não cria resposta antes de ser ativada',()=>{
 const g=game();g.players[22].field.spells[0]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];act(g,11,{type:'SET',handIndex:0,faceDown:true});assert.equal(g.chain,null);assert.equal(g.players[11].field.fieldSpell.faceDown,true);
 g.turn=4;act(g,11,{type:'ACTIVATE_FIELD_SPELL'});assert.equal(g.chain?.context?.kind,'fieldSpell');act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);assert.equal(g.psvWorldSuppression.turn,4);
});
test('Armored Glass: responde à ativação de Equipamento e suprime o bônus sem destruir Equip',()=>{
 const g=game();g.players[11].field.monsters[0]={...c(11,'Mago','Normal Monster','Spellcaster'),ownerId:11,instanceId:'mage',faceDown:false};
 g.players[22].field.spells[0]={...glass(),ownerId:22,instanceId:'glass',faceDown:true,setTurn:1};
 g.players[11].hand=[equip()];act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:'mage'}});
 assert.equal(g.chain?.links?.length,1);act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(visibleAtk(g),1000);assert.ok(g.players[11].field.spells.some(x=>x?.id===37120512));
 g.turn=4;assert.equal(visibleAtk(g),1400);
});
test('Armored Glass: não responde a ativação de Magia comum',()=>{
 const g=game();g.players[22].field.spells[0]={...glass(),ownerId:22,instanceId:'glass',faceDown:true,setTurn:1};g.players[11].hand=[c(55144522,'Pot of Greed','Spell Card','Normal')];
 act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(g.chain,null);assert.equal(g.psvArmoredGlassTurn,undefined);
});
test('Jinzo bloqueia Armored Glass e World Suppression',()=>{
 const g=game();g.players[11].field.monsters[0]={...c(77585513,'Jinzo','Effect Monster'),ownerId:11,instanceId:'jinzo',faceDown:false};
 g.players[22].field.spells[0]={...glass(),ownerId:22,instanceId:'glass',faceDown:true,setTurn:1};
 g.players[22].field.spells[1]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];act(g,11,{type:'SET',handIndex:0,faceDown:false});assert.equal(g.chain,null);
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:1}).ok,false);
});
test('World Suppression: janela multiplayer abre após os 700ms de revelação de campo',()=>{
 const {completePendingActivationReveal}=require('../src/game/duel.engine');const g=game();
 g.players[22].field.spells[0]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];const r=applyAction(g,11,{type:'SET',handIndex:0,faceDown:false},{deferSpellTrapReveal:true});
 assert.equal(r.ok,true);assert.ok(g.pendingActivationReveal);assert.equal(g.chain,null);
 const done=completePendingActivationReveal(g,g.pendingActivationReveal.id);assert.equal(done.ok,true);
 assert.equal(g.chain?.context?.kind,'fieldSpell');act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(g.psvWorldSuppression.turn,3);
});
test('Negação de World Suppression não afeta o campo do oponente já ativo',()=>{
 const g=game();g.players[22].field.fieldSpell={...field(),ownerId:22,instanceId:'rival-yami',faceDown:false,activated:true};
 g.players[22].field.monsters[0]={...c(22,'B Magician','Normal Monster','Spellcaster'),ownerId:22,instanceId:'mage2',faceDown:false};
 g.players[22].field.spells[0]={...suppression(),ownerId:22,instanceId:'world',faceDown:true,setTurn:1};
 g.players[11].hand=[field()];act(g,11,{type:'SET',handIndex:0,faceDown:false});act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});pass(g);
 assert.equal(visibleAtk(g,22,0),1200);
});
test('Armored Glass: Paralyzing Potion não bloqueia ataque no turno da negação',()=>{
 function scenario(suppress) {
   const g=game();g.phase='BATTLE';
   g.players[11].field.monsters[0]={...c(101,'Guerreiro'),ownerId:11,instanceId:'warrior',faceDown:false,position:'attack'};
   g.players[11].field.spells[0]={...c(50152549,'Paralyzing Potion','Spell Card','Equip'),ownerId:11,
     instanceId:'potion',faceDown:false,activated:true,equippedToInstanceId:'warrior'};
   if(suppress)g.psvArmoredGlassTurn=3;
   return {g, result:applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null})};
 }
 assert.equal(scenario(false).result.ok,false,'sem Armored Glass, o Equipamento impede atacar');
 const {g,result}=scenario(true);assert.equal(result.ok,true,result.reason);
 assert.equal(g.players[22].lifePoints,7000);
});
test('World Suppression: protege contra imunidade de The Legendary Fisherman concedida por Umi neste turno',()=>{
 function scenario(suppress) {
   const g=game();g.phase='BATTLE';
   g.players[11].field.monsters[0]={...c(101,'Guerreiro'),ownerId:11,instanceId:'warrior',faceDown:false,position:'attack'};
   g.players[22].field.monsters[0]={...c(3643300,'The Legendary Fisherman','Effect Monster'),ownerId:22,instanceId:'fisher',faceDown:false,position:'attack'};
   g.players[22].field.fieldSpell={...c(22702055,'Umi','Spell Card','Field'),ownerId:22,instanceId:'umi',faceDown:false,activated:true};
   if(suppress)g.psvWorldSuppression={turn:3,instanceId:'umi',cardId:22702055,ownerId:22};
   return applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
 }
 assert.equal(scenario(false).ok,false,'Umi impede escolher o Fisherman como alvo');
 const after=scenario(true);assert.equal(after.ok,true,after.reason);
});
