'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {decoratePrompt,descriptionLabel}=require('../engine/ocgcore/prompt-labels');
const {encodeResponse}=require('../engine/ocgcore/dist/responses');
const {driver}=require('../engine/ocgcore/driver');
const {readIndex}=require('../engine/ocgcore/catalog');
const {createGame,viewFor,applyAction,closeGame}=require('../src/game/ocgcore.engine');
const index=readIndex(),lookup=id=>index.get(id);
const DRAIN=59344077,POT=55144522,NORMAL=1184620;
const visual={chains:[{code:DRAIN,controller:0,status:'solving'}]};
test('Replay: descrição 30 e respostas booleanas originais; ataque direto não é replay',()=>{
 const p={kind:'yesNo',player:0,description:'30'};
 const q=decoratePrompt(p,lookup);
 assert.equal(q.purpose,'attackReplay');assert.match(q.question,/continuar o ataque/);
 for(const yes of [true,false])assert.deepEqual(encodeResponse(p,{kind:'yesNo',yes}),encodeResponse(q,{kind:'yesNo',yes}));
 assert.equal(decoratePrompt({...p,description:'31'},lookup).purpose,undefined);
 assert.equal(descriptionLabel('31',lookup),'Ataque direto?');
});
test('Magic Drain: rótulos contextuais, índices preservados e sem alteração nas outras cartas',()=>{
 for(const options of [['1213','1214'],['1214']]){
  const p={kind:'option',player:1,options};const q=decoratePrompt(p,lookup,visual);
  assert.equal(q.purpose,'magicDrainOption');
  assert.deepEqual(q.optionLabels,options.map(x=>x==='1213'?'Descartar 1 Magia':'Não descartar — aceitar a negação'));
  options.forEach((_,index)=>assert.deepEqual(encodeResponse(q,{kind:'option',index}),encodeResponse(p,{kind:'option',index})));
  for(const context of [undefined,{chains:[{...visual.chains[0],code:22047978}]},{chains:[{...visual.chains[0],status:'chained'}]}])assert.equal(decoratePrompt(p,lookup,context).purpose,undefined);
 }
 assert.equal(descriptionLabel('1213',lookup),'Revelar uma carta');
 assert.equal(decoratePrompt({kind:'option',player:0,options:['1213','1214']},lookup,visual).purpose,undefined);
});
const normals=[...index.values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
function scenario(extraSpell,discard){
 const native={...driver,createDuel(){return driver.createDuel(Array(40).fill(DRAIN),[],extraSpell?Array(40).fill(POT):[...Array(39).fill(NORMAL),POT],[]);}};
 const g=createGame({duelId:981,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:normals,deck2:normals},native);
 let set=false,activated=false,drained=false,option=false,selected=false;
 try{
  for(let i=0;i<80;i++){
   const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;let response;
   if(option&&(!discard||selected)&&p.kind==='idle'&&g.turn===2){
    assert.equal(v.players[22].graveyard.filter(c=>c.id===POT).length,discard?2:1);
    assert.equal(v.players[22].handCount,discard?6:5);
    return;
   }
   if(p.kind==='idle'){
    if(g.turn===1&&!set){set=true;response={kind:p.kind,command:'setSpellTrap',index:0};}
    else if(g.turn===2&&!activated){const index=p.activate.findIndex(o=>o.code===POT);assert.ok(index>=0);activated=true;response={kind:p.kind,command:'activate',index};}
    else response={kind:p.kind,command:'end'};
   }else if(p.kind==='place')response={kind:p.kind,zones:[{controller:p.player,location:8,sequence:0}]};
   else if(p.kind==='chainPrompt'){
    const index=p.options.findIndex(o=>o.code===DRAIN);
    if(activated&&!drained&&index>=0){drained=true;response={kind:p.kind,index};}
    else response={kind:p.kind,index:null};
   }else if(p.kind==='option'){
    assert.equal(id,22);assert.equal(viewFor(g,11).ocgPrompt,null);
    assert.equal(p.purpose,'magicDrainOption',JSON.stringify(v.ocgVisual.chains));
    assert.deepEqual(p.optionLabels,extraSpell?['Descartar 1 Magia','Não descartar — aceitar a negação']:['Não descartar — aceitar a negação']);
    option=true;response={kind:p.kind,index:discard?0:p.options.length-1};
   }else if(p.kind==='selectCard'){
    assert.equal(id,22);assert.equal(p.purpose,'magicDrainDiscard');assert.equal(viewFor(g,11).ocgPrompt,null);
    assert.ok(p.cards.every(c=>c.code===POT));selected=true;response={kind:p.kind,indices:[0]};
   }else throw Error(JSON.stringify(p));
   const r=applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);
  }
  assert.fail('A resolução não chegou ao estado final');
 }finally{closeGame(g);}
}
test('Motor real: Magic Drain — descartar preserva a compra da Magia',()=>scenario(true,true));
test('Motor real: Magic Drain — recusar nega a Magia',()=>scenario(true,false));
test('Motor real: Magic Drain — sem Magia extra, somente aceitar a negação',()=>scenario(false,false));

function replayScenario(yes){
 const GOAT=73915051;
 const native={...driver,createDuel(){return driver.createDuel(Array(40).fill(GOAT),[],Array(40).fill(NORMAL),[]);}};
 const g=createGame({duelId:982,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:normals,deck2:normals},native);
 let set=false,summon=false,attack=false,goat=false,replay=false,retarget=false;
 try{
  for(let i=0;i<100;i++){
   const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;let response;
   if(replay&&p.kind==='battlePrompt'){
    assert.equal(retarget,yes);assert.equal(v.players[11].lifePoints,8000);
    assert.equal(p.attack.length,0);return;
   }
   if(p.kind==='idle'){
    if(g.turn===1&&!set){set=true;response={kind:p.kind,command:'setSpellTrap',index:0};}
    else if(g.turn===2&&!summon){summon=true;response={kind:p.kind,command:'summon',index:0};}
    else if(g.turn===2&&p.battle)response={kind:p.kind,command:'battle'};
    else response={kind:p.kind,command:'end'};
   }else if(p.kind==='place'){
    const zones=[];for(let seq=0;seq<5&&zones.length<p.count;seq++){
     const loc=g.turn===1?8:4;const bit=1<<((loc===8?8:0)+seq);
     if(!(p.mask&bit))zones.push({controller:p.player,location:loc,sequence:seq});
    }assert.equal(zones.length,p.count);response={kind:p.kind,zones};
   }else if(p.kind==='battlePrompt'){assert.equal(attack,false);attack=true;response={kind:p.kind,command:'attack',index:0};}
   else if(p.kind==='chainPrompt'){
    const index=p.options.findIndex(o=>o.code===GOAT);
    if(attack&&!goat&&index>=0){goat=true;response={kind:p.kind,index};}
    else response={kind:p.kind,index:null};
   }else if(p.kind==='yesNo'&&p.description==='30'){
    assert.equal(id,22);assert.equal(p.purpose,'attackReplay');assert.equal(viewFor(g,11).ocgPrompt,null);
    replay=true;response={kind:p.kind,yes};
   }else if(p.kind==='selectCard'&&p.purpose==='attackTarget'){
    assert.ok(replay&&yes);retarget=true;response={kind:p.kind,indices:[0]};
   }else if(p.kind==='selectPosition')response={kind:p.kind,position:[1,4,2,8].find(x=>p.positions&x)};
   else throw Error(JSON.stringify(p));
   const r=applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);
  }assert.fail('Replay não concluído');
 }finally{closeGame(g);}
}
test('Motor real: replay após Scapegoat — continuar e selecionar novo alvo',()=>replayScenario(true));
test('Motor real: replay após Scapegoat — cancelar sem dano',()=>replayScenario(false));

test('React: títulos específicos e ações de replay preservam o booleano enviado',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const read=f=>fs.readFileSync(path.join(__dirname,'../frontend/src/features/duel',f),'utf8');
 const modal=read('components/ocg/OcgDecisionWindow.tsx'),panel=read('ocgcore/PromptPanel.tsx');
 for(const purpose of ['attackReplay','magicDrainOption','magicDrainDiscard'])assert.ok(modal.includes("p.purpose === '"+purpose+"'"));
 assert.match(panel,/button\(p\.purpose==='attackReplay'\?'Continuar ataque':'Sim',\{kind:k,yes:true\}\)/);
 assert.match(panel,/button\(p\.purpose==='attackReplay'\?'Cancelar ataque':'Não',\{kind:k,yes:false\}\)/);
 assert.ok(panel.includes("p.purpose==='magicDrainDiscard'?'Descartar Magia'"));
});
