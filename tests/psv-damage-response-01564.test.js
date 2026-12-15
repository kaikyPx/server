'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {getCardBanlistInfo}=require('../src/game/banlist');
const {buildPsvCandidates,PSV_ROWS}=require('../src/game/pharaohs-servant');
const card=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,first_tcg_date:'2002-10-20',race:'Warrior',attribute:'EARTH',level:4,atk:1000,def:1000,...extra});
function game(){
 const g=createGame({duelId:1564,user1:{id:11,username:'A'},user2:{id:22,username:'B'},
 deck1:Array.from({length:40},(_,i)=>card(310000+i,'A'+i)),deck2:Array.from({length:40},(_,i)=>card(410000+i,'B'+i))});
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.lifePoints=8000}
 g.activePlayerId=11;g.phase='BATTLE';g.turn=3;
 return g;
}
function trap(g,id,slot,key){const item=key==='healer'?card(2130625,'Numinous Healer','Trap Card'):card(63689843,'Attack and Receive','Trap Card');g.players[id].field.spells[slot]={...item,instanceId:`s-${id}-${slot}`,ownerId:id,faceDown:true,setTurn:1};}
function attack(g,atk=1500){g.players[11].field.monsters[0]={...card(555,'Attacker','Normal Monster',{atk}),instanceId:'attacker',ownerId:11,position:'attack',faceDown:false,hasAttacked:false};return applyAction(g,11,{type:'ATTACK',attackerSlot:0,targetSlot:null})}
function act(g,id,a){const r=applyAction(g,id,a);assert.equal(r.ok,true,`${JSON.stringify(a)} ${r.reason}`);return r}
test('duas cartas PSV: registro validado e booster sem duplicação',()=>{
 const cs=[card(2130625,'Numinous Healer','Trap Card'),card(63689843,'Attack and Receive','Trap Card')];
 assert.equal(PSV_ROWS.length,105);
 for(const c of cs){assert.equal(hasValidatedEffect(c),true);assert.equal(isApprovedGameCard(c),true);assert.equal(getCardBanlistInfo(c.id,c.name).maxCopies,3)}
 assert.equal(getEffectDefinition(cs[0]).key,'numinous_healer');assert.equal(getEffectDefinition(cs[1]).key,'attack_and_receive');
 assert.equal(buildPsvCandidates([...cs,...cs],[...cs,...cs]).length,2);
});
test('Numinous Healer: só libera janela ao sofrer dano real em batalha',()=>{
 const g=game();trap(g,22,0,'healer');
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 const r=attack(g);assert.equal(r.ok,true,r.reason);
 assert.equal(g.players[22].lifePoints,6500);
 assert.equal(g.chain?.priorityPlayerId,22);
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(g.players[22].lifePoints,7500);
 assert.equal(g.players[22].field.spells[0],null);
 assert.equal(g.players[22].graveyard.some(x=>x.name==='Numinous Healer'),true);
});

test('Numinous Healer soma 500 por cópia presente no cemitério (exclui a própria)',()=>{
 const g=game();trap(g,22,0,'healer');g.players[22].graveyard.push(card(2130625,'Numinous Healer','Trap Card'));
 attack(g,1000);assert.equal(g.chain?.priorityPlayerId,22);
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(g.players[22].lifePoints,8500);
});
test('Attack and Receive causa 700 + 300 por cópia no próprio cemitério',()=>{
 const g=game();trap(g,22,0,'attack');g.players[22].graveyard.push(card(63689843,'Attack and Receive','Trap Card'));
 attack(g,1200);assert.equal(g.players[22].lifePoints,6800);
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});assert.equal(g.players[11].lifePoints,7000);
});
test('sem armadilhas elegíveis: a batalha não abre janela vazia',()=>{
 const g=game();attack(g);assert.equal(g.chain,null);
});
test('Jinzo bloqueia ambas as Armadilhas de reação',()=>{
 const g=game();trap(g,22,0,'healer');trap(g,22,1,'attack');
 g.players[11].field.monsters[1]={...card(77585513,'Jinzo','Effect Monster'),instanceId:'jinzo',ownerId:11,faceDown:false,position:'attack'};
 attack(g);assert.equal(g.chain,null);assert.equal(g.players[22].lifePoints,6500);
});
test('perda de LP por custos não pode ativar reação de dano',()=>{
 const g=game();trap(g,11,0,'healer');
 // Chain Energy exige custo ao baixar uma carta, mas custo não é dano.
 g.players[11].field.spells[1]={...card(0,'Chain Energy','Spell Card'),instanceId:'chain-energy',activated:true,faceDown:false};
 g.phase='MAIN1';g.players[11].hand.push(card(992,'Spell','Spell Card'));
 const r=applyAction(g,11,{type:'SET',handIndex:0});
 assert.equal(r.ok,true,r.reason);assert.equal(g.chain,null);
});
test('Imperial Order continua colecionável e proibida e não recebe efeito',()=>{
 const c=card(61740673,'Imperial Order','Trap Card');
 assert.equal(isApprovedGameCard(c),true);assert.equal(getCardBanlistInfo(c.id,c.name).maxCopies,0);assert.equal(getEffectDefinition(c),null);
 assert.equal(buildPsvCandidates([c],[c]).length,1);
});
test('janela de dano não permite jogar armadilha de dano fora da reação',()=>{
 const g=game();trap(g,22,0,'attack');
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
 g.activePlayerId=22;g.phase='MAIN1';
 assert.equal(applyAction(g,22,{type:'ACTIVATE_EFFECT',source:'spell',slot:0}).ok,false);
});
test('jogador que sofreu dano recebe prioridade sem revelar mão do adversário',()=>{
 const g=game();trap(g,22,0,'attack');g.players[11].hand=[card(44,'Segredo')];
 attack(g);assert.equal(g.chain?.priorityPlayerId,22);
 assert.equal(JSON.stringify(viewFor(g,22)).includes('Segredo'),false);
});

test('dano de efeito abre janela e dano simultâneo permite resposta de ambos',()=>{
 const g=game();g.phase='MAIN1';trap(g,11,0,'healer');trap(g,22,0,'healer');
 g.players[11].hand=[card(46918794,'Tremendous Fire','Spell Card')];
 act(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0});
 assert.equal(g.chain?.priorityPlayerId,22);
 assert.equal(g.players[11].lifePoints,7000);assert.equal(g.players[22].lifePoints,7000);
 act(g,22,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(g.players[22].lifePoints,8000);
 assert.equal(g.chain?.priorityPlayerId,11);
 act(g,11,{type:'CHAIN_ACTIVATE',source:'spell',slot:0});
 assert.equal(g.players[11].lifePoints,8000);assert.equal(g.chain,null);
});
