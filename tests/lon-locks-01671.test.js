'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {CURATED_FUSION_MONSTER_IDS,CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const {validateFusionMaterials}=require('../src/game/summon.rules');
const MASK=29549364, WARRIOR=86099788, JOWGEN=41855169, MARY=71466592;
const card=(id,name,type='Effect Monster',props={})=>({id,name,type,card_type:type,atk:1400,def:1000,level:4,attribute:'EARTH',race:'Warrior',first_tcg_date:'2003-03-01',...props});
function setup(){
 const deck=x=>Array.from({length:40},(_,i)=>card(x*5000+i,'Normal '+x+' '+i,'Normal Monster',{instanceId:`deck-${x}-${i}`}));
 const g=createGame({duelId:1671,user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;
}
const onField=(g,who,slot,id,name,props={})=>{
 const x=card(id,name,props.type||'Effect Monster',{instanceId:`field-${who}-${slot}`,ownerId:who,position:'attack',faceDown:false,summonMethod:'normal',...props});
 g.players[who].field.monsters[slot]=x;return x;
};
function maskOn(g,who=2){g.players[who].field.spells[0]=card(MASK,'Mask of Restrict','Trap Card',{race:'Continuous',ownerId:who,instanceId:`mask-${who}`,activated:true,faceDown:false});}
function warriorOn(g,who=2){return onField(g,who,0,WARRIOR,'The Last Warrior from Another Planet',{type:'Fusion Monster',summonMethod:'fusion',properlySummoned:true,atk:2350,def:2300,level:7});}
function ok(g,who,action){const r=applyAction(g,who,action);assert.equal(r.ok,true,`${action.type}: ${r.reason}`);return r;}
function settle(g){for(let n=0;n<14&&g.chain;n++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function prepareFusion(g){const p=g.players[1];p.extraDeck=[card(WARRIOR,'The Last Warrior from Another Planet','Fusion Monster',{atk:2350,def:2300,level:7,instanceId:'extra-warrior'})];p.hand=[card(24094653,'Polymerization','Spell Card',{instanceId:'poly-1',ownerId:1}),card(88472456,'Zombyra the Dark','Effect Monster',{instanceId:'mat-z',ownerId:1}),card(71466592,'Maryokutai','Effect Monster',{instanceId:'mat-m',ownerId:1})];}
function fusion(g){return ok(g,1,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellHandIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});}

test('01671: somente passcodes aprovados e receita de Fusao reconhecidos no LON',()=>{
 for(const [id,name,key,type] of [[MASK,'Mask of Restrict','mask_of_restrict','Trap Card'],[WARRIOR,'The Last Warrior from Another Planet','the_last_warrior_from_another_planet','Fusion Monster'],[71466592,'Maryokutai','maryokutai','Effect Monster']]){
  const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);
  assert.equal(VERIFIED_EFFECT_IDS[name],id);assert.equal(hasValidatedEffect(card(id+1,name,type)),false);
 }
 assert.ok(CURATED_CARD_IDS.includes(MASK));assert.ok(CURATED_CARD_IDS.includes(MARY));assert.ok(CURATED_CARD_IDS.includes(WARRIOR));assert.ok(CURATED_FUSION_MONSTER_IDS.includes(WARRIOR));
 const candidates=buildLonCandidates([],[card(MASK,'Traduzida','Trap Card',{is_in_game:true}),card(WARRIOR,'Tradução','Fusion Monster',{is_in_game:true}),card(71466592,'Maryokutai','Effect Monster',{is_in_game:true})]);
 assert.deepEqual(candidates.map(x=>x.id).sort(),[MASK,WARRIOR,71466592].sort());
 const fusionCard=card(WARRIOR,'The Last Warrior from Another Planet','Fusion Monster');
 assert.equal(validateFusionMaterials(fusionCard,[card(88472456,'Zombyra the Dark'),card(71466592,'Maryokutai')]).ok,true);
 assert.equal(validateFusionMaterials(fusionCard,[card(88472456,'Zombyra the Dark'),card(1,'Outra Carta')]).ok,false);
});

test('Mask of Restrict: bloqueia Invocacao-Tributo sem consumir mao ou monstros',()=>{
 const g=setup();maskOn(g);const p=g.players[1];onField(g,1,1,44,'Sacrificio');
 p.hand=[card(45,'Alto Nivel','Effect Monster',{level:6,instanceId:'lv6'})];const before=p.hand.length;
 const r=applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[1]});assert.equal(r.ok,false);
 assert.match(r.reason,/Mask of Restrict/);assert.equal(p.hand.length,before);assert.equal(p.field.monsters[1].id,44);assert.equal(p.graveyard.length,0);
});

test('Mask of Restrict: afeta ambos os jogadores mas permite Invocacao Normal sem Tributo e Colocacao',()=>{
 const g=setup();maskOn(g);const p=g.players[1];p.hand=[card(50,'Nivel 4','Normal Monster',{level:4,instanceId:'normal4'})];
 ok(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});assert.equal(p.field.monsters.some(m=>m?.id===50),true);
 const h=setup();maskOn(h,1);h.activePlayerId=2;onField(h,2,2,66,'S');h.players[2].hand=[card(67,'Nivel 7','Effect Monster',{level:7})];
 assert.equal(applyAction(h,2,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[2]}).ok,false);
});

test('Mask of Restrict: impede Gate Guardian, evolucao Petit Moth e Toon sem pagar custos',()=>{
 const g=setup();maskOn(g);g.players[1].hand=[card(25833572,'Gate Guardian','Effect Monster')];
 const r=applyAction(g,1,{type:'GATE_GUARDIAN_SUMMON',handIndex:0});assert.equal(r.ok,false);assert.match(r.reason,/Mask of Restrict/);
 const h=setup();maskOn(h);assert.match(applyAction(h,1,{type:'MOTH_EVOLUTION_SUMMON',handIndex:0}).reason,/Mask of Restrict/);
 const i=setup();maskOn(i);i.players[1].hand=[card(15270885,'Toon Summoned Skull','Effect Monster',{level:6})];
 i.players[1].field.spells[1]=card(15259703,'Toon World','Spell Card',{activated:true,faceDown:false});
 const toon=applyAction(i,1,{type:'TOON_SUMMON',handIndex:0,tributeSlots:[2],position:'attack'});
 assert.equal(toon.ok,false);assert.match(toon.reason,/Mask of Restrict/);
});

test('Mask of Restrict: efeitos que exigem Tributo nao pagam custo nem abrem escolha',()=>{
 const g=setup();maskOn(g);onField(g,1,0,95727991,'Catapult Turtle');onField(g,1,1,20,'Tributo');
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,target:{ownerId:1,zone:'monster',slot:1}});
 assert.equal(r.ok,false);assert.match(r.reason,/Mask of Restrict/);assert.equal(g.players[1].graveyard.length,0);
 const h=setup();maskOn(h);onField(h,1,0,91869203,'Amazoness Archer');onField(h,1,1,21,'M1');onField(h,1,2,22,'M2');
 assert.equal(applyAction(h,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0,lonTributeSlots:[1,2]}).ok,false);
 assert.equal(h.players[1].graveyard.length,0);
});

test('Mask of Restrict: nao impede descarte de cartas e deixa de funcionar quando Jinzo suprime Armadilhas',()=>{
 const g=setup();maskOn(g);onField(g,1,0,41855169,'Jowgen the Spiritualist');
 g.players[1].hand=[card(1,'Descarte','Normal Monster',{ownerId:1})];ok(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});settle(g);
 assert.equal(g.players[1].hand.length,0);
 const h=setup();maskOn(h);onField(h,2,2,77585513,'Jinzo');onField(h,1,1,44,'Sacrificio');h.players[1].hand=[card(45,'Nível 6','Effect Monster',{level:6})];
 const r=applyAction(h,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[1]});assert.equal(r.ok,true,r.reason);
});

test('Mask of Restrict: pode ser ativada de Armadilha colocada e para ao ser destruida',()=>{
 const g=setup();g.players[1].field.spells[0]=card(MASK,'Mask of Restrict','Trap Card',{race:'Continuous',ownerId:1,faceDown:true,activated:false,setTurn:3,instanceId:'mask-1'});
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});settle(g);
 assert.equal(g.players[1].field.spells[0].activated,true);
 g.players[1].hand=[card(88,'Alto','Effect Monster',{level:6})];onField(g,1,1,99,'S');
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[1]}).ok,false);
 g.players[1].field.spells[0]=null;
 const r=applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[1]});assert.equal(r.ok,true,r.reason);
});

test('The Last Warrior: Fusao valida destroi somente monstros proprios, nunca os do adversario',()=>{
 const g=setup();prepareFusion(g);onField(g,1,2,111,'Seu aliado');onField(g,1,3,112,'Seu outro aliado');onField(g,2,1,113,'Monstro adversario');
 fusion(g);settle(g);
 assert.equal(g.players[1].field.monsters.filter(Boolean).length,1);
 assert.equal(g.players[1].field.monsters.find(Boolean).id,WARRIOR);
 assert.equal(g.players[2].field.monsters[1].id,113);
 assert.ok(g.players[1].graveyard.some(c=>c.id===111));assert.ok(g.players[1].graveyard.some(c=>c.id===112));
 assert.equal(g.players[1].extraDeck.length,0);assert.equal(g.players[1].hand.length,0);
});

test('The Last Warrior: nao aceita fusao com material errado e nao consome nada',()=>{
 const g=setup();prepareFusion(g);g.players[1].hand[2]=card(99,'Material Falso','Normal Monster',{instanceId:'falso',ownerId:1});
 const r=applyAction(g,1,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellHandIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});
 assert.equal(r.ok,false);assert.equal(g.players[1].hand.length,3);assert.equal(g.players[1].extraDeck.length,1);
});

test('The Last Warrior: impede Invocacao-Normal, Virar, Especial e Fusao sem consumir recursos',()=>{
 const g=setup();warriorOn(g,2);g.players[1].hand=[card(150,'Normal','Normal Monster',{level:4,instanceId:'hand-n'}),card(45894482,'Gilasaurus','Effect Monster',{level:3,instanceId:'hand-g'})];
 const normal=applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});assert.equal(normal.ok,false);
 const special=applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:1,position:'attack'});assert.equal(special.ok,false);
 assert.equal(g.players[1].hand.length,2);
 onField(g,1,1,115,'Virado',{faceDown:true,position:'defense',summonedThisTurn:false,setTurn:1});
 assert.equal(applyAction(g,1,{type:'FLIP_SUMMON',slot:1}).ok,false);
 prepareFusion(g);assert.equal(applyAction(g,1,{type:'FUSION_SUMMON',extraIndex:0,fusionSpellHandIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'}).ok,false);
 assert.equal(g.players[1].hand.length,3);
});

test('The Last Warrior: permite Colocar monstro em Defesa face-down e nao o destrói imediatamente',()=>{
 const g=setup();warriorOn(g,2);g.players[1].hand=[card(151,'Monstro','Normal Monster',{level:4,ownerId:1})];
 ok(g,1,{type:'SUMMON',handIndex:0,position:'defense',tributeSlots:[]});
 assert.ok(g.players[1].field.monsters.some(c=>c?.id===151 && c.faceDown));
});

test('The Last Warrior: efeito contínuo é ignorado face-down ou sob Skill Drain',()=>{
 const a=setup();const source=warriorOn(a,2);source.faceDown=true;a.players[1].hand=[card(155,'Normal','Normal Monster',{ownerId:1})];
 assert.equal(applyAction(a,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]}).ok,true);
 const b=setup();warriorOn(b,2);b.players[1].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{race:'Continuous',ownerId:1,faceDown:false,activated:true});
 b.players[1].hand=[card(156,'Normal','Normal Monster',{ownerId:1})];assert.equal(applyAction(b,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]}).ok,true);
});

test('The Last Warrior: Skill Drain impede a destruicao no momento de resolver o gatilho',()=>{
 const g=setup();prepareFusion(g);onField(g,1,4,111,'Aliado');
 g.players[1].field.spells[0]=card(82732705,'Skill Drain','Trap Card',{race:'Continuous',activated:true,faceDown:false,ownerId:1});
 fusion(g);settle(g);
 assert.ok(g.players[1].field.monsters.some(c=>c?.id===111));
 assert.ok(g.players[1].field.monsters.some(c=>c?.id===WARRIOR));
});

test('The Last Warrior: impede Monster Reborn e Scapegoat mesmo em efeito de corrente',()=>{
 const g=setup();warriorOn(g,2);g.players[1].hand=[card(83764718,'Monster Reborn','Spell Card',{ownerId:1,instanceId:'reborn'})];
 g.players[1].graveyard=[card(100,'Cemitério','Normal Monster',{ownerId:1,instanceId:'dead'})];
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
 assert.equal(g.players[1].hand.length,1);
 const h=setup();warriorOn(h,2);h.players[1].hand=[card(73915051,'Scapegoat','Spell Card',{ownerId:1,instanceId:'scape'})];
 assert.equal(applyAction(h,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
});

test('The Last Warrior: coexistencia com Mask of Restrict e Jowgen nao gera ativacao falsa',()=>{
 const g=setup();maskOn(g);onField(g,2,0,JOWGEN,'Jowgen the Spiritualist');warriorOn(g,2);
 g.players[1].hand=[card(10,'Normal','Normal Monster',{level:4})];
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]}).ok,false);
 assert.equal(g.players[1].hand.length,1);
});

test('Maryokutai: nega Magia adversaria durante turno adversario sem resolver compra',()=>{
 const g=setup();g.activePlayerId=2;
 onField(g,1,0,MARY,'Maryokutai',{level:3,atk:900,def:900,race:'Aqua'});
 g.players[2].hand=[card(55144522,'Pot of Greed','Spell Card',{ownerId:2,instanceId:'spell-pot'})];
 const before=g.players[2].deck.length;
 ok(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.ok(g.chain,'a Magia deve abrir corrente de respostas');
 ok(g,1,{type:'CHAIN_ACTIVATE',source:'monster',slot:0});
 assert.equal(g.players[1].field.monsters[0],null,'o monstro e tributado no custo');
 assert.ok(g.players[1].graveyard.some(x=>x.id===MARY));
 settle(g);
 assert.equal(g.players[2].deck.length,before,'Magia negada nao compra');
 assert.ok(g.players[2].graveyard.some(x=>x.id===55144522),'Magia destruida e enviada ao cemitério');
});

test('Maryokutai: Mask of Restrict impede pagar Tributo de resposta',()=>{
 const g=setup();g.activePlayerId=2;maskOn(g,1);
 onField(g,1,0,MARY,'Maryokutai');g.players[2].hand=[card(55144522,'Pot of Greed','Spell Card',{ownerId:2})];
 ok(g,2,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 const r=applyAction(g,1,{type:'CHAIN_ACTIVATE',source:'monster',slot:0});
 assert.equal(r.ok,false);assert.equal(g.players[1].field.monsters[0].id,MARY);
});

test('Maryokutai: nao pode iniciar efeito sozinho, responder a outra carta ou no proprio turno',()=>{
 const g=setup();onField(g,1,0,MARY,'Maryokutai');
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
 g.activePlayerId=2;g.players[2].hand=[card(111999,'Monstro','Normal Monster')];
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
 assert.equal(g.players[1].field.monsters[0].id,MARY);
});

test('The Last Warrior: materiais PT-BR sao aceitos por passcode, ID falso nunca e aceito',()=>{
 const f=card(WARRIOR,'O Último Guerreiro de Outro Planeta','Fusion Monster');
 const a=card(88472456,'Zombyra, o Negro');const b=card(MARY,'Maryokutai');
 assert.equal(validateFusionMaterials(f,[a,b]).ok,true);
 assert.equal(validateFusionMaterials(f,[card(123,'Zombyra the Dark'),b]).ok,false);
 assert.equal(validateFusionMaterials(f,[a,card(444,'Maryokutai')]).ok,false);
});
