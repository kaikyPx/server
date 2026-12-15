'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createGame, applyAction, viewFor} = require('../src/game/duel.engine');
const {getEffectDefinition} = require('../src/game/effects.registry');
const {isApprovedGameCard,hasValidatedEffect}=require('../src/game/card-eligibility');
const {buildPsvCandidates}=require('../src/game/pharaohs-servant');
const c=(id,name,type='Normal Monster',ext={})=>({id,name,type,level:4,race:'Warrior',atk:1400,def:1200,first_tcg_date:'2002-10-20',...ext});
function game(){
 const g=createGame({duelId:1575,user1:{id:11,username:'Ana'},user2:{id:22,username:'Beto'},
 deck1:Array.from({length:10},(_,i)=>c(10000+i,`Ana ${i}`)),deck2:Array.from({length:10},(_,i)=>c(20000+i,`Beto ${i}`))});
 g.turn=4;g.phase='MAIN1';g.activePlayerId=11;
 for(const id of [11,22]){const p=g.players[id];p.hand=[];p.deck=[];p.graveyard=[];p.field.monsters.fill(null);p.field.spells.fill(null);}
 return g;
}
function place(g,p,slot,card){g.players[p].field.monsters[slot]={faceDown:false,position:'attack',summonedThisTurn:false,...card,ownerId:card.ownerId??p,instanceId:card.instanceId||`field-${p}-${slot}`};return g.players[p].field.monsters[slot];}
function flip(g,slot=0){const r=applyAction(g,11,{type:'FLIP_SUMMON',slot});assert.equal(r.ok,true,r.reason);let n=0;while(g.chain&&n++<12){const r=applyAction(g,g.chain.priorityPlayerId,{type:'CHAIN_PASS'});assert.equal(r.ok,true,r.reason);}assert.equal(g.chain,null);}
function source(g){return place(g,11,0,c(79106360,'Morphing Jar #2','Flip Effect Monster',{level:3,atk:800,def:700,position:'defense',faceDown:true,setTurn:0}));}
test('PSV-040: código oficial, aprovação por testes e deduplicação do catálogo',()=>{
 const item=c(79106360,'Morphing Jar #2','Flip Effect Monster');
 assert.equal(getEffectDefinition(item)?.key,'morphing_jar_2');
 assert.equal(hasValidatedEffect(item),true);assert.equal(isApprovedGameCard(item),true);
 assert.equal(buildPsvCandidates([item,item],[item]).filter(v=>v.id===79106360).length,1);
 assert.equal(isApprovedGameCard(c(79106361,'Morphing Jar #2','Flip Effect Monster')),false);
});
test('devolve monstros de ambos ao Deck, escava até a quantidade de monstros, coloca DEF face-down e envia o restante ao Cemitério',()=>{
 const g=game();source(g);place(g,22,0,c(201,'Beto no campo'));
 const a=g.players[11],b=g.players[22];
 a.deck=[c(301,'Ana especial', 'Normal Monster',{ownerId:11,instanceId:'new-a'}),c(302,'Magia escavada','Spell Card',{ownerId:11,instanceId:'spell-a'})];
 b.deck=[c(401,'Beto especial','Normal Monster',{ownerId:22,instanceId:'new-b'}),c(402,'Armadilha escavada','Trap Card',{ownerId:22,instanceId:'trap-b'})];
 // Pop e shuffle usam decks randomizados: 1 monstro retornado a cada Deck.
 flip(g);
 assert.equal(a.field.monsters.filter(Boolean).length,1);
 assert.equal(b.field.monsters.filter(Boolean).length,1);
 assert.ok(a.field.monsters.some(m=>m?.position==='defense'&&m.faceDown));
 assert.ok(b.field.monsters.some(m=>m?.position==='defense'&&m.faceDown));
 // O próprio Jarro pode ser escavado e Invocado novamente; isso é válido.
 assert.equal(a.hand.length,0);assert.equal(b.hand.length,0);
 assert.equal(a.field.monsters.filter(m=>m?.id===79106360).length+a.deck.filter(m=>m.id===79106360).length+a.graveyard.filter(m=>m.id===79106360).length,1);
 assert.equal(g.status,'active');
});
test('os monstros voltam ao Deck do DONO, não do controlador (troca de controle)',()=>{
 const g=game();source(g);place(g,22,0,c(110,'Roubado','Normal Monster',{ownerId:11,instanceId:'stolen'}));
 const a=g.players[11],b=g.players[22];a.deck=[c(301,'Carta A','Spell Card',{ownerId:11})];b.deck=[c(401,'Carta B','Spell Card',{ownerId:22})];
 flip(g);
 assert.equal(a.deck.some(x=>x.id===110),false); // voltou para o Deck e foi escavado
 assert.equal(b.deck.some(x=>x.id===110),false);
 assert.equal(a.graveyard.some(x=>x.id===110)||a.field.monsters.some(x=>x?.id===110),true);
 assert.equal(b.graveyard.some(x=>x.id===110),false);
 assert.equal(b.graveyard.length,0); // não escava sem monstros devolvidos ao seu Deck
});
test('fusões retornam ao Deck Extra e não contam para escavação; Magias ficam no Deck se o número for zero',()=>{
 const g=game();source(g);place(g,22,1,c(102,'Fusão','Fusion Monster',{ownerId:22,instanceId:'fusion'}));
 g.players[11].deck=[];g.players[22].deck=[c(501,'Magia','Spell Card',{ownerId:22})];g.players[22].extraDeck=[];
 flip(g);
 assert.ok(g.players[22].extraDeck.some(x=>x.id===102));
 assert.equal(g.players[22].deck.length,1);
});
test('escavação não dá derrota por deck vazio e Monstro Nível 5 não é Invocado',()=>{
 const g=game();source(g);
 g.players[11].deck=[c(501,'Monstro alto','Effect Monster',{level:5,ownerId:11})];
 flip(g);
 assert.equal(g.status,'active');
 assert.ok(!g.players[11].field.monsters.some(v=>v?.id===501));
 assert.equal(g.players[11].graveyard.some(x=>x.id===501)||g.players[11].deck.some(x=>x.id===501),true);
});
test('Skill Drain impede o FLIP e preserva monstros, enquanto a carta permanece validada',()=>{
 const g=game();source(g);place(g,22,0,c(601,'Alvo'));
 g.players[22].field.spells[0]=c(82732705,'Skill Drain','Trap Card',{instanceId:'skill',ownerId:22,faceDown:false,activated:true});
 flip(g);
 assert.equal(g.players[11].field.monsters[0]?.id,79106360);
 assert.equal(g.players[22].field.monsters[0]?.id,601);
});
test('não revela o conteúdo dos monstros colocados ao adversário',()=>{
 const g=game();source(g);g.players[11].deck=[c(302,'Monstro privado','Normal Monster',{ownerId:11})];flip(g);
 const hidden=g.players[11].field.monsters.find(m=>m?.name==='Monstro privado');
 if(hidden){ assert.equal(hidden.faceDown,true);const v=viewFor(g,22);assert.ok(!JSON.stringify(v.players['11'].field.monsters).includes('Monstro privado')); }
});
