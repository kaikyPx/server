'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {readIndex}=require('../engine/ocgcore/catalog');
const {driver}=require('../engine/ocgcore/driver');
const {createGame,applyAction,viewFor,closeGame}=require('../src/game/ocgcore.engine');
const {consumeVisual,newVisualState}=require('../engine/ocgcore/dist/visual-events');
const db=readIndex();
const normals=[...db.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
function make(codes){
 const d=[...codes.map(c=>db.get(c)),...normals.filter(c=>!codes.includes(c.id)).slice(0,40-codes.length)];
 const native={...driver,createDuel(a,e,b,f){return driver.createDuel([...a].sort((x,y)=>Number(codes.includes(x))-Number(codes.includes(y))),e,b,f);}};
 return createGame({duelId:71,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:d,deck2:normals},native);
}
function current(g){return viewFor(g,g.waitingPlayerId);}
function send(g,a){const v=current(g);assert.equal(v.ocgPrompt.kind,a.kind,JSON.stringify(v.ocgPrompt));const r=applyAction(g,g.waitingPlayerId,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response:a});assert.equal(r.ok,true,r.reason);assert.equal(g.status,'active',g.finishReason);return current(g);}
function place(p){const zones=[];for(const controller of [p.player,1-p.player])for(const location of [4,8])for(let sequence=0;sequence<5;sequence++){const bit=(1<<((controller===p.player?0:16)+(location===4?0:8)+sequence))>>>0;if(!(p.mask&bit))zones.push({controller,location,sequence});}return {kind:p.kind,zones:zones.slice(0,p.count)};}
function reach(g,kind='idle'){for(let i=0;i<30;i++){const p=current(g).ocgPrompt;if(p.kind===kind)return p;if(p.kind==='place')send(g,place(p));else if(p.kind==='chainPrompt')send(g,{kind:p.kind,index:p.forced?0:null});else if(p.kind==='selectPosition')send(g,{kind:p.kind,position:[1,4,8,2].find(n=>p.positions&n)});else throw Error(JSON.stringify(p));}throw Error('Too many prompts');}
function command(g,command,code){const p=reach(g);const i=p[command].findIndex(c=>c.code===code);assert.ok(i>=0,JSON.stringify(p));send(g,{kind:'idle',command,index:i});}
function notices(g,key){const a=viewFor(g,11).log.map(x=>x[key]).filter(Boolean),b=viewFor(g,22).log.map(x=>x[key]).filter(Boolean);assert.deepEqual(a,b);return a;}
function assertDecl(g,title,label){const x=notices(g,'declaration').at(-1);assert.ok(x);assert.equal(x.title,title);assert.deepEqual(x.labels,[label]);return x;}

test('eventos públicos: contadores preservam quantidade, referência e remoção; movimento não transfere animação',()=>{
 const s=newVisualState();const card={controller:0,location:4,sequence:1};
 consumeVisual(s,{kind:'counter',action:'add',counterType:1,count:2,card});consumeVisual(s,{kind:'counter',action:'remove',counterType:1,count:1,card});
 assert.deepEqual(s.events.map(e=>[e.kind,e.action,e.count]),[['counter','add',2],['counter','remove',1]]);
 consumeVisual(s,{kind:'move',code:123,from:card,to:null});assert.ok(s.events.filter(e=>e.kind==='counter').every(e=>e.card===null));
 consumeVisual(s,{kind:'counter',action:'add',counterType:1,count:4,card:{controller:0,location:2,sequence:0}});assert.equal(s.events.filter(e=>e.kind==='counter').length,2);
});
test('eventos públicos: somente hints explícitos de declaração, não seleções privadas',()=>{
 const s=newVisualState();for(const hintType of [1,2,3,4,5,10,11])consumeVisual(s,{kind:'hint',hintType,player:1,value:'123'});assert.deepEqual(s.events,[]);
 for(const [hintType,action] of [[6,'race'],[7,'attribute'],[8,'card'],[9,'number']]){consumeVisual(s,{kind:'hint',hintType,player:1,value:'123'});assert.deepEqual(s.events.at(-1),{kind:'declaration',action,player:1,value:'123'});}
});
test('motor real: moeda e dado preservam todos os resultados, IDs de três partes e visão dos dois duelistas',()=>{
 for(const [code,kind] of [[37812118,'coin'],[74137509,'dice']]){const g=make([code]);try{if(kind==='dice'){reach(g);send(g,{kind:'idle',command:'summon',index:0});reach(g);}command(g,'activate',code);reach(g);const x=notices(g,'chanceRoll').at(-1);assert.ok(x);assert.match(x.id,/^71-\d+-\d+$/);assert.equal(x.kind,kind);assert.equal(x.playerId,11);assert.equal(x.outcomes.length,1);assert.ok(kind==='coin'?['heads','tails'].includes(x.outcomes[0]):x.outcomes[0]>=1&&x.outcomes[0]<=6);assert.equal(viewFor(g,22).players[11].hand.length,0);}finally{closeGame(g);}}
});
test('motor real: Prohibition publica nome e imagem da carta declarada para ambos, sem opções privadas',()=>{
 const g=make([43711255]);try{command(g,'activate',43711255);reach(g,'announceCard');assert.equal(viewFor(g,22).ocgPrompt,null);assert.equal(notices(g,'declaration').length,0);send(g,{kind:'announceCard',code:46986414});const x=assertDecl(g,'Nome da carta',db.get(46986414).name);assert.equal(x.imageUrl,'/api/deck-share-art/46986414');assert.equal(x.playerId,11);}finally{closeGame(g);}
});
test('motor real: DNA Surgery e DNA Transplant publicam tipo e atributo confirmados',()=>{
 for(const [code,action,mask,title,label] of [[74701381,'race','8192','Tipo de monstro','Dragão'],[56769674,'attribute','16','Atributo','LUZ']]){const g=make([code]);try{command(g,'setSpellTrap',code);reach(g);send(g,{kind:'idle',command:'end'});const p=reach(g,'chainPrompt');const index=p.options.findIndex(c=>c.code===code);assert.ok(index>=0);send(g,{kind:'chainPrompt',index});const m=reach(g,'announceMask');assert.equal(m.action,action);assert.equal(notices(g,'declaration').length,0);send(g,{kind:'announceMask',mask});assertDecl(g,title,label);}finally{closeGame(g);}}
});
test('motor real: Reversal Quiz publica tipo de carta, sem publicar outras escolhas genéricas',()=>{
 const g=make([5990062]);try{command(g,'activate',5990062);reach(g,'option');assert.equal(notices(g,'declaration').length,0);send(g,{kind:'option',index:1});assertDecl(g,'Tipo de carta','Magia');}finally{closeGame(g);}
});
test('motor real: Breaker recebe e consome contador; total e eventos são iguais nos dois lados',()=>{
 const g=make([71413901,55144522]);try{
  command(g,'setSpellTrap',55144522);reach(g);command(g,'summon',71413901);reach(g);
  for(const id of [11,22]){const v=viewFor(g,id),c=v.players[11].field.monsters.find(c=>c?.id===71413901);assert.equal(c.atk,1900);assert.deepEqual(c.counters,[{type:1,count:1}]);assert.ok(v.ocgVisual.events.some(e=>e.kind==='counter'&&e.action==='add'&&e.count===1));}
  command(g,'activate',71413901);reach(g,'selectCard');const p=current(g).ocgPrompt;const i=p.cards.findIndex(c=>c.code===55144522||c.location===8);assert.ok(i>=0);const v=viewFor(g,22);assert.ok(v.ocgVisual.events.some(e=>e.kind==='counter'&&e.action==='remove'&&e.count===1));assert.deepEqual(v.players[11].field.monsters.find(c=>c?.id===71413901).counters,[]);send(g,{kind:'selectCard',indices:[i]});reach(g);
 }finally{closeGame(g);}
});
test('motor real: Reasoning divulga o nível escolhido pelo adversário, sem revelar o Deck',()=>{
 const g=make([58577036]);try{command(g,'activate',58577036);const p=reach(g,'announceNumber');assert.equal(g.waitingPlayerId,22);assert.equal(notices(g,'declaration').length,0);const i=p.options.indexOf('4');assert.ok(i>=0);send(g,{kind:'announceNumber',index:i});const x=assertDecl(g,'Número','4');assert.equal(x.playerId,22);assert.equal(viewFor(g,22).players[11].hand.length,0);}finally{closeGame(g);}
});
test('eventos de chance: lotes múltiplos preservam ordem e não inventam nem alteram os resultados',()=>{
 const s=newVisualState();const coins=[1,0,1],dice=[6,1,4,2];consumeVisual(s,{kind:'random',action:'coin',player:0,results:coins});consumeVisual(s,{kind:'random',action:'dice',player:1,results:dice});coins[0]=0;dice[0]=2;
 assert.deepEqual(s.events,[{kind:'random',action:'coin',player:0,results:[1,0,1]},{kind:'random',action:'dice',player:1,results:[6,1,4,2]}]);
});
