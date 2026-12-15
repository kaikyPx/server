'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {isApprovedGameCard,hasValidatedSummonMechanic,hasValidatedEffect}=require('../src/game/card-eligibility');
const {VERIFIED_NORMAL_IDS,VERIFIED_FUSION_IDS,VERIFIED_NON_EFFECT_IDS,VERIFIED_EFFECT_IDS,CARD_NAMES,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const {CURATED_FUSION_MONSTER_IDS}=require('../src/game/card-pool');
const {validateFusionMaterials,parseFusionRecipe,canSelfSpecialSummon}=require('../src/game/summon.rules');
const FUSION=21175632,MAIDEN=84080938,MARIE=57579381,POLY=24094653,GATE=33550694,DEFUSION=95286165,SUPPLY=44072894;
let serial=0;
const card=(id,name,type='Normal Monster',add={})=>({id,name,type,card_type:type,instanceId:`lon92-${++serial}`,ownerId:1,first_tcg_date:'2003-03-01',level:4,atk:1800,def:1200,race:'Warrior',attribute:'EARTH',...add});
const joan=()=>card(FUSION,'St. Joan','Fusion Monster',{level:7,atk:2800,def:2000,race:'Fairy',attribute:'LIGHT'});
const maiden=()=>card(MAIDEN,'The Forgiving Maiden','Effect Monster',{atk:850,def:2000,race:'Fairy',attribute:'LIGHT'});
const marie=()=>card(MARIE,'Darklord Marie','Effect Monster',{atk:1700,def:1200,race:'Fiend',attribute:'DARK',level:5});
const poly=()=>card(POLY,'Polymerization','Spell Card',{race:'Normal'});
function setup(){const reserve=owner=>Array.from({length:40},(_,i)=>card(owner*1000000+i+80000,`Reserva ${owner}-${i}`,'Normal Monster',{ownerId:owner}));
 const g=createGame({duelId:1692,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:reserve(1),deck2:reserve(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;for(const p of Object.values(g.players)){p.hand=[];p.extraDeck=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}return g;}
function ok(g,player,action){const r=applyAction(g,player,action);assert.equal(r.ok,true,`${action.type}: ${r.reason}`);return r;}
function pass(g){for(let i=0;i<16&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function summonFusion(g,useGate=false){const p=g.players[1];p.extraDeck=[joan()];p.hand=useGate?[maiden(),marie()]:[poly(),maiden(),marie()];
 if(useGate)p.field.fieldSpell=card(GATE,'Fusion Gate','Spell Card',{race:'Field',faceDown:false,activated:true});
 const src=useGate?[0,1]:[1,2];const r=ok(g,1,{type:'FUSION_SUMMON',...(useGate?{fusionGate:true}:{fusionSpellHandIndex:0}),extraIndex:0,materials:src.map(index=>({source:'hand',index})),position:'attack'});pass(g);return r;}

test('0.16.92: a familia tem exatamente 19 passcodes de Normais e 1 Fusao da lista LON',()=>{
 assert.equal(Object.keys(VERIFIED_NORMAL_IDS).length,19);assert.deepEqual(VERIFIED_FUSION_IDS,{'St. Joan':FUSION});
 assert.equal(Object.keys(VERIFIED_NON_EFFECT_IDS).length,20);
 assert.ok(CARD_NAMES.every(name=>VERIFIED_EFFECT_IDS[name]||VERIFIED_NON_EFFECT_IDS[name]),'Todos os 105 nomes LON classificados por efeito ou nao-efeito');
 assert.equal(VERIFIED_EFFECT_IDS.Supply,SUPPLY);
 assert.equal(VERIFIED_NON_EFFECT_IDS['Gemini Elf'],69140098);
 assert.equal(VERIFIED_NON_EFFECT_IDS['Amphibian Beast'],67371383);
});
test('Aprovacao: todos os 19 Normais sao jogaveis sem handler de efeito e apenas pelo ID e tipo canonicos',()=>{
 for(const [name,id] of Object.entries(VERIFIED_NORMAL_IDS)){
  const c=card(id,name);assert.equal(isApprovedGameCard(c),true,name);
  assert.equal(hasValidatedEffect(c),false,name);
  assert.equal(isApprovedGameCard({...c,first_tcg_date:null}),true,`${name}: fallback por ID`);
  assert.equal(isApprovedGameCard({...c,id:id+100000000}),false,`${name}: ID falsificado`);
  assert.equal(isApprovedGameCard({...c,type:'Effect Monster',card_type:'Effect Monster'}),false,`${name}: tipo falso`);
  assert.equal(isApprovedGameCard({...c,first_tcg_date:'2004-01-01'}),false,`${name}: lancamento fora da janela`);
 }
});
test('St Joan: somente o passcode canonico e o tipo Fusion Monster passam no catalogo',()=>{
 const c=joan();assert.ok(CURATED_FUSION_MONSTER_IDS.includes(FUSION));
 assert.equal(hasValidatedSummonMechanic(c),true);assert.equal(isApprovedGameCard(c),true);
 assert.equal(isApprovedGameCard({...c,name:'St. Joana',first_tcg_date:null}),true,'traducao PT com ID autentico');
 assert.equal(isApprovedGameCard({...c,id:FUSION+1}),false);
 assert.equal(isApprovedGameCard({...c,type:'Normal Monster',card_type:'Normal Monster'}),false);
 assert.equal(isApprovedGameCard({...c,first_tcg_date:'2004-01-01'}),false);
});
test('Booster editado no Pegasus aceita 20 passcodes aprovados mesmo com nomes PT no banco',()=>{
 const rows=Object.entries(VERIFIED_NON_EFFECT_IDS).map(([name,id])=>({id,name:`Nome traduzido ${id}`,is_in_game:true}));
 const candidates=buildLonCandidates([],rows);
 assert.equal(candidates.length,20);assert.deepEqual(new Set(candidates.map(c=>c.id)),new Set(rows.map(r=>r.id)));
 assert.ok(candidates.some(c=>c.name==='Gemini Elf'&&c.rarity==='secret rare'));
 assert.ok(candidates.some(c=>c.name==='St. Joan'&&c.rarity==='common'));
 assert.equal(buildLonCandidates([],rows.map(r=>({...r,id:r.id+100000000}))).length,0);
});
test('St Joan: receita por ID obriga The Forgiving Maiden + Darklord Marie, mesmo traduzidos',()=>{
 assert.deepEqual(parseFusionRecipe(joan()).map(x=>x.cardId),[MAIDEN,MARIE]);
 assert.equal(validateFusionMaterials(joan(),[maiden(),marie()]).ok,true);
 assert.equal(validateFusionMaterials({...joan(),name:'St. Joana',description:''},[{...marie(),name:'Senhora Obscura Marie'},{...maiden(),name:'A Donzela do Perdão'}]).ok,true);
 assert.equal(validateFusionMaterials(joan(),[maiden(),maiden()]).ok,false);
 assert.equal(validateFusionMaterials(joan(),[card(8888,'Marie falsa','Effect Monster'),maiden()]).ok,false);
 assert.equal(validateFusionMaterials(joan(),[maiden(),marie(),maiden()]).ok,false);
});
test('Polimerizacao invoca St Joan e envia apenas os dois materiais ao Cemiterio',()=>{
 const g=setup(),p=g.players[1];summonFusion(g);
 const monster=p.field.monsters.find(Boolean);assert.equal(monster.id,FUSION);assert.equal(monster.properlySummoned,true);
 assert.equal(p.extraDeck.length,0);assert.equal(p.hand.length,0);
 assert.deepEqual(new Set(p.graveyard.filter(x=>[MAIDEN,MARIE].includes(x.id)).map(x=>x.id)),new Set([MAIDEN,MARIE]));
 assert.equal(monster.fusionMaterialInstances.length,2);
});
test('St Joan com materiais errados nao consome Polimerizacao nem cartas',()=>{
 const g=setup(),p=g.players[1];p.extraDeck=[joan()];p.hand=[poly(),maiden(),maiden()];
 const result=applyAction(g,1,{type:'FUSION_SUMMON',fusionSpellHandIndex:0,extraIndex:0,materials:[{source:'hand',index:1},{source:'hand',index:2}],position:'attack'});
 assert.equal(result.ok,false);assert.equal(p.hand.length,3);assert.equal(p.extraDeck.length,1);assert.equal(p.graveyard.length,0);
});
test('Fusion Gate bane os materiais de St Joan, sem consumir Campo nem usar Cemiterio',()=>{
 const g=setup(),p=g.players[1];summonFusion(g,true);
 assert.equal(p.field.monsters.find(Boolean)?.id,FUSION);assert.equal(p.extraDeck.length,0);assert.equal(p.hand.length,0);
 assert.equal(p.field.fieldSpell.id,GATE);assert.deepEqual(new Set(p.banished.map(x=>x.id)),new Set([MAIDEN,MARIE]));
 assert.equal(p.graveyard.length,0);
});
test('Monstros Normais nao exigem botao de efeito: invocacao e baixar defesa funcionam',()=>{
 const g=setup(),p=g.players[1];p.hand=[card(VERIFIED_NORMAL_IDS['Gemini Elf'],'Gemini Elf')];
 ok(g,1,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(p.field.monsters.find(Boolean)?.id,69140098);
 const h=setup(),q=h.players[1];q.hand=[card(VERIFIED_NORMAL_IDS['Flying Fish'],'Flying Fish')];
 ok(h,1,{type:'SUMMON',handIndex:0,position:'defense'});
 const monster=q.field.monsters.find(Boolean);assert.equal(monster.id,31987274);assert.equal(monster.faceDown,true);
});
test('St Joan nao pode ser invocada da mao nem por Invocacao Especial generica',()=>{
 const g=setup(),p=g.players[1];p.hand=[joan()];
 assert.equal(canSelfSpecialSummon(p.hand[0],p,g.players[2]).ok,false);
 assert.equal(applyAction(g,1,{type:'SUMMON',handIndex:0,position:'attack'}).ok,false);
 assert.equal(applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'}).ok,false);
 assert.equal(p.hand.length,1);
});
test('Supply corrigida: passcode verdadeiro ativa handler; ID antigo nao herda o efeito',()=>{
 const supply=card(SUPPLY,'Supply','Flip Effect Monster');
 assert.equal(hasValidatedEffect(supply),true);assert.equal(isApprovedGameCard(supply),true);
 assert.equal(hasValidatedEffect({...supply,id:12246707}),false);
 assert.equal(isApprovedGameCard({...supply,id:12246707}),false);
 const src=fs.readFileSync(path.join(__dirname,'../src/game/duel.engine.js'),'utf8');
 assert.match(src,/Number\(card\.id\)===44072894/);
});
test('Passcodes LON normais e fusões estão disponíveis no catálogo nativo; reconciliação de boosters preservada',()=>{
 const {readIndex,playable}=require('../engine/ocgcore/catalog');const db=readIndex();
 for(const id of Object.values(VERIFIED_NON_EFFECT_IDS))assert.ok(playable(db.get(id)),String(id));
 const shop=fs.readFileSync(path.join(__dirname,'../src/services/shop.service.js'),'utf8');assert.match(shop,/appendNewApprovedLonCards/);assert.match(shop,/is_in_game=TRUE/);
});
