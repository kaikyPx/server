'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{stripTypeScriptTypes}=require('node:module');
const {createGame,viewFor,applyAction,closeGame}=require('../src/game/ocgcore.engine');
const {driver}=require('../engine/ocgcore/driver');const {readIndex}=require('../engine/ocgcore/catalog');
const path=require('node:path');const front=path.join(__dirname,'../frontend/src/features/duel');const read=p=>fs.readFileSync(path.join(front,p),'utf8');
const pref=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('ocgcore/responsePreference.ts'))).toString('base64'));
const REINFORCEMENTS=17814387, NORMAL=1184620;
async function scenario(faceDown){
 const {mayAutoPassFreeResponse:pass}=await pref;
 const normals=[...readIndex().values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
 const native={...driver,createDuel(){return driver.createDuel(Array.from({length:40},(_,i)=>i%2?REINFORCEMENTS:NORMAL),[],Array(40).fill(NORMAL),[]);}};
 const g=createGame({duelId:954,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:normals,deck2:normals},native);
 let first=false,trap=false,second=false,attacked=false;const seen=[];
 try{for(let i=0;i<100&&g.turn<=2;i++){
 const id=g.waitingPlayerId,v=viewFor(g,id),p=v.ocgPrompt;let response;
 if(p.kind==='idle'){
  if(g.turn===1&&!first){first=true;response={kind:p.kind,command:faceDown?'setMonster':'summon',index:0};}
  else if(g.turn===1&&!trap){trap=true;response={kind:p.kind,command:'setSpellTrap',index:0};}
  else if(g.turn===2&&!second){second=true;response={kind:p.kind,command:'summon',index:0};}
  else if(g.turn===2&&p.battle)response={kind:p.kind,command:'battle'};
  else response={kind:p.kind,command:'end'};
 }else if(p.kind==='place'){
  const loc=g.turn===1&&trap?8:4;response={kind:p.kind,zones:[{controller:p.player,location:loc,sequence:0}]};
 }else if(p.kind==='battlePrompt'){
  response=attacked?{kind:p.kind,command:'main2'}:{kind:p.kind,command:'attack',index:0};attacked=true;
 }else if(p.kind==='selectCard')response={kind:p.kind,indices:[0]};
 else if(p.kind==='chainPrompt'){
  if(p.attackResponse){assert.equal(id,11);assert.equal(viewFor(g,22).ocgPrompt,null);assert.ok(p.options.some(o=>o.code===REINFORCEMENTS));seen.push({stage:p.attackResponse.stage,repeat:p.attackResponse.repeat,auto:pass(p,v),special:p.specialCount});}
  response={kind:p.kind,index:null};
 }else throw Error(p.kind);
 const r=applyAction(g,id,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);
 }assert.ok(attacked);assert.equal(g.turn,3);return seen;
 }finally{closeGame(g);}
}
test('OCGCore real: Reforços conserva declaração, pula duas repetições livres, mantém resposta específica de dano',async()=>{
 const seen=await scenario(false);assert.deepEqual(seen.map(x=>[x.stage,x.repeat,x.auto]),[['declaration',false,false],['beforeDamage',true,true],['damage',true,true],['damage',false,false]]);assert.ok(seen[3].special>0);
});
test('OCGCore real: defensor revelado mantém janela de dano',async()=>{
 const seen=await scenario(true);assert.equal(seen[0].stage,'declaration');assert.equal(seen[0].auto,false);assert.ok(seen.some(x=>x.stage==='damage'&&!x.auto&&x.special>0));
});
test('Auto exige evidência de repetição, opção livre e revisão válida, nunca corrente ou resposta recomendada',async()=>{
 const {mayAutoPassFreeResponse:pass}=await pref;
 const v={status:'active',phase:'BATTLE',viewerId:11,ocgWaitingPlayerId:11,ocgRevision:4,chain:{context:{kind:'attack'},links:[]},ocgVisual:{attack:{},chains:[]}};
 const p={kind:'chainPrompt',player:0,forced:false,specialCount:0,timing:0x1000000,opponentTiming:0x1000000,options:[{code:REINFORCEMENTS,mode:0}],attackResponse:{stage:'beforeDamage',repeat:true}};
 assert.equal(pass(p,v),true);
 for(const change of [{attackResponse:undefined},{attackResponse:{stage:'beforeDamage',repeat:false}},{forced:true},{specialCount:1},{options:[{mode:1}]},{options:[]},{timing:0x2000},{kind:'selectCard'}])assert.equal(pass({...p,...change},v),false,JSON.stringify(change));
 for(const change of [{ocgWaitingPlayerId:22},{ocgRevision:undefined},{status:'finished'},{phase:'END'},{chain:{links:[{}]}},{ocgVisual:{attack:{},chains:[{}]}}])assert.equal(pass(p,{...v,...change}),false,JSON.stringify(change));
});
test('UI distingue declaração, etapa de dano e corrente; modo Todas não passa automaticamente',()=>{
 const board=read('components/DuelBoardView.tsx');assert.match(board,/autoFreeResponses&&duelState&&mayAutoPassFreeResponse/);
 const modal=read('components/ocg/OcgDecisionWindow.tsx');assert.match(modal,/Ativar antes do cálculo de dano\?/);assert.match(modal,/Ativar antes do combate\?/);assert.match(modal,/Responder ao ataque\?/);assert.match(modal,/Responder ao efeito\?/);
});
