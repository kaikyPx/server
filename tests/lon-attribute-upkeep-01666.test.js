'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {getEffectDefinition}=require('../src/game/effects.registry');
const {hasValidatedEffect,isApprovedGameCard}=require('../src/game/card-eligibility');
const {VERIFIED_EFFECT_IDS,buildLonCandidates}=require('../src/game/labyrinth-of-nightmare');
const AMAZON=65475294, SCROLL=10352095;
const c=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,first_tcg_date:'2003-03-01',atk:1000,def:1000,level:4,attribute:'EARTH',race:'Warrior',...extra});
function state(){
 const deck=owner=>Array.from({length:40},(_,i)=>c(11000+owner*50+i,'Deck '+i,'Normal Monster',{ownerId:owner,instanceId:`deck-${owner}-${i}`}));
 const g=createGame({duelId:1666,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:deck(11),deck2:deck(22)});
 g.turn=6;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of g.playerOrder){const p=g.players[id];p.hand=[];p.graveyard=[];p.banished=[];p.field.monsters.fill(null);p.field.spells.fill(null);p.field.fieldSpell=null;p.normalSummoned=false;}return g;
}
function monster(g,id,slot,cardId,name,attr='EARTH',extra={}){const item=c(cardId,name,'Effect Monster',{ownerId:id,instanceId:`m-${id}-${slot}`,position:'attack',faceDown:false,attribute:attr,...extra});g.players[id].field.monsters[slot]=item;return item;}
function end(g,id=11){const r=applyAction(g,id,{type:'SELECT_PHASE',phase:'END'});assert.equal(r.ok,true,r.reason);return r;}
function activateScroll(g,declared=null, targetOwner=11,targetSlot=0){const p=g.players[11];const target=g.players[targetOwner].field.monsters[targetSlot];p.hand.push(c(SCROLL,'Pergaminho do Feitiço','Spell Card',{ownerId:11,instanceId:'scroll-'+(g.scrollTestSequence=(g.scrollTestSequence||0)+1),race:'Equip'}));const index=p.hand.length-1;return applyAction(g,11,{type:'ACTIVATE_EFFECT',source:'hand',handIndex:index,target:{ownerId:targetOwner,zone:'monster',slot:targetSlot,instanceId:target?.instanceId},...(declared?{lonDeclaredAttribute:declared}:{})});}
function selectAttr(g,attribute){const ch=g.pendingChoice?.candidates.find(item=>item.attribute===attribute);assert.ok(ch,attribute);return applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:ch.choiceId});}
function settle(g){for(let i=0;i<8&&g.chain;i++){const r=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(r.ok,true,r.reason);}assert.equal(g.chain,null);}
function equip(g){return g.players[11].field.spells.find(item=>item?.id===SCROLL);}

test('01666: passcodes oficiais e exclusão de IDs homônimos no catálogo e no booster',()=>{
 for(const [id,name,type,key] of [[AMAZON,'The Unfriendly Amazon','Effect Monster','the_unfriendly_amazon'],[SCROLL,'Scroll of Bewitchment','Spell Card','scroll_of_bewitchment']]){
  const a=c(id,name,type);assert.equal(getEffectDefinition(a)?.key,key);assert.equal(hasValidatedEffect(a),true);assert.equal(isApprovedGameCard(a),true);assert.equal(hasValidatedEffect(c(id+1,name,type)),false);assert.equal(VERIFIED_EFFECT_IDS[name],id);
  assert.ok(buildLonCandidates([],[c(id,'Nome traduzido',type,{is_in_game:true})]).some(item=>item.id===id));
 }
});
test('Scroll: escolha de atributo antes do consumo, validação servidor e reversão ao sair',()=>{
 const g=state();monster(g,11,0,400,'Guardião','EARTH');const first=activateScroll(g);assert.equal(first.ok,true,first.reason);
 assert.equal(g.pendingChoice?.type,'lon_scroll_attribute');assert.equal(g.players[11].hand.length,1);
 assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
 assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:'fake'}).ok,false);
 const r=selectAttr(g,'water');assert.equal(r.ok,true,r.reason);settle(g);
 assert.equal(equip(g)?.lonDeclaredAttribute,'water');assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'WATER');
 g.players[11].field.spells.fill(null);assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'EARTH');
});
test('Scroll: atributo afeta bônus de Magias de Campo e retorna ao valor correto',()=>{
 const g=state();monster(g,11,0,401,'Guerreiro','EARTH',{atk:1000});
 g.players[11].field.fieldSpell=c(56594520,'Molten Destruction','Spell Card',{ownerId:11,instanceId:'field1',activated:true,faceDown:false,race:'Field'});
 const initial=viewFor(g,11).players[11].field.monsters[0].atk;
 const r=activateScroll(g);assert.equal(r.ok,true,r.reason);assert.equal(selectAttr(g,'fire').ok,true);settle(g);
 const changed=viewFor(g,11).players[11].field.monsters[0];assert.equal(changed.attribute,'FIRE');assert.equal(changed.atk,initial+500);
 g.players[11].field.spells.fill(null);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].atk,initial);
});
test('Scroll: só aceita sete atributos oficiais, sem custo pago em atributo inválido',()=>{
 const g=state();monster(g,11,0,402,'Monstro');const r=activateScroll(g,'candy');assert.equal(r.ok,false);assert.equal(g.players[11].hand.length,1);assert.equal(equip(g),undefined);
});
test('Scroll: Holiday nega mudança de atributo mas preserva vínculo do Equipamento',()=>{
 const g=state();monster(g,11,0,403,'Monstro');activateScroll(g);selectAttr(g,'water');settle(g);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'WATER');
 g.players[22].field.spells[0]=c(68400115,"The Emperor's Holiday",'Trap Card',{ownerId:22,instanceId:'holiday',activated:true,faceDown:false});
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'EARTH');
 g.players[22].field.spells[0]=null;
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'WATER');
});
test('Scroll: alvo inexistente, virado e do adversário com escolha recusada',()=>{
 const g=state();assert.equal(activateScroll(g).ok,false);
 monster(g,22,0,404,'Alvo');g.players[22].field.monsters[0].faceDown=true;
 assert.equal(activateScroll(g).ok,false);
 g.players[22].field.monsters[0].faceDown=false;const r=activateScroll(g,null,22,0);assert.equal(r.ok,true,r.reason);
 assert.equal(selectAttr(g,'dark').ok,true);settle(g);
 assert.equal(viewFor(g,22).players[22].field.monsters[0].attribute,'DARK');
});
test('Amazona: manutenção obrigatória escolhe outro monstro, tributa e não se autotributa',()=>{
 const g=state();const a=monster(g,22,0,AMAZON,'The Unfriendly Amazon');const m=monster(g,22,1,500,'Material');
 end(g);assert.equal(g.pendingChoice?.type,'lon_unfriendly_amazon_upkeep');
 assert.equal(g.pendingChoice?.candidates.length,1);assert.equal(g.pendingChoice.candidates[0].card.instanceId,m.instanceId);
 assert.equal(applyAction(g,11,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId}).ok,false);
 const r=applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
 assert.equal(r.ok,true,r.reason);assert.equal(g.players[22].field.monsters[0].instanceId,a.instanceId);
 assert.equal(g.players[22].field.monsters[1],null);assert.equal(g.players[22].graveyard.some(x=>x.instanceId===m.instanceId),true);
});
test('Amazona: sem outro monstro é destruída automaticamente, sem janela desnecessária',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');end(g);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[22].field.monsters[0],null);
 assert.ok(g.players[22].graveyard.some(x=>x.id===AMAZON));
});
test('Amazona: com Skill Drain não paga Tributo nem se destrói',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');g.players[11].field.spells[0]=c(82732705,'Skill Drain','Trap Card',{instanceId:'drain',ownerId:11,activated:true,faceDown:false});end(g);
 assert.ok(g.players[22].field.monsters[0]);assert.equal(g.pendingChoice,null);
});
test('Amazona: virada para baixo não deve exigir manutenção',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon','EARTH',{faceDown:true});end(g);
 assert.ok(g.players[22].field.monsters[0]);assert.equal(g.pendingChoice,null);
});
test('Amazona: duas cópias permitem tributar uma à outra, sem cobrar novamente a cópia que saiu',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');monster(g,22,1,AMAZON,'The Unfriendly Amazon','EARTH',{instanceId:'amazon2'});
 end(g);assert.equal(g.pendingChoice?.type,'lon_unfriendly_amazon_upkeep');
 const chosen=g.pendingChoice.candidates[0];assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:chosen.choiceId}).ok,true);
 assert.equal(g.players[22].field.monsters.filter(Boolean).length,1);
 assert.equal(g.players[22].graveyard.filter(c=>c.id===AMAZON).length,1);
});
test('Amazona: escolha manipulada de monstro que saiu do campo é rejeitada',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');monster(g,22,1,505,'Material');end(g);
 const id=g.pendingChoice.candidates[0].choiceId;g.players[22].field.monsters[1]=null;
 assert.equal(applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:id}).ok,false);
 assert.ok(g.players[22].field.monsters[0]);
});
test('Amazona: Solomon\'s Lawbook suprime toda Preparação sem Tributo',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');g.players[22].psvSkipNextStandby=true;end(g);
 assert.ok(g.players[22].field.monsters[0]);assert.equal(g.pendingChoice,null);
});

test('Scroll: duas cópias no mesmo monstro aplicam a declaração mais recente e restauram a anterior',()=>{
 const g=state();monster(g,11,0,410,'Cavaleiro');
 activateScroll(g);assert.equal(selectAttr(g,'water').ok,true);settle(g);
 activateScroll(g);assert.equal(selectAttr(g,'fire').ok,true);settle(g);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'FIRE');
 const later=g.players[11].field.spells.findIndex(card=>card?.lonDeclaredAttribute==='fire');
 g.players[11].field.spells[later]=null;
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'WATER');
 g.players[11].field.spells.fill(null);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'EARTH');
});
test('Scroll: não muda o atributo com Equipamento pendente, nem após a carta-alvo sair antes da resolução',()=>{
 const g=state();monster(g,11,0,411,'Cavaleiro');
 const r=activateScroll(g);assert.equal(r.ok,true,r.reason);
 assert.equal(viewFor(g,11).players[11].field.monsters[0].attribute,'EARTH');
 g.players[11].field.monsters[0]=null;
 // Seleção em corrente não pode equipar alvo removido.
 assert.equal(selectAttr(g,'water').ok,false);
 assert.equal(g.players[11].field.spells.every(x=>!x),true);
});
test('Amazona: ao concluir a manutenção, permite a escolha pendente da Aqua Spirit adversária',()=>{
 const g=state();monster(g,22,0,AMAZON,'The Unfriendly Amazon');monster(g,22,1,419,'Material');
 monster(g,11,0,40916023,'Aqua Spirit','WATER');
 end(g);
 assert.equal(g.pendingChoice?.type,'lon_unfriendly_amazon_upkeep');
 const result=applyAction(g,22,{type:'RESOLVE_PENDING_CHOICE',choiceId:g.pendingChoice.candidates[0].choiceId});
 assert.equal(result.ok,true,result.reason);
 assert.equal(g.pendingChoice?.type,'lon_spirit_phase_position');
 assert.equal(g.pendingChoice.playerId,11);
});
