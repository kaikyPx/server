'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {CURATED_RITUAL_MONSTER_IDS,CURATED_RITUAL_SPELL_IDS,CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {validateRitualSpell,isRitualSpell}=require('../src/game/summon.rules');
const MASK=49064413, CURSE=94377247, BLIND=32015116;
const make=(id,name,type='Normal Monster',other={})=>({id,name,type,card_type:type,level:4,atk:1000,def:1000,race:'Warrior',attribute:'EARTH',first_tcg_date:'2003-03-01',instanceId:`test-${id}-${Math.random()}`,ownerId:1,...other});
function setup(){
 const deck=(who)=>Array.from({length:40},(_,i)=>make(880000+who*100+i,`Reserva ${who} ${i}`,'Normal Monster',{ownerId:who}));
 const g=createGame({duelId:1684,user1:{id:1,username:'Alice'},user2:{id:2,username:'Bob'},deck1:deck(1),deck2:deck(2)});
 g.turn=4;g.phase='MAIN1';g.activePlayerId=1;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;
}
function ritualHand(g,materialLevels=[4,4],translated=false){
 const p=g.players[1];p.hand=[make(MASK,translated?'Demônio Mascarado':'The Masked Beast','Ritual Monster',{level:8,atk:3200,def:1800}),
  make(CURSE,translated?'A Maldição do Demônio Mascarado':'Curse of the Masked Beast','Spell Card',{race:'Ritual',level:0,atk:0,def:0}),
  ...materialLevels.map((level,i)=>make(80000+i,`Tributo ${level}`,'Normal Monster',{level}))];
}
function cast(g,indices=[2,3],other={}){return applyAction(g,1,{type:'RITUAL_SUMMON',ritualMonsterHandIndex:0,ritualSpellHandIndex:1,materials:indices.map(index=>({source:'hand',index})),position:'attack',...other});}
function activate(g,who,slot){const r=applyAction(g,who,{type:'ACTIVATE_EFFECT',source:'spell',slot});assert.equal(r.ok,true,r.reason);for(let n=0;n<20&&g.chain;n++){const who=g.chain.priorityPlayerId;const reply=applyAction(g,who,{type:'CHAIN_PASS'});assert.equal(reply.ok,true,reply.reason);}return r;}
function nextStandby(g){const r=applyAction(g,1,{type:'SELECT_PHASE',phase:'END'});assert.equal(r.ok,true,r.reason);for(let n=0;n<20&&g.chain;n++){const r2=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(r2.ok,true,r2.reason);}if(Number(g.activePlayerId)===1){let x=applyAction(g,1,{type:'END_TURN'});assert.equal(x.ok,true,x.reason);}return g;}

test('01684: IDs oficiais de Ritual e Blind Destruction aprovados pelo catálogo e pelo booster LON',()=>{
 assert.ok(CURATED_RITUAL_MONSTER_IDS.includes(MASK));assert.ok(CURATED_RITUAL_SPELL_IDS.includes(CURSE));
 assert.ok(CURATED_CARD_IDS.includes(BLIND));
 for(const [id,name,type] of [[MASK,'The Masked Beast','Ritual Monster'],[CURSE,'Curse of the Masked Beast','Spell Card'],[BLIND,'Blind Destruction','Trap Card']]){
  assert.equal(VERIFIED_EFFECT_IDS[name],id);assert.equal(isApprovedGameCard(make(id,name,type)),true,name);
 }
 assert.equal(getEffectDefinition(make(BLIND,'Blind Destruction','Trap Card'))?.key,'blind_destruction');
 assert.equal(hasValidatedEffect(make(BLIND,'Blind Destruction','Trap Card')),true);
 assert.equal(hasValidatedEffect(make(BLIND+1,'Blind Destruction','Trap Card')),false);
 assert.deepEqual(buildLonCandidates([],[make(MASK,'Traduzido','Ritual Monster'),make(CURSE,'Traduzida','Spell Card'),make(BLIND,'Outra traducao','Trap Card')]).map(c=>c.id).sort(),[MASK,CURSE,BLIND].sort());
});

test('Curse of the Masked Beast exige apenas a Besta Mascarada por ID mesmo em PT-BR',()=>{
 const spell=make(CURSE,'A Maldição do Demônio Mascarado','Spell Card',{race:'Ritual'});
 assert.equal(isRitualSpell(spell),true);
 assert.equal(validateRitualSpell(spell,make(MASK,'Demônio Mascarado','Ritual Monster',{level:8})).ok,true);
 assert.equal(validateRitualSpell(spell,make(30243636,'Hungry Burger','Ritual Monster',{level:6})).ok,false);
 assert.equal(validateRitualSpell(spell,make(MASK+1,'The Masked Beast','Ritual Monster',{level:8})).ok,false,'não aceitar nome imitado');
});

test('Invocação-Ritual de The Masked Beast consome magia e tributos (4+4)',()=>{
 const g=setup();ritualHand(g);const r=cast(g);assert.equal(r.ok,true,r.reason);
 const p=g.players[1];assert.equal(p.hand.length,0);assert.equal(p.field.monsters.find(Boolean)?.id,MASK);
 assert.equal(p.field.monsters.find(Boolean)?.summonMethod,'ritual');assert.equal(p.field.monsters.find(Boolean)?.faceDown,false);
 assert.equal(p.graveyard.filter(c=>[CURSE,80000,80001].includes(c.id)).length,3);
});

test('Ritual aceita material Nível 9, mas rejeita 3+4 sem perder cartas',()=>{
 const g=setup();ritualHand(g,[3,4]);const bad=cast(g);assert.equal(bad.ok,false);assert.equal(g.players[1].hand.length,4);assert.equal(g.players[1].field.monsters.some(Boolean),false);
 const h=setup();ritualHand(h,[9]);const ok=cast(h,[2]);assert.equal(ok.ok,true,ok.reason);
});

test('Ritual aceita uma magia baixada e pode selecionar defesa',()=>{
 const g=setup();ritualHand(g,[8]);const p=g.players[1];const [spell]=p.hand.splice(1,1);p.field.spells[0]={...spell,faceDown:true,setTurn:3,ownerId:1};
 const r=applyAction(g,1,{type:'RITUAL_SUMMON',ritualMonsterHandIndex:0,ritualSpellSlot:0,materials:[{source:'hand',index:1}],position:'defense'});
 assert.equal(r.ok,true,r.reason);assert.equal(p.field.monsters.find(Boolean)?.position,'defense');assert.ok(p.graveyard.some(c=>c.id===CURSE));
});

test('Ritual respeita trava de Jam Breeding Machine e não consome tributos',()=>{
 const g=setup();ritualHand(g,[8]);g.players[1].field.spells[0]=make(21770260,'Jam Breeding Machine','Spell Card',{race:'Continuous',activated:true,faceDown:false});
 const r=cast(g,[2]);assert.equal(r.ok,false);assert.equal(g.players[1].hand.length,3);
});

test('Blind Destruction ativa no próprio campo e aguarda Preparação',()=>{
 const g=setup();const p=g.players[1];p.field.spells[0]=make(BLIND,'Blind Destruction','Trap Card',{race:'Continuous',ownerId:1,faceDown:true,setTurn:2});
 activate(g,1,0);assert.equal(p.field.spells[0].activated,true);assert.equal(p.field.spells[0].faceDown,false);
 assert.equal(g.log.some(l=>/Blind Destruction: dado/.test(l.message||'')),false);
});

test('Blind Destruction: dado 4 destrói monstros face-up de Nível 4 dos dois duelistas',()=>{
 const g=setup();const a=g.players[1],b=g.players[2];a.field.spells[0]=make(BLIND,'Blind Destruction','Trap Card',{race:'Continuous',ownerId:1,activated:true,faceDown:false});
 a.field.monsters[0]=make(100,'A4','Normal Monster',{ownerId:1,level:4});a.field.monsters[1]=make(101,'A5','Normal Monster',{ownerId:1,level:5});
 b.field.monsters[0]=make(102,'B4','Normal Monster',{ownerId:2,level:4});b.field.monsters[1]=make(103,'Set 4','Normal Monster',{ownerId:2,level:4,faceDown:true,position:'defense'});
 const orig=Math.random;Math.random=()=>.55;try{nextStandby(g); // Bob's Standby: Blind belongs to Alice, no trigger
  assert.ok(a.field.monsters[0]);assert.ok(b.field.monsters[0]);
  g.activePlayerId=2;g.phase='END';g.pendingChoice=null;g.chain=null;
  const r=applyAction(g,2,{type:'END_TURN'});assert.equal(r.ok,true,r.reason);
  assert.equal(a.field.monsters[0],null);assert.equal(b.field.monsters[0],null);
  assert.ok(a.field.monsters[1]);assert.ok(b.field.monsters[1]);
  assert.ok(g.log.some(l=>/Blind Destruction: dado 4; 2 monstro/.test(l.message||'')));
 } finally{Math.random=orig;}
});

test('Blind Destruction: 6 destrói Nível 6 e acima, mas preserva monstros baixados',()=>{
 const g=setup();g.activePlayerId=2;g.phase='END';const a=g.players[1],b=g.players[2];
 a.field.spells[0]=make(BLIND,'Blind Destruction','Trap Card',{race:'Continuous',ownerId:1,activated:true,faceDown:false});
 a.field.monsters[0]=make(601,'A6','Normal Monster',{level:6});b.field.monsters[0]=make(701,'B8','Normal Monster',{ownerId:2,level:8});
 b.field.monsters[1]=make(702,'B6 set','Normal Monster',{ownerId:2,level:6,faceDown:true,position:'defense'});
 const orig=Math.random;Math.random=()=>.99;try{const r=applyAction(g,2,{type:'END_TURN'});assert.equal(r.ok,true,r.reason);}finally{Math.random=orig;}
 assert.equal(a.field.monsters[0],null);assert.equal(b.field.monsters[0],null);assert.ok(b.field.monsters[1]);
});

test('Blind Destruction não lança dado quando está baixada, negada ou na Preparação adversária',()=>{
 for(const mode of ['set','detector','jinzo','rival']){
  const g=setup();g.activePlayerId=2;g.phase='END';const a=g.players[1],b=g.players[2];
  a.field.spells[0]=make(BLIND,'Blind Destruction','Trap Card',{race:'Continuous',ownerId:1,activated:mode!=='set',faceDown:mode==='set'});
  a.field.monsters[0]=make(401,'A4','Normal Monster',{level:4});
  if(mode==='detector')g.psvMetalDetectorTurn=5; // needs equal next turn
  if(mode==='jinzo')b.field.monsters[1]=make(77585513,'Jinzo','Effect Monster',{level:6,faceDown:false,ownerId:2});
  if(mode==='rival')g.activePlayerId=1;
  const orig=Math.random;Math.random=()=>.55;
  try{const r=applyAction(g,g.activePlayerId,{type:'END_TURN'});assert.equal(r.ok,true,r.reason);}finally{Math.random=orig;}
  if(mode!=='rival')assert.ok(a.field.monsters[0],`${mode}: Blind deveria estar inativa`);
  if(mode==='rival')assert.ok(a.field.monsters[0], 'a Preparação do adversário não ativa a própria armadilha');
 }
});
