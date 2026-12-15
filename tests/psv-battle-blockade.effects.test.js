'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { buildPsvCandidates, PSV_ROWS } = require('../src/game/pharaohs-servant');
const { isAllowedSetCard } = require('../src/game/available-card-pool');

const IDS = Object.freeze({
  'Gravity Bind':85742772,
  'Insect Barrier':23615409,
  'Hayabusa Knight':21015833,
  'Mad Sword Beast':79870141,
  'Enchanted Javelin':96355986
});
const card = (id,name,type='Normal Monster',extra={}) => ({
  id,name,type,card_type:type,first_tcg_date:'2002-10-20',level:4,
  atk:1600,def:1200,race:'Warrior',attribute:'EARTH',...extra
});
function fixture() {
  const deck1=Array.from({length:40},(_,i)=>card(885000+i,`Normal A${i}`));
  const deck2=Array.from({length:40},(_,i)=>card(886000+i,`Normal B${i}`));
  const g=createGame({duelId:154,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1,deck2});
  for (const id of [11,22]) {
    const p=g.players[id];p.hand=[];p.field.monsters.fill(null);p.field.spells.fill(null);
  }
  g.turn=3;g.phase='MAIN1';g.activePlayerId=11;
  return g;
}
function monster(g,id,name,owner,slot,extra={}) {
  const m=card(id,name,'Effect Monster',{ownerId:owner,instanceId:`m-${owner}-${slot}`,position:'attack',...extra});
  g.players[owner].field.monsters[slot]=m;return m;
}
function faceUp(g,id,name,owner,slot,type) {
  g.players[owner].field.spells[slot]=card(id,name,type,{ownerId:owner,
    instanceId:`field-${owner}-${slot}`,faceDown:false,activated:true,race:'Continuous'});
}
for (const [name,key,type] of [
  ['Gravity Bind','gravity_bind','Trap Card'],
  ['Insect Barrier','insect_barrier','Spell Card'],
  ['Hayabusa Knight','hayabusa_knight','Effect Monster'],
  ['Mad Sword Beast','mad_sword_beast','Effect Monster'],
  ['Enchanted Javelin','enchanted_javelin','Trap Card']
]) {
  test(`${name}: passcode, tipo, registro validado e whitelist PSV`,()=>{
    const c=card(IDS[name],name,type);
    assert.equal(getEffectDefinition(c)?.key,key);
    assert.equal(hasValidatedEffect(c),true);
    assert.equal(isApprovedGameCard(c),true);
    assert.equal(hasValidatedEffect(card(IDS[name],name,'Spell Card'===type?'Trap Card':'Spell Card')),false);
    assert.ok(PSV_ROWS.some(r=>r.name===name));
  });
}
test('Gravity Bind impede apenas nível 4+; ao sair do campo, libera ataque',()=>{
  const g=fixture();faceUp(g,IDS['Gravity Bind'],'Gravity Bind',22,0,'Trap Card');
  monster(g,1,'Level 4',11,0,{level:4});
  monster(g,2,'Level 3',11,1,{level:3});
  g.phase='BATTLE';
  const denied=applyAction(g,11,{type:'ATTACK',attackerSlot:0});
  assert.equal(denied.ok,false);assert.match(denied.reason,/Gravity Bind/);
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:1}).ok,true);
  g.players[22].field.spells[0]=null;
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0}).ok,true);
});
test('Gravity Bind é negada com Jinzo em campo; retorna ao remover Jinzo',()=>{
  const g=fixture();faceUp(g,IDS['Gravity Bind'],'Gravity Bind',22,0,'Trap Card');
  monster(g,1,'Soldier',11,0,{level:4});
  monster(g,77585513,'Jinzo',22,0,{level:6});
  g.phase='BATTLE';
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);
  const h=fixture();faceUp(h,IDS['Gravity Bind'],'Gravity Bind',22,0,'Trap Card');
  monster(h,77585513,'Jinzo',22,0,{level:6}); monster(h,1,'Soldier',11,0,{level:4});
  h.phase='BATTLE';h.players[22].field.monsters[0]=null;
  assert.match(applyAction(h,11,{type:'ATTACK',attackerSlot:0}).reason,/Gravity Bind/);
});
test('Insect Barrier restringe insetos somente do oponente do controlador',()=>{
  const g=fixture();faceUp(g,IDS['Insect Barrier'],'Insect Barrier',22,0,'Spell Card');
  monster(g,1,'Bug',11,0,{race:'Insect'});
  monster(g,2,'Knight',11,1,{race:'Warrior'});
  g.phase='BATTLE';
  assert.match(applyAction(g,11,{type:'ATTACK',attackerSlot:0}).reason,/Insect Barrier/);
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:1}).ok,true);
  const h=fixture();faceUp(h,IDS['Insect Barrier'],'Insect Barrier',22,0,'Spell Card');
  monster(h,3,'Own Bug',22,0,{race:'Insect'});
  h.phase='BATTLE';h.activePlayerId=22;
  assert.equal(applyAction(h,22,{type:'ATTACK',attackerSlot:0}).ok,true);
});
test('Hayabusa Knight ataca exatamente duas vezes; Skill Drain limita a uma',()=>{
  const g=fixture();monster(g,IDS['Hayabusa Knight'],'Hayabusa Knight',11,0,{atk:1000,level:3});
  g.phase='BATTLE';
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0}).ok,true);
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0}).ok,true);
  assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0}).ok,false);
  assert.equal(g.players[22].lifePoints,6000);
  const h=fixture();monster(h,IDS['Hayabusa Knight'],'Hayabusa Knight',11,0,{atk:1000,level:3});
  faceUp(h,82732705,'Skill Drain',22,0,'Trap Card');h.phase='BATTLE';
  assert.equal(applyAction(h,11,{type:'ATTACK',attackerSlot:0}).ok,true);
  assert.equal(applyAction(h,11,{type:'ATTACK',attackerSlot:0}).ok,false);
});
test('Mad Sword Beast aplica dano perfurante, mas não enquanto Skill Drain nega o efeito',()=>{
  const g=fixture();monster(g,IDS['Mad Sword Beast'],'Mad Sword Beast',11,0,{atk:1400});
  monster(g,100,'Wall',22,0,{def:700,position:'defense'});
  g.phase='BATTLE';assert.equal(applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);
  assert.equal(g.players[22].lifePoints,7300);
  const h=fixture();monster(h,IDS['Mad Sword Beast'],'Mad Sword Beast',11,0,{atk:1400});
  monster(h,100,'Wall',22,0,{def:700,position:'defense'});
  faceUp(h,82732705,'Skill Drain',22,0,'Trap Card');h.phase='BATTLE';
  assert.equal(applyAction(h,11,{type:'ATTACK',attackerSlot:0,targetSlot:0}).ok,true);
  assert.equal(h.players[22].lifePoints,8000);
});
test('Enchanted Javelin: responde a ataque e recupera ATK efetivo sem cancelar o ataque',()=>{
  const g=fixture();g.activePlayerId=22;g.phase='BATTLE';
  monster(g,1,'Atk 1900',22,0,{atk:1900});
  monster(g,2,'Defense Wall',11,0,{position:'defense',def:2200});
  g.players[11].lifePoints=5000;
  g.players[11].field.spells[0]=card(IDS['Enchanted Javelin'],'Enchanted Javelin','Trap Card',
    {ownerId:11,instanceId:'javelin',faceDown:true,setTurn:1});
  const start=applyAction(g,22,{type:'ATTACK',attackerSlot:0,targetSlot:0});
  assert.equal(start.ok,true,start.reason);assert.equal(start.chainOpened,true);
  const chain=applyAction(g,11,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
  assert.equal(chain.ok,true,chain.reason);
  if(g.chain) assert.equal(applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'}).ok,true);
  assert.equal(g.players[11].lifePoints,6900);
  assert.equal(g.players[22].field.monsters[0]?.name,'Atk 1900');
});
test('Catálogo PSV reaproveita IDs do jogo e de outros packs, incluindo alias, sem duplicar entrada',()=>{
  const enabled=[
    card(77585513,'Jinzo','Effect Monster'),
    card(97077563,'Call of the Haunted','Trap Card'),
    card(60082869,'Dust Tornado','Trap Card'),
    card(799111,'Harpie\'s Brother'),
    card(99912,'Sky Scout'),
    card(85742772,'Gravity Bind','Trap Card'),
    card(23615409,'Insect Barrier','Spell Card'),
    card(21015833,'Hayabusa Knight','Effect Monster')
  ];
  const api=[
    {id:77585513,name:'Jinzo'},
    {id:60082869,name:'Dust Tornado'},
    {id:97077563,name:'Call of the Haunted'},
    {id:99912,name:'Sky Scout'}
  ];
  assert.equal(isAllowedSetCard(card(799111,"Harpie's Brother"),new Set()),true,'nome legado pode ser encontrado mesmo offline');
  const selected=buildPsvCandidates(api,enabled);
  const ids=selected.map(c=>c.id),names=selected.map(c=>c.name);
  assert.equal(ids.length,7);
  assert.equal(new Set(ids).size,ids.length);
  assert.equal(new Set(names).size,names.length);
  assert.equal(selected.find(c=>c.name==='Sky Scout')?.id,99912);
  assert.equal(selected.find(c=>c.name==='Call of the Haunted')?.id,97077563);
  assert.equal(selected.find(c=>c.name==='Gravity Bind')?.id,85742772);
  assert.equal(selected.find(c=>c.name==='Jinzo')?.rarity,'secret rare');
  const shop=fs.readFileSync(path.join(__dirname,'../src/services/shop.service.js'),'utf8');
  assert.match(shop,/SELECT id, name FROM cards WHERE is_in_game=TRUE/);
  assert.ok(shop.includes("await pool.execute('DELETE FROM card_pack_cards WHERE pack_id=?', [packId])"));
});
