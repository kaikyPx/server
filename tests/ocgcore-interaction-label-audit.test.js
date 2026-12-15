'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {decoratePrompt,descriptionLabel}=require('../engine/ocgcore/prompt-labels');
const {encodeResponse}=require('../engine/ocgcore/dist/responses');
const {DuelSession}=require('../engine/ocgcore/dist/session');
const {driver}=require('../engine/ocgcore/driver');
const {readIndex}=require('../engine/ocgcore/catalog');
const index=readIndex(),lookup=code=>index.get(code);
const desc=(id,slot=0)=>String((BigInt(id)<<20n)|BigInt(slot));
const decorate=(p,v)=>decoratePrompt(p,lookup,v);
test('20 novos IDs de sistema traduzidos, preservando os significados 60/61',()=>{
 const codes=[1,10,11,12,32,60,61,65,80,81,90,94,96,97,210,218,219,220,221,1160];
 for(const id of codes)assert.match(descriptionLabel(String(id),lookup),/[A-Za-zÀ-ÿ]/);
 assert.deepEqual(['60','61'].map(v=>descriptionLabel(v,lookup)),['Cara','Coroa']);
 assert.equal(descriptionLabel('999',lookup),null);
});
test('Opções: índice, ordem e bytes da resposta são idênticos; números reais continuam números',()=>{
 for(const values of [['60','61'],['80','81'],['1',desc(71625222)],['70','71','72'],['999','9999'],[desc(86198326),desc(86198326,1)],[desc(1804528,1),desc(1804528,2)]]){
  const p={kind:'option',player:0,options:values},original=structuredClone(p),q=decorate(p);
  assert.deepEqual(p,original);assert.deepEqual(q.options,values);
  values.forEach((v,i)=>{assert.notEqual(q.optionLabels[i],v);assert.deepEqual(encodeResponse(q,{kind:'option',index:i}),encodeResponse(p,{kind:'option',index:i}));});
 }
 const p={kind:'announceNumber',player:0,options:['60','61','1']};
 assert.deepEqual(decorate(p),p);
 assert.deepEqual(decorate({kind:'option',player:0,options:['60','61']}).optionLabels,['Cara','Coroa']);
});
test('Perguntas de sim/não: novos significados e resposta booleana inalterada',()=>{
 for(const v of ['32','90','94','96','97','210','218','219','220','221',desc(21598948,1),desc(22359980),desc(60082869)]){
  const p={kind:'yesNo',player:0,description:v},q=decorate(p);
  assert.ok(q.question);assert.equal(q.description,p.description);
  for(const yes of [true,false])assert.deepEqual(encodeResponse(q,{kind:p.kind,yes}),encodeResponse(p,{kind:p.kind,yes}));
 }
});
test('Traduções específicas usam o texto real da BabelCDB e não presumem significado de outra versão',()=>{
 assert.equal(descriptionLabel(desc(86198326),lookup),'Ganhar 700 ATK');
 assert.equal(descriptionLabel(desc(86198326,1),lookup),'Ganhar 700 DEF');
 assert.equal(descriptionLabel(desc(1804528,1),lookup),'Descartar 1 carta aleatória da mão');
 assert.equal(descriptionLabel(desc(1804528,2),lookup),'Escolher e destruir 1 monstro no seu campo');
 assert.equal(descriptionLabel(desc(86198326),()=>({str1:'Different effect'})),'Different effect');
 assert.equal(descriptionLabel(desc(86198326),()=>({str1:''})),null);
});
test('IDs reutilizados: Call of the Earthbound só é renomeada na resolução correta',()=>{
 const p={kind:'option',player:0,options:['1213','1214']};
 const visual={chains:[{code:65743242,controller:0,status:'solving'}]};
 const q=decorate(p,visual);
 assert.deepEqual(q.optionLabels,['Redirecionar para ataque direto','Escolher outro monstro como alvo']);
 assert.deepEqual(decorate({...p,options:['1213']},visual).optionLabels,[q.optionLabels[0]]);
 for(const v of [undefined,{chains:[{...visual.chains[0],status:'chained'}]},{chains:[{...visual.chains[0],controller:1}]}])assert.deepEqual(decorate(p,v).optionLabels,['Revelar uma carta','Não revelar uma carta']);
 p.options.forEach((_,i)=>assert.deepEqual(encodeResponse(q,{kind:'option',index:i}),encodeResponse(p,{kind:'option',index:i})));
});
test('Revelação genuína: tipo correto de carta e nenhuma opção inventada',()=>{
 for(const [code,type] of [[5037726,'Armadilha'],[22047978,'Monstro'],[41224658,'Monstro']]){
  const visual={chains:[{code,controller:1,status:'solving'}]};
  for(const options of [['1213','1214'],['1214']]){
   const p={kind:'option',player:0,options},q=decorate(p,visual);
   assert.deepEqual(q.optionLabels,options.map(v=>v==='1213'?`Revelar 1 ${type} da mão`:'Não revelar — deixar o efeito resolver'));
   options.forEach((_,i)=>assert.deepEqual(encodeResponse(q,{kind:'option',index:i}),encodeResponse(p,{kind:'option',index:i})));
  }
 }
});
function step(s,id,action){const v=s.view(id);assert.equal(v.prompt.kind,action.kind);s.submit(id,v.revision,action);}
function coinScenario(choice){
 const id=71625222;
 const s=new DuelSession(driver,{userId:11,main:Array(40).fill(id),extra:[]},{userId:22,main:Array(40).fill(91152256),extra:[]});
 try{
  step(s,11,{kind:'idle',command:'summon',index:0});
  step(s,11,{kind:'place',zones:[{controller:0,location:4,sequence:0}]});
  const v=s.view(11);assert.equal(v.prompt.kind,'idle');
  const i=v.prompt.activate.findIndex(o=>o.code===id);assert.ok(i>=0);
  step(s,11,{kind:'idle',command:'activate',index:i});
  const coin=s.view(11);assert.equal(coin.prompt.kind,'option');assert.deepEqual(coin.prompt.options,['60','61']);
  assert.equal(s.view(22).prompt,null);
  const decorated=decorate(coin.prompt,coin.visual);
  assert.deepEqual(decorated.optionLabels,['Cara','Coroa']);assert.equal(decorated.choiceTitle,'Escolha cara ou coroa');
  step(s,11,{kind:'option',index:choice});
  assert.equal(s.view(11).status,'waiting');
  assert.ok(s.view(11).visual.events.some(e=>e.kind==='random'&&e.action==='coin'&&e.results.length===1));
 }finally{s.close();}
}
test('Motor real: Mago do Tempo — Cara',()=>coinScenario(0));
test('Motor real: Mago do Tempo — Coroa',()=>coinScenario(1));
test('Motor real: 7 Completed — bônus de ATK e DEF preservados',()=>{
 const EQUIP=86198326;
 const machine=Array.from(index.values()).find(c=>c.type===17&&c.race==='32'&&c.level===4&&c.atk>0&&c.def>0&&c.alias===0);
 assert.ok(machine);
 for(const choice of [0,1]){
  const s=new DuelSession(driver,{userId:11,main:[...Array(39).fill(EQUIP),machine.id],extra:[]},{userId:22,main:Array(40).fill(91152256),extra:[]});
  try{
   const v=s.view(11),i=v.prompt.summon.findIndex(o=>o.code===machine.id);assert.ok(i>=0);
   step(s,11,{kind:'idle',command:'summon',index:i});
   step(s,11,{kind:'place',zones:[{controller:0,location:4,sequence:0}]});
   const idle=s.view(11).prompt,j=idle.activate.findIndex(o=>o.code===EQUIP);assert.ok(j>=0);
   step(s,11,{kind:'idle',command:'activate',index:j});
   step(s,11,{kind:'place',zones:[{controller:0,location:8,sequence:0}]});
   step(s,11,{kind:'selectCard',indices:[0]});
   const v2=s.view(11);
   assert.equal(v2.prompt.kind,'option');assert.deepEqual(decorate(v2.prompt,v2.visual).optionLabels,['Ganhar 700 ATK','Ganhar 700 DEF']);
   step(s,11,{kind:'option',index:choice});
   const m=s.view(11).field.players[0].zones.monsters[0];
   assert.equal(m.attack,machine.atk+(choice===0?700:0));assert.equal(m.defense,machine.def+(choice===1?700:0));
  }finally{s.close();}
 }
});
