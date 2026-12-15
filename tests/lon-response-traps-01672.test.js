'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const RIRYOKU=70344351,DARK=93599951;
const c=(id,name,type='Normal Monster',props={})=>({id,name,type,card_type:type,level:4,atk:1700,def:1200,race:type==='Trap Card'?'Normal':'Warrior',attribute:'EARTH',first_tcg_date:'2003-03-01',...props});
function setup(){
 const deck=id=>Array.from({length:40},(_,i)=>c(id*10000+i,`Carta ${id}-${i}`,'Normal Monster',{instanceId:`deck${id}-${i}`,ownerId:id}));
 const g=createGame({duelId:1672,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.graveyard=[];p.field.spells.fill(null);p.field.monsters.fill(null);p.field.fieldSpell=null;p.normalSummoned=false;}
 return g;
}
function monster(g,owner,slot,id=100,name='Monstro',props={}){
 const m=c(id,name,'Normal Monster',{instanceId:`mon-${owner}-${slot}-${id}`,ownerId:owner,position:'attack',faceDown:false,hasAttacked:false,...props});g.players[owner].field.monsters[slot]=m;return m;
}
function trap(g,owner,slot,id=RIRYOKU,name='Riryoku Field'){
 const card=c(id,name,'Trap Card',{instanceId:`trap-${id}-${slot}`,ownerId:owner,faceDown:true,setTurn:3});g.players[owner].field.spells[slot]=card;return card;
}
function ok(g,owner,act){const r=applyAction(g,owner,act);assert.equal(r.ok,true,`${act.type} (${owner}): ${r.reason}`);return r;}
function resolve(g){for(let i=0;i<14&&g.chain;i++)ok(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(g.chain,null);}
test('01672: IDs canônicos e tipos corretos, homologação/booster com nomes localizados',()=>{
 for(const [id,name,key] of [[RIRYOKU,'Riryoku Field','riryoku_field'],[DARK,'Dark Spirit of the Silent','dark_spirit_of_the_silent']]){
  const card=c(id,name,'Trap Card');assert.equal(getEffectDefinition(card)?.key,key);assert.equal(hasValidatedEffect(card),true);
  assert.equal(isApprovedGameCard(card),true);assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(hasValidatedEffect(c(id+1,name,'Trap Card')),false);assert.equal(hasValidatedEffect(c(id,name,'Spell Card')),false);
  assert.ok(buildLonCandidates([],[c(id,'Nome Localizado','Trap Card',{is_in_game:true})]).some(row=>row.id===id));
 }
});
test('Riryoku Field: nega Magia Equipamento que escolhe precisamente 1 monstro do campo',()=>{
 const g=setup();const m=monster(g,1,0);trap(g,2,0);
 g.players[1].hand=[c(83746708,'Mage Power','Spell Card',{race:'Equip',ownerId:1,instanceId:'mage-test'})];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:m.instanceId}});
 assert.ok(g.chain,'Riryoku deve criar janela de resposta');
 ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});resolve(g);
 assert.equal(g.players[1].field.spells.some(x=>x?.id===83746708),false);
 assert.equal(g.players[1].graveyard.some(x=>x?.id===83746708),true);
 assert.equal(g.players[2].graveyard.some(x=>x?.id===RIRYOKU),true);
 assert.equal(g.players[1].field.monsters[0]?.id,100);
});
test('Riryoku Field: bloqueia Magia que não escolhe monstro no campo',()=>{
 const g=setup();trap(g,2,0);g.players[1].hand=[c(5318639,'Mystical Space Typhoon','Spell Card',{race:'Quick-Play',ownerId:1,instanceId:'mst'})];
 const t=trap(g,2,1,83968380,'Jar of Greed');
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:2,zone:'spell',slot:1,instanceId:t.instanceId}});
 assert.equal(applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
test('Riryoku Field: não responde a Magia sem alvo (Raigeki)',()=>{
 const g=setup();trap(g,2,0);monster(g,2,0);g.players[1].hand=[c(12580477,'Raigeki','Spell Card',{ownerId:1,instanceId:'rage'})];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
test('Riryoku Field: não responde a alvo de Cemitério (Monster Reborn)',()=>{
 const g=setup();trap(g,2,0);monster(g,2,0);const dead=c(1000,'Morto','Normal Monster',{ownerId:1,instanceId:'grave-1'});
 g.players[1].graveyard.push(dead);g.players[1].hand=[c(83764718,'Monster Reborn','Spell Card',{ownerId:1,instanceId:'reborn'})];
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'graveyard',index:0,instanceId:dead.instanceId}});
 assert.equal(r.ok,true,r.reason);
 assert.equal(applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
test('Riryoku Field: não ativa fora da corrente, mesmo em Fase Principal',()=>{
 const g=setup();trap(g,1,0);const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,false);
 assert.equal(g.players[1].field.spells[0].faceDown,true);
});
test('Riryoku Field: Jinzo impede ativar Armadilha no servidor',()=>{
 const g=setup();const m=monster(g,1,0);monster(g,1,1,77585513,'Jinzo',{type:'Effect Monster'});trap(g,2,0);
 g.players[1].hand=[c(83746708,'Mage Power','Spell Card',{race:'Equip',ownerId:1,instanceId:'mage-j'})];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:m.instanceId}});
 assert.equal(applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0}).ok,false);
});
test('Dark Spirit: seleciona atacante alternativo, resolve combate e consome ataque substituto',()=>{
 const g=setup();const original=monster(g,1,0,300,'Fraco',{atk:900});const alternate=monster(g,1,1,301,'Forte',{atk:2600});
 monster(g,2,0,302,'Defensor',{atk:1300,def:1000});trap(g,2,0,DARK,'Dark Spirit of the Silent');
 g.phase='BATTLE';g.activePlayerId=1;
 const a=ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(a.chainOpened,true);
 ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:1,instanceId:alternate.instanceId}});
 resolve(g);
 assert.equal(g.players[2].field.monsters[0],null,'combate deve usar ATK do substituto');
 assert.equal(g.players[1].field.monsters[0]?.id,300,'o primeiro atacante não é destruído');
 assert.equal(g.players[1].field.monsters[1]?.hasAttacked,true);
 assert.equal(g.players[2].lifePoints,8000-1300);
});
test('Dark Spirit: monstro alternativo em Defesa face-up muda para Ataque',()=>{
 const g=setup();monster(g,1,0,300,'Fraco',{atk:1000});const alternate=monster(g,1,1,301,'Defesa',{atk:1900,position:'defense'});
 monster(g,2,0,302,'Defensor',{atk:1400,def:500});trap(g,2,0,DARK,'Dark Spirit of the Silent');g.phase='BATTLE';
 ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:1,instanceId:alternate.instanceId}});resolve(g);
 assert.equal(alternate.position,'attack');assert.equal(alternate.hasAttacked,true);
});
test('Dark Spirit: rejeita atacante original como substituto, sem consumir Armadilha',()=>{
 const g=setup();const a=monster(g,1,0);monster(g,1,1);monster(g,2,0,300,'Alvo');trap(g,2,0,DARK,'Dark Spirit of the Silent');g.phase='BATTLE';
 ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});const r=applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:a.instanceId}});
 assert.equal(r.ok,false);assert.equal(g.players[2].field.spells[0]?.faceDown,true);
});
test('Dark Spirit: não pode substituir por monstro com a face para baixo',()=>{
 const g=setup();monster(g,1,0);const hidden=monster(g,1,1,301,'Oculto',{faceDown:true,position:'defense'});monster(g,2,0,300,'Alvo');trap(g,2,0,DARK,'Dark Spirit of the Silent');g.phase='BATTLE';
 ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.equal(applyAction(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:1,instanceId:hidden.instanceId}}).ok,false);
});
test('Dark Spirit: não abre janela quando atacante é único monstro adversário',()=>{
 const g=setup();monster(g,1,0);monster(g,2,0,300,'Alvo');trap(g,2,0,DARK,'Dark Spirit of the Silent');g.phase='BATTLE';
 const a=ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});assert.notEqual(a.chainOpened,true); // nenhuma resposta disponível
 assert.equal(g.chain,null);
});
test('Dark Spirit: escolha automática em modal para resposta válida',()=>{
 const g=setup();monster(g,1,0);monster(g,1,1);monster(g,2,0,300,'Alvo');trap(g,2,0,DARK,'Dark Spirit of the Silent');g.phase='BATTLE';
 ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});const start=ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(start.choicePending,true);assert.equal(g.pendingChoice?.effectKey,'dark_spirit_of_the_silent');
 assert.equal(g.pendingChoice?.candidates.length,1);assert.equal(g.pendingChoice?.candidates[0].ref.slot,1);
});

test('Riryoku Field: o alvo da Magia pode deixar o campo antes da resolucao da corrente',()=>{
 const g=setup();const m=monster(g,1,0);trap(g,2,0);trap(g,1,1,3819470,'Seven Tools of the Bandit');g.players[1].hand=[c(83746708,'Mage Power','Spell Card',{race:'Equip',ownerId:1,instanceId:'mage-chain'})];
 ok(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:m.instanceId}});
 ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.ok(g.chain,'Seven Tools precisa manter a corrente em aberto');
 g.players[1].field.monsters[0]=null;resolve(g);
 assert.ok(g.players[1].graveyard.some(x=>x.id===83746708),'a Magia deve ser negada apesar da mudanca de campo');
});
test('Dark Spirit: substituto que desapareceu deixa o ataque original negado',()=>{
 const g=setup();monster(g,1,0,300,'Fraco',{atk:900});const alt=monster(g,1,1,301,'Forte',{atk:2600});
 monster(g,2,0,302,'Defensor',{atk:1300});trap(g,2,0,DARK,'Dark Spirit of the Silent');trap(g,1,1,12607053,'Waboku');g.phase='BATTLE';
 ok(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:0});ok(g,2,{type:'CHAIN_ACTIVATE',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:1,instanceId:alt.instanceId}});
 assert.ok(g.chain,'Waboku deve manter a janela aberta');
 g.players[1].field.monsters[1]=null;resolve(g);
 assert.equal(g.players[2].field.monsters[0]?.id,302);assert.equal(g.players[1].field.monsters[0]?.id,300);
});
