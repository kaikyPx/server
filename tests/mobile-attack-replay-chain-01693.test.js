'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createGame,applyAction,viewFor}=require('../src/game/duel.engine');
const {syncDuelClock,opponentResponsePlayer,RESPONSE_DURATION_MS}=require('../src/sockets/duel-clock');
const root=path.resolve(__dirname,'..');
let serial=0;
const card=(id,name,type='Normal Monster',extra={})=>({id,name,type,card_type:type,atk:1800,def:1000,level:4,race:'Warrior',attribute:'EARTH',instanceId:`r-${++serial}`,...extra});
function setup(){
 const deck=n=>Array.from({length:40},(_,i)=>card(n*1000+i,`Carta ${n}-${i}`));
 const g=createGame({duelId:1693,user1:{id:1,username:'Atacante'},user2:{id:2,username:'Defensor'},deck1:deck(1),deck2:deck(2)});
 g.turn=5;g.phase='BATTLE';g.activePlayerId=1;
 for(const p of Object.values(g.players)){p.field.monsters.fill(null);p.field.spells.fill(null);p.graveyard=[];p.hand=[];}
 return g;
}
function action(g,id,type,extra={}){const result=applyAction(g,id,{type,...extra});assert.equal(result.ok,true,`${type} - ${result.reason}`);return result;}
function monster(g,id,slot,atk=1500){const m=card(46000+slot+id,`Monstro ${id}/${slot}`,'Normal Monster',{atk,ownerId:id,faceDown:false,position:'attack'});g.players[id].field.monsters[slot]=m;return m;}
function response(g,id=2,name='Waboku',cardId=12607053){g.players[id].field.spells[0]=card(cardId,name,'Trap Card',{race:'Normal',setTurn:3,faceDown:true,ownerId:id});}
function pass(g){for(let i=0;i<10&&g.chain;i++){action(g,g.chain.priorityPlayerId,'CHAIN_PASS');}assert.equal(g.chain,null);}

test('0.16.93: replay real — Scapegoat cria quatro monstros durante corrente de ataque direto',()=>{
 const g=setup(),a=monster(g,1,0,2200);
 g.players[2].field.spells[0]=card(73915051,'Scapegoat','Spell Card',{race:'Quick-Play',setTurn:3,faceDown:true,ownerId:2});
 const attack=action(g,1,'ATTACK',{attackerSlot:0,targetSlot:null});
 assert.ok(attack.chainOpened,'Scapegoat deve abrir a janela adversaria');
 action(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0});pass(g);
 assert.equal(g.players[2].field.monsters.filter(Boolean).length,4);
 assert.equal(g.pendingChoice?.type,'attack_replay');
 assert.equal(g.pendingChoice?.playerId,1);
 assert.equal(g.pendingChoice?.candidates.length,4,'ataque direto nao e mais permitido');
 assert.equal(a.hasAttacked,true,'ataque foi consumido na declaracao');
 assert.equal(g.players[2].lifePoints,8000,'nao ocorre dano antes da escolha');
 assert.ok(!viewFor(g,2).pendingChoice.candidates,'adversario nao recebe opcoes privadas');
 const available=g.pendingChoice.candidates.find(c=>c.replaySlot===0);
 assert.equal(applyAction(g,2,{type:'RESOLVE_PENDING_CHOICE',choiceId:available.choiceId}).ok,false);
 assert.equal(applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'inventado'}).ok,false);
 action(g,1,'RESOLVE_PENDING_CHOICE',{choiceId:available.choiceId});
 assert.equal(g.pendingChoice,null);assert.equal(g.players[2].field.monsters.filter(Boolean).length,3,'dano so depois de confirmar');
 assert.equal(g.players[2].lifePoints,8000,'ovelha em defesa nao perde PV');
 assert.equal(a.psvAttackCount,1,'nao duplica custos ou ataque');
});

test('0.16.93: cancelar replay consome ataque e nao causa dano',()=>{
 const g=setup(),a=monster(g,1,0,2100);
 response(g);
 action(g,1,'ATTACK',{attackerSlot:0,targetSlot:null});
 monster(g,2,1,1000);
 pass(g);assert.equal(g.pendingChoice?.type,'attack_replay');
 action(g,1,'RESOLVE_PENDING_CHOICE',{decline:true});
 assert.equal(g.pendingChoice,null);assert.equal(a.hasAttacked,true);assert.equal(a.psvAttackCount,1);
 assert.equal(g.players[2].lifePoints,8000);
 assert.equal(applyAction(g,1,{type:'ATTACK',attackerSlot:0,targetSlot:1}).ok,false,'nao ganha segundo ataque ao cancelar');
});

test('0.16.93: replay quando um monstro e substituido por outro sem alterar contagem',()=>{
 const g=setup();monster(g,1,0,2200);monster(g,2,0,800);response(g);
 action(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});
 g.players[2].field.monsters[0]=null;const next=monster(g,2,1,900);
 pass(g);assert.equal(g.pendingChoice?.type,'attack_replay');
 const option=g.pendingChoice.candidates.find(c=>c.replayInstanceId===next.instanceId);assert.ok(option);
 const fake=applyAction(g,1,{type:'RESOLVE_PENDING_CHOICE',choiceId:'diferente'});assert.equal(fake.ok,false);
 action(g,1,'RESOLVE_PENDING_CHOICE',{choiceId:option.choiceId});
 assert.equal(g.players[2].field.monsters[1],null);
 assert.equal(g.players[2].lifePoints,6700);
});

test('0.16.93: corrente sem alteracao no campo segue combate sem replay',()=>{
 const g=setup();monster(g,1,0,2000);const defender=monster(g,2,0,900);response(g);
 action(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});action(g,2,'CHAIN_ACTIVATE',{source:'spell',slot:0});pass(g);
 assert.equal(g.pendingChoice,null);assert.equal(g.players[2].field.monsters[0],defender,'Waboku impediu destruicao');
 assert.equal(g.players[2].lifePoints,8000);
});

test('0.16.93: atacante removido durante resposta cancela ataque sem oferecer replay',()=>{
 const g=setup();monster(g,1,0,2000);monster(g,2,0,900);response(g);
 action(g,1,'ATTACK',{attackerSlot:0,targetSlot:0});
 g.players[1].field.monsters[0]=null;monster(g,2,1,300);
 pass(g);assert.equal(g.pendingChoice,null);
});

test('0.16.93: corrente tem precedencia sobre janela da Fase Final mesmo se prioridade for jogador ativo',()=>{
 const g=setup();g.phase='END';g.finalPhaseWindow={playerId:2,turnPlayerId:1};
 g.chain={priorityPlayerId:1,context:{kind:'effect'},links:[]};
 assert.deepEqual(opponentResponsePlayer(g),{playerId:1,action:'CHAIN_PASS'});
 assert.equal(syncDuelClock(g,1000).mode,'response');
 assert.equal(g.duelClock.responseAction,'CHAIN_PASS');assert.equal(g.duelClock.deadlineAt,1000+RESPONSE_DURATION_MS);
});

test('0.16.93: escolhas obrigatorias tem prazo, nao geram auto-passe invalido',()=>{
 const g=setup();g.chain={priorityPlayerId:2,context:{kind:'attack'},links:[]};
 g.pendingChoice={type:'effect_target',playerId:1,candidates:[{choiceId:'c1'}]};
 assert.deepEqual(opponentResponsePlayer(g),{playerId:1,action:'CHOICE_TIMEOUT'});
 let clock=syncDuelClock(g,1000);
 assert.equal(clock.playerId,1);assert.equal(clock.responseAction,'CHOICE_TIMEOUT');
 g.pendingChoice=null;clock=syncDuelClock(g,2000);
 assert.equal(clock.playerId,2);assert.equal(clock.responseAction,'CHAIN_PASS');
 g.pendingOfferingSummon={playerId:1};
 clock=syncDuelClock(g,3000);assert.equal(clock.playerId,1);assert.equal(clock.responseAction,'CHOICE_TIMEOUT');
});

test('0.16.93: modal compacto e replay integrados ao cliente e servidor sem clicar em alvos inexistentes',()=>{
 const socket=fs.readFileSync(path.join(root,'src/sockets/duel.socket.js'),'utf8');
 assert.match(socket,/CHOICE_TIMEOUT/);
 assert.doesNotMatch(socket,/Auto-passe adiado no duelo/,'sem loop infinito de auto-passe');
});
