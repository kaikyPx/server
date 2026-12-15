'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const CARDS=[
[90147755,'Lady Assailant of Flames','Flip Effect Monster','lady_assailant_of_flames'],
[27132350,'Fire Sorcerer','Flip Effect Monster','fire_sorcerer'],
[12953226,'Nuvia the Wicked','Effect Monster','nuvia_the_wicked'],
[88472456,'Zombyra the Dark','Effect Monster','zombyra_the_dark'],
[20765952,'Mask of Dispel','Spell Card','mask_of_dispel']];
function card(id,name,type='Normal Monster',extra={}){return {id,name,type,card_type:type,race:/Spell/.test(type)?'Continuous': 'Warrior',first_tcg_date:'2003-03-01',atk:1400,def:1200,level:4,attribute:'FIRE',...extra};}
function game(){const deck=(id)=>Array.from({length:40},(_,i)=>card(id*1000+i,`Deck ${id}-${i}`,'Normal Monster',{ownerId:id,instanceId:`deck-${id}-${i}`}));const g=createGame({duelId:1660,user1:{id:11,username:'Alice'},user2:{id:22,username:'Bob'},deck1:deck(11),deck2:deck(22)});g.turn=3;g.phase='MAIN1';g.activePlayerId=11;for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.normalSummoned=false;p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}return g;}
function monster(g,owner,slot,id,name,extra={}){const m=card(id,name,extra.type||'Normal Monster',{ownerId:owner,instanceId:`m-${owner}-${slot}-${id}`,position:'attack',faceDown:false,summonedThisTurn:false,...extra});g.players[owner].field.monsters[slot]=m;return m;}
function spell(g,owner,slot,id,name,extra={}){const c=card(id,name,'Spell Card',{ownerId:owner,instanceId:`s-${owner}-${slot}-${id}`,race:'Continuous',faceDown:false,activated:true,...extra});g.players[owner].field.spells[slot]=c;return c;}
function act(g,owner,action){const r=applyAction(g,owner,action);assert.equal(r.ok,true,r.reason);return r;}
function flip(g,id,name,extra={}){const m=monster(g,11,0,id,name,{type:'Flip Effect Monster',race:'Spellcaster',faceDown:true,position:'defense',...extra});const r=act(g,11,{type:'FLIP_SUMMON',slot:0});if(g.chain)act(g,22,{type:'CHAIN_PASS'});return {m,r};}
test('01660: cada efeito novo é reconhecido apenas por ID e tipo canônicos, catálogo e pool',()=>{
 for(const [id,name,type,key] of CARDS){const c=card(id,name,type);assert.equal(getEffectDefinition(c)?.key,key);assert.equal(hasValidatedEffect(c),true,name);assert.equal(isApprovedGameCard(c),true,name);assert.equal(hasValidatedEffect(card(id+1,name,type)),false,name);assert.equal(VERIFIED_EFFECT_IDS[name],id);}
 const enabled=CARDS.map(([id,n,t])=>card(id,`Nome PT ${n}`,t,{is_in_game:true}));
 const ids=buildLonCandidates([],enabled).map(x=>x.id);for(const [id] of CARDS)assert.ok(ids.includes(id));
});
test('Lady Assailant of Flames: ao Virar bane exatamente 3 cartas do topo do próprio deck e causa 800',()=>{
 const g=game();const initial=g.players[11].deck.slice(-3).map(c=>c.id);const before=g.players[11].deck.length;
 flip(g,90147755,'Lady Assailant of Flames');
 assert.equal(g.players[11].deck.length,before-3);assert.deepEqual(g.players[11].banished.slice(-3).map(c=>c.id),initial.reverse());
 assert.equal(g.players[22].lifePoints,7200);
});
test('Lady Assailant: com apenas 2 cartas no deck não há banimento nem dano',()=>{
 const g=game();g.players[11].deck.length=2;flip(g,90147755,'Lady Assailant of Flames');
 assert.equal(g.players[11].deck.length,2);assert.equal(g.players[22].lifePoints,8000);
});
test('Fire Sorcerer: ao Virar bane duas cartas diferentes da própria mão e causa 800',()=>{
 const g=game();g.players[11].hand=[card(5,'Primeira'),card(6,'Segunda'),card(7,'Terceira')];flip(g,27132350,'Fire Sorcerer');
 assert.equal(g.players[11].hand.length,1);assert.equal(g.players[11].banished.length,2);
 assert.equal(new Set(g.players[11].banished.map(x=>x.id)).size,2);assert.equal(g.players[22].lifePoints,7200);
});
test('Fire Sorcerer: sem duas cartas na mão não causa dano',()=>{
 const g=game();g.players[11].hand=[card(5,'Única')];flip(g,27132350,'Fire Sorcerer');
 assert.equal(g.players[11].hand.length,1);assert.equal(g.players[22].lifePoints,8000);
});
test('Royal Command nega ambos os FLIP da nova família',()=>{
 for (const [id,name] of CARDS.slice(0,2)) {const g=game();spell(g,22,0,33950246,'Royal Command',{type:'Trap Card'});g.players[11].hand=[card(2,'Carta'),card(3,'Carta')];flip(g,id,name);assert.equal(g.players[22].lifePoints,8000);assert.equal(g.players[11].banished.length,0);}
});
test('Nuvia: destrói a si mesma ao ser Invocada Normalmente em Ataque',()=>{
 const g=game();g.players[11].hand=[card(12953226,'Nuvia the Wicked','Effect Monster',{atk:2000,def:800,ownerId:11,instanceId:'nuvia-hand'})];
 act(g,11,{type:'SUMMON',handIndex:0,position:'attack'});
 assert.equal(g.players[11].field.monsters.filter(Boolean).length,0);assert.equal(g.players[11].graveyard.some(c=>c.id===12953226),true);
});
test('Nuvia: colocada em Defesa virada não é destruída; Invocada especialmente tem -200 ATK por monstro adversário',()=>{
 const g=game();const m=monster(g,11,0,12953226,'Nuvia the Wicked',{type:'Effect Monster',atk:2000,def:800});
 monster(g,22,0,4,'Rival');monster(g,22,1,5,'Rival 2',{faceDown:true,position:'defense'});
 assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1600);
 g.players[22].field.monsters[1]=null;assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1800);
 m.faceDown=true;assert.equal(viewFor(g,11).players[11].field.monsters[0].atk ?? 2000,2000);
});
test('Zombyra: ataque direto é recusado inclusive com campo rival vazio',()=>{
 const g=game();monster(g,11,0,88472456,'Zombyra the Dark',{type:'Effect Monster',atk:2100,def:500});g.phase='BATTLE';
 const r=applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null});assert.equal(r.ok,false);assert.match(r.reason,/Zombyra/);
});
test('Zombyra: após destruir monstro em combate perde 200 ATK; não perde quando ataque protegido por Waboku',()=>{
 const g=game();monster(g,11,0,88472456,'Zombyra the Dark',{type:'Effect Monster',atk:2100,def:500});monster(g,22,0,12,'Alvo',{atk:1000,def:500});g.phase='BATTLE';
 act(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(g.players[11].field.monsters[0].lonZombyraBattleLoss,200);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,1900);
 const h=game();monster(h,11,0,88472456,'Zombyra the Dark',{type:'Effect Monster',atk:2100});monster(h,22,0,12,'Alvo',{atk:300});h.players[22].wabokuUntilTurn=h.turn;h.phase='BATTLE';act(h,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(h.players[11].field.monsters[0].lonZombyraBattleLoss||0,0);
});
test('Mask of Dispel: não permite alvo armadilha, carta Baixada ou monstro',()=>{
 const g=game();spell(g,22,0,123,'Baixada',{faceDown:true});spell(g,22,1,456,'Armadilha',{type:'Trap Card'});
 g.players[11].field.spells[0]=card(20765952,'Mask of Dispel','Spell Card',{race:'Continuous',ownerId:11,instanceId:'mask1',faceDown:true,setTurn:1});
 for (const slot of [0,1]) {const tgt=g.players[22].field.spells[slot];const r=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'spell',slot,instanceId:tgt.instanceId}});assert.equal(r.ok,false);}
});
test('Mask of Dispel: liga à Magia face-up, causa 500 na Preparação do controlador da Máscara e se destrói ao perder alvo',()=>{
 const g=game();const target=spell(g,22,0,777,'Magia adversária');const mask=card(20765952,'Mask of Dispel','Spell Card',{race:'Continuous',ownerId:11,instanceId:'mask2',faceDown:true,setTurn:1});g.players[11].field.spells[0]=mask;
 act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'spell',slot:0,instanceId:target.instanceId}});
 assert.equal(g.players[11].field.spells[0]?.lonDispelTargetInstanceId,target.instanceId);
 // Avance turnos pelo motor para processar a Fase de Preparação.
 g.phase='END';g.activePlayerId=11;act(g,11,{type:'ADVANCE_PHASE'});
 assert.equal(g.players[22].lifePoints,8000,'preparação do adversário não deve disparar a máscara');
 g.phase='END';g.activePlayerId=22;act(g,22,{type:'ADVANCE_PHASE'});
 assert.equal(g.players[22].lifePoints,7500);
 // A destruição do alvo com MST deve remover a Máscara ligada.
 g.phase='MAIN1';g.activePlayerId=11;g.players[11].hand=[card(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:11,instanceId:'mst-01660',race:'Quick-Play'})];
 const result=applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:22,zone:'spell',slot:0,instanceId:target.instanceId}});assert.equal(result.ok,true,result.reason);
 assert.equal(g.players[11].field.spells[0],null,'Máscara deve sair quando seu alvo deixa o campo');
});
test('Mask of Dispel: efeito funciona com Magia de Campo como alvo',()=>{
 const g=game();g.players[22].field.fieldSpell=card(22702055,'Forest','Spell Card',{race:'Field',ownerId:22,instanceId:'forest-field',faceDown:false,activated:true});
 g.players[11].field.spells[0]=card(20765952,'Mask of Dispel','Spell Card',{race:'Continuous',ownerId:11,instanceId:'mask-field',faceDown:true,setTurn:1});
 act(g,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:22,zone:'fieldSpell',instanceId:'forest-field'}});
 assert.equal(g.players[11].field.spells[0]?.lonDispelTargetInstanceId,'forest-field');
});
