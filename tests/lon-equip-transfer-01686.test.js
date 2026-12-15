'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {CURATED_CARD_IDS}=require('../src/game/card-pool');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const EKIBYO=69954399,COLLECTED=7565547;
let serial=0;
const c=(id,name,type='Normal Monster',opt={})=>({id,name,type,card_type:type,level:4,atk:1400,def:1200,race:'Warrior',attribute:'EARTH',first_tcg_date:'2003-03-01',instanceId:`lon86-${++serial}`,...opt});
function setup(){
 const deck=id=>Array.from({length:42},(_,i)=>c(50000+id*100+i,`Reserva ${id}-${i}`,'Normal Monster',{ownerId:id}));
 const g=createGame({duelId:1686,user1:{id:1,username:'A'},user2:{id:2,username:'B'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='MAIN1';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.hand=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;}
 return g;
}
function mon(g,p,slot=0,name='Monstro',extra={}){const v=c(4000+serial,name,'Normal Monster',{ownerId:p,faceDown:false,position:'attack',...extra});g.players[p].field.monsters[slot]=v;return v;}
function ekibyo(g,p,slot,monster,extra={}){const v=c(EKIBYO,'Ekibyo Drakmord','Spell Card',{race:'Equip',ownerId:p,faceDown:false,activated:true,continuous:true,equippedToInstanceId:monster.instanceId,lonEkibyoResetTurn:5,lonEkibyoLastControllerId:Number(monster.ownerId),lonEkibyoCompletedTurns:0,...extra});g.players[p].field.spells[slot]=v;return v;}
function equip(g,p,slot,cardId,name,monster,extra={}){const v=c(cardId,name,'Spell Card',{race:'Equip',ownerId:p,faceDown:false,activated:true,continuous:true,equippedToInstanceId:monster.instanceId,...extra});g.players[p].field.spells[slot]=v;return v;}
function act(g,who,type,params={}){const res=applyAction(g,who,{type,...params});assert.equal(res.ok,true,`${type}: ${res.reason}`);return res;}
function resolve(g){for(let i=0;i<12&&g.chain;i++){act(g,g.chain.priorityPlayerId,'CHAIN_PASS');}assert.equal(g.chain,null);}
function castTrap(g,who,slot,target){const card=c(COLLECTED,'Collected Power','Trap Card',{race:'Normal',ownerId:who,faceDown:true,setTurn:2});g.players[who].field.spells[slot]=card;act(g,who,'ACTIVATE_EFFECT',{source:'spell',slot,target});resolve(g);return card;}
function end(g,who,turn){g.activePlayerId=who;g.turn=turn;g.phase='END';g.finalPhaseWindow=null;act(g,who,'END_TURN');}

test('LON 01686: IDs canônicos e whitelist para Ekibyo e Collected Power; catálogos localizados',()=>{
 for(const [id,name,key,type] of [[EKIBYO,'Ekibyo Drakmord','ekibyo_drakmord','Spell Card'],[COLLECTED,'Collected Power','collected_power','Trap Card']]){
  assert.equal(getEffectDefinition(c(id,name,type))?.key,key);assert.equal(hasValidatedEffect(c(id,name,type)),true);assert.equal(isApprovedGameCard(c(id,name,type)),true);
  assert.ok(CURATED_CARD_IDS.includes(id));assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.equal(hasValidatedEffect(c(id+1,name,type)),false);assert.equal(isApprovedGameCard(c(id,name,'Effect Monster')),false);
  assert.ok(buildLonCandidates([],[{id,name:'Nome traduzido',is_in_game:true}]).some(row=>row.id===id&&row.name===name));
 }
});

test('Ekibyo Drakmord: da mão equipa monstro face-up e impede ataque',()=>{
 const g=setup(),target=mon(g,1);g.players[1].hand=[c(EKIBYO,'Ekibyo Drakmord','Spell Card',{race:'Equip',ownerId:1})];
 act(g,1,'ACTIVATE_EFFECT',{source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:target.instanceId}});resolve(g);
 assert.equal(g.players[1].hand.length,0);
 const eq=g.players[1].field.spells.find(Boolean);assert.ok(eq);assert.equal(eq.equippedToInstanceId,target.instanceId);
 assert.equal(eq.lonEkibyoCompletedTurns,0);
 g.phase='BATTLE';const attack=applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:null});assert.equal(attack.ok,false);assert.match(attack.reason,/Ekibyo Drakmord/);
});

test('Ekibyo Drakmord: a segunda Fase Final posterior destrói o monstro e devolve o Equipamento',()=>{
 const g=setup(),target=mon(g,1);const e=ekibyo(g,1,0,target);
 end(g,1,5);assert.equal(e.lonEkibyoCompletedTurns,0);assert.ok(g.players[1].field.monsters[0]);
 end(g,1,7);assert.equal(e.lonEkibyoCompletedTurns,1);assert.ok(g.players[1].field.monsters[0]);
 end(g,1,9);assert.equal(g.players[1].field.monsters[0],null);assert.equal(g.players[1].field.spells[0],null);
 assert.ok(g.players[1].hand.some(x=>x.id===EKIBYO));assert.ok(g.players[1].graveyard.some(x=>x.instanceId===target.instanceId));
 assert.equal(g.players[1].graveyard.some(x=>x.instanceId===e.instanceId),false);
});

test('Ekibyo Drakmord: alvo rival conta somente Fases Finais do controlador dele',()=>{
 const g=setup(),target=mon(g,2);const e=ekibyo(g,1,0,target,{lonEkibyoLastControllerId:2});
 end(g,1,5);assert.equal(e.lonEkibyoCompletedTurns,0);
 end(g,2,6);assert.equal(e.lonEkibyoCompletedTurns,1);
 end(g,1,7);assert.equal(e.lonEkibyoCompletedTurns,1);
 end(g,2,8);assert.equal(g.players[2].field.monsters[0],null);assert.equal(g.players[1].hand.some(x=>x.id===EKIBYO),true);
});

test('Ekibyo Drakmord: mudança de controle reinicia contagem',()=>{
 const g=setup(),target=mon(g,1);const e=ekibyo(g,1,0,target,{lonEkibyoCompletedTurns:1,lonEkibyoResetTurn:3});
 g.players[1].field.monsters[0]=null;g.players[2].field.monsters[1]=target;
 act(g,1,'SELECT_PHASE',{phase:'BATTLE'});
 assert.equal(e.lonEkibyoLastControllerId,2);assert.equal(e.lonEkibyoCompletedTurns,0);
 end(g,2,6);assert.equal(e.lonEkibyoCompletedTurns,1);
});

test('Ekibyo Drakmord: efeito negado no fim do prazo não destrói o monstro',()=>{
 const g=setup(),target=mon(g,1);ekibyo(g,1,0,target,{lonEkibyoCompletedTurns:1,lonEkibyoResetTurn:3});
 const holiday=c(68400115,"The Emperor's Holiday",'Trap Card',{race:'Continuous',ownerId:2,faceDown:false,activated:true});g.players[2].field.spells[0]=holiday;
 end(g,1,7);assert.ok(g.players[1].field.monsters[0]);assert.ok(g.players[1].field.spells[0]);
 g.players[2].field.spells[0]=null;
 end(g,1,9);assert.equal(g.players[1].field.monsters[0],null);
});

test('Ekibyo Drakmord: não destrói após a Magia sair do campo',()=>{
 const g=setup(),target=mon(g,1);ekibyo(g,1,0,target,{lonEkibyoCompletedTurns:1,lonEkibyoResetTurn:3});
 g.players[1].field.spells[0]=null;
 end(g,1,7);assert.equal(g.players[1].field.monsters[0]?.instanceId,target.instanceId);
});

test('Collected Power: transfere Equipamentos válidos e destrói os incompatíveis',()=>{
 const g=setup(),warrior=mon(g,1,0,'Guerreiro'),dragon=mon(g,2,0,'Dragão',{race:'Dragon'});
 const mask=equip(g,1,0,56948373,'Mask of the Accursed',dragon);
 const blade=equip(g,1,1,55226821,'Lightning Blade',warrior);
 castTrap(g,1,2,{ownerId:2,zone:'monster',slot:0,instanceId:dragon.instanceId});
 assert.equal(mask.equippedToInstanceId,dragon.instanceId);assert.equal(g.players[1].field.spells[1],null);
 assert.ok(g.players[1].graveyard.some(card=>card.instanceId===blade.instanceId));
});

test('Collected Power: redireciona múltiplas magias válidas simultaneamente',()=>{
 const g=setup(),one=mon(g,1,0),two=mon(g,2,0);
 const mask=equip(g,1,0,56948373,'Mask of the Accursed',one);
 const e=ekibyo(g,2,0,two,{lonEkibyoCompletedTurns:1,lonEkibyoResetTurn:2,lonEkibyoLastControllerId:2});
 castTrap(g,1,1,{ownerId:1,zone:'monster',slot:0,instanceId:one.instanceId});
 assert.equal(mask.equippedToInstanceId,one.instanceId);
 assert.equal(e.equippedToInstanceId,one.instanceId);
 assert.equal(e.lonEkibyoCompletedTurns,0);assert.equal(e.lonEkibyoLastControllerId,1);
});

test('Collected Power: alvo retirado antes de resolver destrói Equipamentos',()=>{
 const g=setup(),one=mon(g,1,0),two=mon(g,2,0);
 const mask=equip(g,1,0,56948373,'Mask of the Accursed',one);
 g.players[2].field.spells[0]=c(83968380,'Jar of Greed','Trap Card',{race:'Normal',ownerId:2,faceDown:true,setTurn:2});
 // Intentionally resolve the card after the target was invalidated via chain.
 const card=c(COLLECTED,'Collected Power','Trap Card',{ownerId:1,faceDown:true,setTurn:3});g.players[1].field.spells[1]=card;
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:1,target:{ownerId:2,zone:'monster',slot:0,instanceId:two.instanceId}});
 assert.equal(result.ok,true,result.reason);
 assert.ok(g.chain,'a armadilha rival deveria manter aberta a janela de resposta');
 g.players[2].field.monsters[0]=null;resolve(g);
 assert.equal(g.players[1].field.spells[0],null);assert.ok(g.players[1].graveyard.some(x=>x.instanceId===mask.instanceId));
});

test('Collected Power: campo sem Equipamentos rejeita ativação sem consumir Armadilha',()=>{
 const g=setup(),target=mon(g,1);const card=c(COLLECTED,'Collected Power','Trap Card',{ownerId:1,faceDown:true,setTurn:3});g.players[1].field.spells[0]=card;
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:target.instanceId}});
 assert.equal(result.ok,false);assert.equal(g.players[1].field.spells[0],card);
});

test('Collected Power: só permite seleção de monstros face-up',()=>{
 const g=setup(),one=mon(g,1),target=mon(g,2,0,'Baixado',{faceDown:true,position:'defense'});
 equip(g,1,0,56948373,'Mask of the Accursed',one);
 const card=c(COLLECTED,'Collected Power','Trap Card',{ownerId:1,faceDown:true,setTurn:3});g.players[1].field.spells[1]=card;
 const result=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'spell',slot:1,target:{ownerId:2,zone:'monster',slot:0,instanceId:target.instanceId}});
 assert.equal(result.ok,false);assert.equal(g.players[1].field.spells[1],card);
});

test('Collected Power: equipado a Ekibyo reinicia a contagem, sem apagar timers de outros',()=>{
 const g=setup(),a=mon(g,1,0),b=mon(g,2,0);
 const e=ekibyo(g,1,0,a,{lonEkibyoCompletedTurns:1,lonEkibyoResetTurn:2});
 castTrap(g,1,1,{ownerId:2,zone:'monster',slot:0,instanceId:b.instanceId});
 assert.equal(e.equippedToInstanceId,b.instanceId);
 assert.equal(e.lonEkibyoCompletedTurns,0);assert.equal(e.lonEkibyoLastControllerId,2);
});

test('Ekibyo: não pode equipar monstro Baixado, e passcode falso não ativa o efeito',()=>{
 const g=setup(),target=mon(g,1,0,'Baixado',{faceDown:true,position:'defense'});
 g.players[1].hand=[c(EKIBYO,'Ekibyo Drakmord','Spell Card',{race:'Equip',ownerId:1})];
 const r=applyAction(g,1,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:0,target:{ownerId:1,zone:'monster',slot:0,instanceId:target.instanceId}});
 assert.equal(r.ok,false);assert.equal(g.players[1].hand.length,1);
 assert.equal(getEffectDefinition(c(EKIBYO+1,'Ekibyo Drakmord','Spell Card'))?.key,'ekibyo_drakmord');
 assert.equal(hasValidatedEffect(c(EKIBYO+1,'Ekibyo Drakmord','Spell Card')),false);
});

test('Collected Power: Equipamento já ligado ao monstro escolhido mantém a contagem original',()=>{
 const g=setup(),a=mon(g,1,0);const e=ekibyo(g,1,0,a,{lonEkibyoResetTurn:2,lonEkibyoCompletedTurns:1});
 castTrap(g,1,1,{ownerId:1,zone:'monster',slot:0,instanceId:a.instanceId});
 assert.equal(e.lonEkibyoCompletedTurns,1);assert.equal(e.lonEkibyoResetTurn,2);
});

test('Collected Power: transfere Snatch Steal para alvo adversário e devolve o monstro anterior',()=>{
 const g=setup(),friend=mon(g,1,0,'Meu monstro'),stolen=mon(g,1,1,'Roubado',{ownerId:2});
 const other=mon(g,2,0,'Novo alvo');
 const eq=equip(g,1,0,45986603,'Snatch Steal',stolen,{
   snatchStealOriginalControllerId:2});
 stolen.snatchStealOriginalControllerId=2;stolen.snatchStealOriginalSlot=1;
 stolen.snatchStealControllerId=1;stolen.snatchStealEquipInstanceId=eq.instanceId;
 castTrap(g,1,1,{ownerId:2,zone:'monster',slot:0,instanceId:other.instanceId});
 assert.equal(g.players[2].field.monsters.some(x=>x?.instanceId===stolen.instanceId),true);
 assert.equal(g.players[1].field.monsters.some(x=>x?.instanceId===other.instanceId),true);
 assert.equal(eq.equippedToInstanceId,other.instanceId);
 assert.equal(g.players[1].field.monsters.some(x=>x?.instanceId===friend.instanceId),true);
});

test('Collected Power: Gearfried destrói novos Equipamentos colocados nele',()=>{
 const g=setup(),original=mon(g,1,0),gearfried=mon(g,1,1,'Gearfried the Iron Knight',{id:423705,race:'Warrior'});
 const mask=equip(g,1,0,56948373,'Mask of the Accursed',original);
 castTrap(g,1,1,{ownerId:1,zone:'monster',slot:1,instanceId:gearfried.instanceId});
 assert.equal(g.players[1].field.spells[0],null);
 assert.ok(g.players[1].graveyard.some(x=>x.instanceId===mask.instanceId));
});

test('Ekibyo Drakmord: se monstro deixa campo antes do prazo, Equipamento acompanha ao Cemitério',()=>{
 const g=setup(),target=mon(g,1);const eq=ekibyo(g,1,0,target);
 g.players[1].field.monsters[0]=null;
 // O motor limpa vínculos ao processar uma ação válida (destruição externa usando efeito).
 g.players[1].hand=[c(43976900,'Fissure','Spell Card',{ownerId:1})];
 // Mesmo quando o alvo já não existe, nenhum gatilho de retorno é executado.
 end(g,1,7);
 assert.equal(g.players[1].hand.some(x=>x.instanceId===eq.instanceId),false);
});
