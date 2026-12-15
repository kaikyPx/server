'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const gila=45894482, jowgen=41855169;
const c=(id,name,type='Effect Monster',over={})=>({id,name,type,card_type:type,atk:1400,def:400,level:3,race:'Dinosaur',attribute:'EARTH',first_tcg_date:'2003-03-01',...over});
function setup(){const deck=id=>Array.from({length:40},(_,i)=>c(id*100+i,`Normal ${id}-${i}`,'Normal Monster',{instanceId:`d-${id}-${i}`}));
 const g=createGame({duelId:1670,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;}
function monster(g,who,slot,id,name,props={}){const x=c(id,name,'Effect Monster',{ownerId:who,instanceId:`f-${who}-${slot}`,position:'attack',faceDown:false,summonMethod:'normal',...props});g.players[who].field.monsters[slot]=x;return x;}
function ok(g,who,action){const r=applyAction(g,who,action);assert.equal(r.ok,true,`${action.type}: ${r.reason}`);return r;}
function settle(g){for(let i=0;i<12&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
function specialGila(g,position='attack'){g.players[1].hand.push(c(gila,'Gilasaurus','Effect Monster',{ownerId:1,instanceId:'G-1',description:''}));const result=ok(g,1,{type:'SPECIAL_SUMMON',handIndex:g.players[1].hand.length-1,position});settle(g);return result;}
test('01670: Passcodes oficiais, pool aprovado, IDs falsos nunca recebem efeito',()=>{
 for (const [id,name,key] of [[gila,'Gilasaurus','gilasaurus'],[jowgen,'Jowgen the Spiritualist','jowgen_the_spiritualist']]){
  const x=c(id,name);assert.equal(getEffectDefinition(x)?.key,key);assert.equal(hasValidatedEffect(x),true);assert.equal(isApprovedGameCard(x),true);
  assert.equal(hasValidatedEffect(c(id+1,name)),false);assert.equal(VERIFIED_EFFECT_IDS[name],id);
 }
 const pack=buildLonCandidates([], [c(gila,'Nome em portugues','Effect Monster',{is_in_game:true}),c(jowgen,'Jowgen do usuario','Effect Monster',{is_in_game:true})]);
 assert.deepEqual(pack.map(v=>v.id).sort(),[gila,jowgen].sort());
});
test('Gilasaurus: especial da mao mesmo com descricao traduzida/ausente; opponent escolhe do proprio Cemiterio',()=>{
 const g=setup();g.players[2].graveyard=[c(123,'Monster B','Normal Monster',{ownerId:2,instanceId:'B-grave'})];specialGila(g);
 assert.equal(g.pendingChoice?.type,'lon_gilasaurus_revival');assert.equal(g.pendingChoice.playerId,2);
 assert.equal(g.pendingChoice.candidates.length,2);assert.ok(g.pendingChoice.canDecline);
 assert.equal(g.players[1].field.monsters[0]?.id,gila);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
 const defense=g.pendingChoice.candidates.find(x=>x.position==='defense');ok(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:defense.choiceId});settle(g);
 assert.equal(g.players[2].graveyard.length,0);assert.equal(g.players[2].field.monsters[0].instanceId,'B-grave');assert.equal(g.players[2].field.monsters[0].position,'defense');assert.equal(g.players[2].field.monsters[0].faceDown,false);
});
test('Gilasaurus: o adversario pode recusar; sem alvo nao oferece escolha',()=>{
 const a=setup();a.players[2].graveyard=[c(12,'B','Normal Monster',{ownerId:2,instanceId:'B-12'})];specialGila(a);ok(a,2,{type:'RESOLVE_PENDING_CHOICE',decline:true});assert.equal(a.players[2].graveyard.length,1);assert.equal(a.pendingChoice,null);
 const b=setup();specialGila(b);assert.equal(b.pendingChoice,null);
});
test('Gilasaurus: nao revive Ritual/Fusao nao invocada corretamente nem com campo cheio',()=>{
 const g=setup();g.players[2].graveyard=[c(55,'Fusion','Fusion Monster',{ownerId:2,instanceId:'fusion-invalid'}),c(56,'Ritual','Ritual Monster',{ownerId:2,instanceId:'ritual-invalid'})];specialGila(g);assert.equal(g.pendingChoice,null);
 const h=setup();h.players[2].graveyard=[c(77,'Normal','Normal Monster',{ownerId:2,instanceId:'normal-77'})];for(let slot=0;slot<5;slot++)monster(h,2,slot,200+slot,'Defender');specialGila(h);assert.equal(h.pendingChoice,null);
});
test('Gilasaurus: recusa alvo inventado, alvo saiu da zona, não remove carta no erro',()=>{
 const g=setup();g.players[2].graveyard=[c(12,'B','Normal Monster',{ownerId:2,instanceId:'B-12'})];specialGila(g);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:'inventado'}).ok,false);
 const id=g.pendingChoice.candidates[0].choiceId;g.players[2].graveyard=[];
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:id}).ok,false);
 assert.equal(g.players[2].field.monsters.filter(Boolean).length,0);
});
test('Gilasaurus: Invocacao Normal nao dispara ressurreicao',()=>{
 const g=setup();g.players[2].graveyard=[c(99,'Victim','Normal Monster',{ownerId:2,instanceId:'victim'})];g.players[1].hand=[c(gila,'Gilasaurus','Effect Monster',{instanceId:'normalG',ownerId:1})];
 ok(g,1,{type:'SUMMON',handIndex:0,position:'attack',tributeSlots:[]});settle(g);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[2].graveyard.length,1);
});
test('Jowgen: bloqueia Invocacoes Especiais de ambos e custos nao sao pagos',()=>{
 const g=setup();monster(g,2,0,jowgen,'Jowgen the Spiritualist');g.players[1].hand=[c(gila,'Gilasaurus','Effect Monster',{ownerId:1,instanceId:'gila'})];
 const before=g.players[1].lifePoints;assert.equal(applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'}).ok,false);
 assert.equal(g.players[1].hand.length,1);assert.equal(g.players[1].lifePoints,before);
 g.players[2].hand=[c(gila,'Gilasaurus','Effect Monster',{ownerId:2,instanceId:'g2'})];g.activePlayerId=2;
 assert.equal(applyAction(g,2,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'}).ok,false);
});
test('Jowgen: bloqueia LON_SPIRIT_SUMMON sem consumir banimento',()=>{
 const g=setup();monster(g,2,0,jowgen,'Jowgen the Spiritualist');g.players[1].hand=[c(13522325,'Spirit of Flames','Effect Monster',{instanceId:'spirit',ownerId:1,attribute:'FIRE'})];
 g.players[1].graveyard=[c(44,'Fire','Normal Monster',{instanceId:'fire',ownerId:1,attribute:'FIRE'})];
 assert.equal(applyAction(g,1,{type:'LON_SPIRIT_SUMMON',handIndex:0,position:'attack',banishGraveIndices:[0]}).ok,false);
 assert.equal(g.players[1].graveyard.length,1);assert.equal(g.players[1].banished.length,0);
});
test('Jowgen: bloqueia Monster Reborn e libera quando face-down',()=>{
 const g=setup();const j=monster(g,2,0,jowgen,'Jowgen the Spiritualist');g.players[1].hand=[c(83764718,'Monster Reborn','Spell Card',{ownerId:1,instanceId:'reborn'})];
 g.players[1].graveyard=[c(88,'Dead','Normal Monster',{ownerId:1,instanceId:'dead'})];
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0}).ok,false);
 assert.equal(g.players[1].hand.length,1);j.faceDown=true;
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(r.ok,true,r.reason);
});
test('Jowgen: efeito aleatorio descarta um card como custo antes da corrente',()=>{
 const g=setup();monster(g,1,0,jowgen,'Jowgen the Spiritualist');g.players[1].hand=[c(10,'Discard A','Normal Monster',{ownerId:1,instanceId:'h-a'}),c(11,'Discard B','Normal Monster',{ownerId:1,instanceId:'h-b'})];
 const r=ok(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});assert.equal(g.players[1].hand.length,1);
 assert.equal(g.players[1].graveyard.length,1);assert.ok(['h-a','h-b'].includes(g.players[1].graveyard[0].instanceId));
 assert.equal(r.ok,true);settle(g);
});
test('Jowgen: destrói todos os monstros Invocados especialmente, inclusive em Defesa face-down, preserva Normais',()=>{
 const g=setup();monster(g,1,0,jowgen,'Jowgen the Spiritualist');monster(g,1,1,101,'Normal',{summonMethod:'normal'});
 monster(g,1,2,102,'Revived',{summonMethod:'effect',faceDown:true,position:'defense'});
 monster(g,2,0,103,'Fusion',{summonMethod:'fusion'});monster(g,2,1,104,'Normal',{summonMethod:'normal'});
 g.players[1].hand=[c(9,'Cost','Normal Monster',{ownerId:1,instanceId:'cost'})];ok(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});settle(g);
 assert.equal(g.players[1].field.monsters[2],null);assert.equal(g.players[2].field.monsters[0],null);
 assert.equal(g.players[1].field.monsters[1].id,101);assert.equal(g.players[2].field.monsters[1].id,104);
});
test('Jowgen: pode usar efeito novamente no mesmo turno, se possui mao',()=>{
 const g=setup();monster(g,1,0,jowgen,'Jowgen the Spiritualist');g.players[1].hand=[c(1,'X','Normal Monster'),c(2,'Y','Normal Monster')];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});settle(g);
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0});assert.equal(r.ok,true,r.reason);settle(g);
 assert.equal(g.players[1].graveyard.length,2);
});
test('Jowgen: sem carta na mao e com Banisher ativo nao paga custo',()=>{
 const g=setup();monster(g,1,0,jowgen,'Jowgen the Spiritualist');assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);
 g.players[1].hand=[c(1,'X','Normal Monster',{ownerId:1,instanceId:'x'})];monster(g,2,0,61528025,'Banisher of the Light');
 assert.equal(applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'monster',slot:0}).ok,false);assert.equal(g.players[1].hand.length,1);
});
test('Jowgen: Skill Drain suprime o bloqueio continuo; ID falso nao bloqueia',()=>{
 const g=setup();monster(g,2,0,jowgen+3,'Jowgen the Spiritualist');g.players[1].hand=[c(gila,'Gilasaurus','Effect Monster',{ownerId:1,instanceId:'G'})];
 const a=applyAction(g,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});assert.equal(a.ok,true,a.reason);
 const h=setup();monster(h,2,0,jowgen,'Jowgen the Spiritualist');h.players[1].field.spells[0]=c(82732705,'Skill Drain','Trap Card',{activated:true,faceDown:false,ownerId:1,instanceId:'drain'});
 h.players[1].hand=[c(gila,'Gilasaurus','Effect Monster',{ownerId:1,instanceId:'G2'})];const b=applyAction(h,1,{type:'SPECIAL_SUMMON',handIndex:0,position:'attack'});assert.equal(b.ok,true,b.reason);
});

test('Jowgen: se revelar no meio da corrente bloqueia Scapegoat na resolucao',()=>{
 const g=setup();const j=monster(g,2,0,jowgen,'Jowgen the Spiritualist',{faceDown:true,position:'defense'});
 g.players[1].hand=[c(73915051,'Scapegoat','Spell Card',{ownerId:1,instanceId:'chain-scapegoat'})];
 g.players[2].field.spells[0]=c(77414722,'Magic Jammer','Trap Card',{ownerId:2,instanceId:'magic-jammer',faceDown:true,setTurn:0});
 g.players[2].hand=[c(99,'Counter cost','Normal Monster',{ownerId:2,instanceId:'mj-cost'})];
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(r.ok,true,r.reason);
 assert.ok(g.chain,'contra-magica da ao adversario a janela de resposta antes de resolver');
 j.faceDown=false;j.position='attack';
 settle(g);
 assert.equal(g.players[1].field.monsters.filter(Boolean).length,0,'nao pode criar tokens apos Jowgen ficar ativo');
 assert.match(g.log.map(x=>x.message||'').join(' '),/Jowgen impediu/);
});
