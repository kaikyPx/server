'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { SET_NAME, SET_SLUG, CARD_NAMES, PSV_ROWS, buildPsvCandidates } = require('../src/game/pharaohs-servant');
const { getBoosterCover } = require('../src/game/booster-cover-art');
const card = (id, name, type = 'Normal Monster', ext = {}) => ({ id, name, type, card_type:type,
  first_tcg_date:'2002-10-20', atk:1000, def:1000, level:4, race:'Warrior', attribute:'EARTH', ...ext });
function game() {
  const deck1 = Array.from({length:40}, (_,i)=>card(70100+i,`A ${i}`, 'Normal Monster', {ownerId:11,instanceId:`dA${i}`}));
  const deck2 = Array.from({length:40}, (_,i)=>card(70200+i,`B ${i}`, 'Normal Monster', {ownerId:22,instanceId:`dB${i}`}));
  const state = createGame({duelId:951, user1:{id:11,username:'Alice'}, user2:{id:22,username:'Bruno'},deck1,deck2});
  state.turn=2; state.phase='MAIN1'; state.activePlayerId=11;
  for (const id of state.playerOrder) {
    const p=state.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.normalSummoned=false;
  }
  return state;
}
function magic(state, id, name, type='Spell Card') {
  state.players[11].hand=[card(id,name,type,{ownerId:11,instanceId:`spell-${id}`})];
  return applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
}
function setTrap(state,id,name,ownerId=22,slot=0) {
  state.players[ownerId].field.spells[slot]=card(id,name,'Trap Card', {ownerId,instanceId:`trap-${id}-${ownerId}`,faceDown:true,setTurn:1});
}
const onField=(state,owner,slot,c)=>{state.players[owner].field.monsters[slot]=c;return c;};
test('PSV: coleção oficial com 105 nomes e raridades 66/17/10/10/2',()=>{
  assert.equal(SET_NAME,"Pharaoh's Servant");assert.equal(SET_SLUG,'pharaohs-servant');
  assert.equal(CARD_NAMES.length,105);assert.equal(new Set(CARD_NAMES).size,105);
  assert.deepEqual(PSV_ROWS.reduce((a,x)=>(a[x.rarity]=(a[x.rarity]||0)+1,a),{}),{
    'secret rare':2,common:66, 'super rare':10,rare:17,'ultra rare':10});
  assert.equal(PSV_ROWS.at(0).name,'Jinzo'); assert.equal(PSV_ROWS.at(-1).name,'Imperial Order');
  assert.ok(getBoosterCover(SET_SLUG).endsWith('.svg'));
  assert.ok(fs.readFileSync(path.join(__dirname,'../frontend/public',getBoosterCover(SET_SLUG)),'utf8').includes('<svg'));
});
test('PSV: conjunto cruza cartas sincronizadas e locais; cartas externas ficam de fora',()=>{
  const enabled = CARD_NAMES.map((name,i)=>({id:name==='Imperial Order'?61740673:800000+i,name}));
  const remote = [...enabled.slice(0,50),{id:199,name:'Ancient Gear Golem'}];
  const pool=buildPsvCandidates(remote,enabled);
  // Imperial Order integra os 105 sorteios, mas a banlist impede seu uso em decks.
  assert.equal(pool.length,105);assert.equal(new Set(pool.map(x=>x.id)).size,105);
  assert.equal(pool.some(x=>x.name==='Imperial Order'),true);
  assert.equal(pool[0].rarity,'secret rare');assert.equal(pool[1].rarity,'common');
  assert.equal(buildPsvCandidates([{id:999,name:'Jinzo'}],[]).length,0);
});
test('PSV: somente Normais e efeitos validados podem entrar na coleção habilitada',()=>{
  const normal=card(311199,'Steel Ogre Grotto #2');
  const unsupported=card(311198,'Imperial Order','Trap Card');
  const approved=card(77585513,'Jinzo','Effect Monster');
  assert.equal(isApprovedGameCard(normal),true);
  assert.equal(isApprovedGameCard(unsupported),false);
  assert.equal(hasValidatedEffect(approved),true);
  assert.equal(isApprovedGameCard(approved),true);
  assert.equal(getEffectDefinition(approved)?.key,'jinzo');
});
test('PSV: Gift of The Mystical Elf cura 300 por monstro em ambos os campos',()=>{
  const state=game(); onField(state,11,0,card(1,'A'));onField(state,22,0,card(2,'B'));
  state.players[11].lifePoints=5000;
  setTrap(state,98299011,'Gift of The Mystical Elf',11);
  const r=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  assert.equal(r.ok,true,r.reason);assert.equal(state.players[11].lifePoints,5600);
});
test('PSV: Rain of Mercy recupera 1000 LP para os dois jogadores',()=>{
  const state=game();state.players[11].lifePoints=4200;state.players[22].lifePoints=5300;
  const r=magic(state,998100,'Rain of Mercy');assert.equal(r.ok,true,r.reason);
  assert.equal(state.players[11].lifePoints,5200);assert.equal(state.players[22].lifePoints,6300);
});
test('PSV: Buster Blader soma Dragões adversários no campo e Cemitério, sem contar os próprios',()=>{
  const state=game(); const a=onField(state,11,0,card(78193831,'Buster Blader','Effect Monster',{atk:2600,def:2300,instanceId:'bb',ownerId:11}));
  onField(state,22,0,card(1,'Blue Dragon','Normal Monster',{race:'Dragon',instanceId:'bd',ownerId:22}));
  state.players[22].graveyard.push(card(2,'Red Dragon','Normal Monster',{race:'Dragon',ownerId:22}));
  assert.equal(viewFor(state,11).players['11'].field.monsters[0].atk,3600);
  a.faceDown=true;assert.equal(viewFor(state,11).players['11'].field.monsters[0].atk,2600);
});
test('PSV: Ceasefire revela Defesas sem disparar efeito de Virar e queima 500 por Monstro de Efeito',()=>{
  const state=game();onField(state,11,0,card(3,'Man Eater Bug','Flip Effect Monster',{faceDown:true,position:'defense',ownerId:11,instanceId:'f1'}));
  onField(state,22,0,card(4,'Enemy Effect','Effect Monster',{faceDown:false,ownerId:22,instanceId:'f2'}));
  setTrap(state,36468556,'Ceasefire',11);
  const r=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  assert.equal(r.ok,true,r.reason);assert.equal(state.players[11].field.monsters[0].faceDown,false);
  assert.equal(state.players[22].lifePoints,7000);
  assert.ok(!state.pendingChoice);
});
test('PSV: Jinzo cancela janelas de Armadilha e impede ativação pelo servidor',()=>{
  const state=game();onField(state,11,0,card(77585513,'Jinzo','Effect Monster',{faceDown:false,ownerId:11,instanceId:'jinzo'}));
  setTrap(state,12607053,'Waboku',22);
  state.phase='MAIN1';state.activePlayerId=22;
  const r=applyAction(state,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  assert.equal(r.ok,false);
  assert.match(r.reason,/Jinzo/i);
});
test('PSV: Gravity Bind impede o Nível 4, mas não o Nível 3 e é removível',()=>{
  const state=game();setTrap(state,889901,'Gravity Bind',11);
  const r=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});assert.equal(r.ok,true,r.reason);
  onField(state,11,0,card(11,'Level Four','Normal Monster',{ownerId:11,instanceId:'l4',level:4}));
  onField(state,11,1,card(12,'Level Three','Normal Monster',{ownerId:11,instanceId:'l3',level:3}));
  state.phase='BATTLE';const blocked=applyAction(state,11,{type:'ATTACK',attackerSlot:0});
  assert.equal(blocked.ok,false);assert.match(blocked.reason,/Gravity Bind/);
  const allowed=applyAction(state,11,{type:'ATTACK',attackerSlot:1});assert.equal(allowed.ok,true,allowed.reason);
});
test('PSV: Insect Barrier bloqueia apenas Insetos do adversário do controlador',()=>{
  const state=game();state.players[22].hand=[card(10112,'Insect Barrier','Spell Card',{ownerId:22,instanceId:'barrier'})];
  state.activePlayerId=22;
  const r=applyAction(state,22,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});assert.equal(r.ok,true,r.reason);
  assert.equal(state.players[22].field.spells.filter(Boolean).length,1);
  onField(state,11,0,card(11,'Bug','Normal Monster',{ownerId:11,instanceId:'bug',race:'Insect'}));
  onField(state,11,1,card(12,'Warrior','Normal Monster',{ownerId:11,instanceId:'warrior'}));
  state.activePlayerId=11;state.phase='BATTLE';
  const blocked=applyAction(state,11,{type:'ATTACK',attackerSlot:0});assert.equal(blocked.ok,false);assert.match(blocked.reason,/Insect Barrier/);
  const allowed=applyAction(state,11,{type:'ATTACK',attackerSlot:1});assert.equal(allowed.ok,true,allowed.reason);
});
test('PSV: Hayabusa Knight pode atacar duas vezes e não três',()=>{
  const state=game();onField(state,11,0,card(11,'Hayabusa Knight','Effect Monster',{ownerId:11,instanceId:'hayabusa',atk:1000}));
  state.phase='BATTLE';
  assert.equal(applyAction(state,11,{type:'ATTACK',attackerSlot:0}).ok,true);
  assert.equal(applyAction(state,11,{type:'ATTACK',attackerSlot:0}).ok,true);
  assert.equal(applyAction(state,11,{type:'ATTACK',attackerSlot:0}).ok,false);
});
test('PSV: Mad Sword Beast causa dano perfurante ao bater em Defesa',()=>{
  const state=game();onField(state,11,0,card(11,'Mad Sword Beast','Effect Monster',{ownerId:11,instanceId:'pierce',atk:1800}));
  onField(state,22,0,card(22,'Blocker','Normal Monster',{ownerId:22,instanceId:'blocker',position:'defense',def:900}));
  state.phase='BATTLE';const r=applyAction(state,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
  assert.equal(r.ok,true,r.reason);assert.equal(state.players[22].lifePoints,7100);
});
test('PSV: 4-Starred Ladybug destrói monstros Nível 4 revelados, não os ocultos',()=>{
  const state=game();onField(state,11,0,card(11,'4-Starred Ladybug of Doom','Flip Effect Monster',{ownerId:11,instanceId:'bug',faceDown:true,position:'defense',setTurn:0}));
  onField(state,22,0,card(22,'Level 4','Normal Monster',{ownerId:22,instanceId:'level4',level:4}));
  onField(state,22,1,card(23,'Level 4 Hidden','Normal Monster',{ownerId:22,instanceId:'hidden',level:4,faceDown:true,position:'defense'}));
  onField(state,22,2,card(24,'Level 5','Normal Monster',{ownerId:22,instanceId:'level5',level:5}));
  const r=applyAction(state,11,{type:'FLIP_SUMMON',slot:0}); assert.equal(r.ok,true,r.reason);
  assert.equal(state.players[22].field.monsters[0],null);assert.ok(state.players[22].field.monsters[1]);assert.ok(state.players[22].field.monsters[2]);
});
test('PSV: Enchanted Javelin recupera LP quando o oponente declara ataque',()=>{
  const state=game();
  state.activePlayerId=22;state.phase='BATTLE';
  onField(state,22,0,card(217,'Rival Atacante','Normal Monster',{ownerId:22,instanceId:'attacker-psv',atk:1900}));
  setTrap(state,201020,'Enchanted Javelin',11);
  onField(state,11,0,card(218,'Big Shield','Normal Monster',{ownerId:11,instanceId:'defender-psv',def:2500,position:'defense'}));
  state.players[11].lifePoints=5200;
  const attack=applyAction(state,22,{type:'ATTACK',attackerSlot:0,targetSlot:0});
  assert.equal(attack.ok,true,attack.reason);
  assert.equal(attack.chainOpened,true,'Armadilha deve abrir resposta de ataque');
  const response=applyAction(state,11,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
  assert.equal(response.ok,true,response.reason);
  const priority=Number(state.chain?.priorityPlayerId);
  if(state.chain) assert.equal(applyAction(state,priority,{type:'CHAIN_PASS'}).ok,true);
  assert.equal(state.players[11].lifePoints,7100);
});
test('PSV: Goblin Attack Force muda para Defesa AO FIM da Battle Phase e fica bloqueado',()=>{
  const state=game();
  onField(state,11,0,card(78658564,'Goblin Attack Force','Effect Monster',{ownerId:11,instanceId:'goblin',atk:2300,position:'attack'}));
  state.phase='BATTLE';
  const attack=applyAction(state,11,{type:'ATTACK',attackerSlot:0});
  assert.equal(attack.ok,true,attack.reason);
  assert.equal(state.players[11].field.monsters[0].position,'attack','permanece em Ataque até o fim da Fase de Batalha');
  const advance=applyAction(state,11,{type:'ADVANCE_PHASE'});
  assert.equal(advance.ok,true,advance.reason);
  assert.equal(state.players[11].field.monsters[0].position,'defense');
  const move=applyAction(state,11,{type:'SET_POSITION',slot:0,position:'attack'});
  assert.equal(move.ok,false);
});
test('PSV: Time Seal faz o oponente pular a próxima compra, sem consumir o topo do Deck',()=>{
  const state=game();setTrap(state,80055,'Time Seal',11);
  const response=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  assert.equal(response.ok,true,response.reason);
  assert.equal(state.players[22].psvSkipNextDraw,true);
  const before=state.players[22].deck.length;
  const ended=applyAction(state,11,{type:'SELECT_PHASE',phase:'END'});
  assert.equal(ended.ok,true,ended.reason);
  if(state.finalPhaseWindow) {
    const p=state.finalPhaseWindow.playerId;
    assert.equal(applyAction(state,p,{type:'FINAL_PHASE_PASS'}).ok,true);
  }
  assert.equal(state.players[22].deck.length,before,'nenhuma carta comprada');
  assert.equal(state.players[22].psvSkipNextDraw,false);
});
test('PSV: Skull Invitation cobra 300 LP do dono da carta enviada ao Cemitério',()=>{
  const state=game();setTrap(state,80056,'Skull Invitation',11);
  const activation=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'spell',slot:0});
  assert.equal(activation.ok,true,activation.reason);
  onField(state,22,0,card(9814,'Test Insect','Normal Monster',{ownerId:22,instanceId:'sent-insect',race:'Insect'}));
  state.players[11].hand=[card(9815,'Exile of the Wicked','Spell Card',{ownerId:11,instanceId:'exile-psv'})];
  // Destroy a Fiend, not an Insect.
  state.players[22].field.monsters[0].race='Fiend';
  const cast=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
  assert.equal(cast.ok,true,cast.reason);
  assert.equal(state.players[22].lifePoints,7700);
  assert.equal(state.players[11].lifePoints,7700,'a própria Magia também vai ao Cemitério');
});
test('PSV: Limiter Removal dobra ATK das Máquinas e destrói as afetadas na Fase Final',()=>{
  const state=game();
  onField(state,11,0,card(570,'Machine 1','Normal Monster',{ownerId:11,instanceId:'m1',race:'Machine',atk:1500}));
  onField(state,11,1,card(571,'Warrior 1','Normal Monster',{ownerId:11,instanceId:'w1',race:'Warrior',atk:1500}));
  const result=magic(state,23171610,'Limiter Removal');
  assert.equal(result.ok,true,result.reason);
  const me=viewFor(state,11).players['11'].field.monsters;
  assert.equal(me[0].atk,3000);assert.equal(me[1].atk,1500);
  const ended=applyAction(state,11,{type:'SELECT_PHASE',phase:'END'});
  assert.equal(ended.ok,true,ended.reason);
  if(state.finalPhaseWindow) {
    const p=Number(state.finalPhaseWindow.playerId);
    assert.equal(applyAction(state,p,{type:'FINAL_PHASE_PASS'}).ok,true);
  }
  assert.equal(state.players[11].field.monsters[0],null);
  assert.ok(state.players[11].field.monsters[1]);
});
test('PSV: Fairy Meteor Crush equipa o monstro escolhido e permite dano perfurante em Defesa',()=>{
  const state=game();
  onField(state,11,0,card(501,'Knight','Normal Monster',{ownerId:11,instanceId:'meteor-knight',atk:1900}));
  onField(state,22,0,card(502,'Wall','Normal Monster',{ownerId:22,instanceId:'meteor-wall',def:800,position:'defense'}));
  state.players[11].hand=[card(503,'Fairy Meteor Crush','Spell Card',{ownerId:11,instanceId:'meteor-equip'})];
  const activated=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:11,zone:'monster',slot:0,instanceId:'meteor-knight'}});
  assert.equal(activated.ok,true,activated.reason);
  assert.ok(state.players[11].field.spells.some(x=>x?.equippedToInstanceId==='meteor-knight'));
  state.phase='BATTLE';
  const attack=applyAction(state,11,{type:'ATTACK',attackerSlot:0,targetSlot:0});
  assert.equal(attack.ok,true,attack.reason);
  assert.equal(state.players[22].lifePoints,6900);
});
test('PSV: Premature Burial cobra 800 LP, revive do próprio Cemitério e vincula o Equipamento',()=>{
  const state=game();
  state.players[11].graveyard.push(card(610,'Revived Warrior','Normal Monster',{ownerId:11,instanceId:'pb-warrior',atk:1800}));
  state.players[11].hand=[card(70828912,'Premature Burial','Spell Card',{ownerId:11,instanceId:'premature-spell'})];
  const result=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:{ownerId:11,zone:'graveyard',index:0,instanceId:'pb-warrior'}});
  assert.equal(result.ok,true,result.reason);
  assert.equal(state.players[11].lifePoints,7200);
  const revived=state.players[11].field.monsters.find(Boolean);
  assert.equal(revived?.name,'Revived Warrior');
  const equip=state.players[11].field.spells.find(x=>x?.name==='Premature Burial');
  assert.ok(equip,'o equipamento permanece na zona de Magias');
  assert.equal(revived?.revivedByPrematureBurialInstanceId,equip.instanceId);
  assert.equal(equip.equippedToInstanceId,revived.instanceId);
  assert.equal(state.players[11].graveyard.length,0);
  // Mesmo após renascer, destruir o Equipamento deve destruir o monstro vinculado.
  state.players[11].hand=[card(5318639,'Mystical Space Typhoon','Spell Card',{ownerId:11,instanceId:'ms-tp'})];
  const destroy=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:{ownerId:11,zone:'spell',slot:state.players[11].field.spells.indexOf(equip),instanceId:equip.instanceId}});
  assert.equal(destroy.ok,true,destroy.reason);
  assert.equal(state.players[11].field.monsters.filter(Boolean).length,0);
});
test('PSV: Nobleman of Crossout bane alvo colocado e as cópias de monstro Virar dos Decks',()=>{
  const state=game();
  onField(state,22,0,card(547,'Man-Eater Bug','Flip Effect Monster',{ownerId:22,instanceId:'set-man-eater',faceDown:true,position:'defense'}));
  state.players[22].deck.push(card(548,'Man-Eater Bug','Flip Effect Monster',{ownerId:22,instanceId:'deck-man-eater'}));
  state.players[11].deck.push(card(549,'Man-Eater Bug','Flip Effect Monster',{ownerId:11,instanceId:'deck-man-eater-1'}));
  const beforeA=state.players[11].deck.length; const beforeB=state.players[22].deck.length;
  state.players[11].hand=[card(71044499,'Nobleman of Crossout','Spell Card',{ownerId:11,instanceId:'nobleman-crossout'})];
  const result=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:{ownerId:22,zone:'monster',slot:0,instanceId:'set-man-eater'}});
  assert.equal(result.ok,true,result.reason);
  assert.equal(state.players[22].field.monsters[0],null);
  assert.equal(state.players[22].banished.filter(x=>x.name==='Man-Eater Bug').length,2);
  assert.equal(state.players[11].banished.filter(x=>x.name==='Man-Eater Bug').length,1);
  assert.equal(state.players[11].deck.length,beforeA-1);
  assert.equal(state.players[22].deck.length,beforeB-1);
});
test('PSV: Nobleman of Crossout rejeita alvo com face para cima sem gastar a carta',()=>{
  const state=game();
  onField(state,22,0,card(550,'Face Up','Normal Monster',{ownerId:22,instanceId:'faceup',faceDown:false}));
  state.players[11].hand=[card(71044499,'Nobleman of Crossout','Spell Card',{ownerId:11,instanceId:'crossout-hand'})];
  const result=applyAction(state,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,
    target:{ownerId:22,zone:'monster',slot:0,instanceId:'faceup'}});
  assert.equal(result.ok,false);
  assert.equal(state.players[11].hand.length,1);
});
