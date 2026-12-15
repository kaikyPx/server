'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {stripTypeScriptTypes}=require('node:module');
const {driver}=require('../engine/ocgcore/driver');
const {createGame,applyAction,viewFor,closeGame}=require('../src/game/ocgcore.engine');
const {readIndex}=require('../engine/ocgcore/catalog');
const front=path.join(__dirname,'../frontend/src/features/duel');const read=p=>fs.readFileSync(path.join(front,p),'utf8');
const pref=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read('ocgcore/responsePreference.ts'))).toString('base64'));
test('Auto pula fases intermediárias, mas preserva o fim do turno',async()=>{
 const {mayAutoPassFreeResponse:pass}=await pref;
 const v={status:'active',viewerId:11,ocgWaitingPlayerId:11,ocgRevision:1,chain:null};
 const p={kind:'chainPrompt',player:0,forced:false,specialCount:0,timing:0,opponentTiming:0,options:[{code:12607053,mode:0}]};
 for(const phase of ['MAIN1','BATTLE','MAIN2','END','DRAW','STANDBY',undefined,'UNKNOWN'])for(const timing of [0,1,2,4,8,16,32,0x4000000,0x210000])assert.equal(pass({...p,timing},{...v,phase}),!!phase&&phase!=='UNKNOWN'&&phase!=='END'&&timing!==32,`${phase}:${timing}`);
 for(const phase of ['DRAW','STANDBY']){for(const timing of [0,1,2,0x210000])assert.equal(pass({...p,timing},{...v,phase}),true);for(const opponentTiming of [0x40,0x1000,0x800000])assert.equal(pass({...p,opponentTiming},{...v,phase}),false);}
});
test('OCGCore real: Auto preserva Waboku no fim do turno e pula nas fases intermediárias',async()=>{
 const {mayAutoPassFreeResponse:pass}=await pref;
 const normals=[...readIndex().values()].filter(c=>c.type===17&&c.alias===0&&c.level>0&&c.level<=4).slice(0,40);
 const g=createGame({duelId:835,user1:{id:11,username:'A'},user2:{id:22,username:'B'},deck1:normals,deck2:normals},{...driver,createDuel(){return driver.createDuel(Array(40).fill(12607053),[],Array(40).fill(46986414),[]);}});
 const seen=new Set();let set=false,battle=false;
 try{for(let i=0;i<50&&g.turn<=2;i++){
 const v=viewFor(g,g.waitingPlayerId),p=v.ocgPrompt;let response;
 if(p.kind==='idle'){if(!set){set=true;response={kind:'idle',command:'setSpellTrap',index:0};}else if(g.turn===2&&!battle){battle=true;response={kind:'idle',command:'battle'};}else response={kind:'idle',command:'end'};}
 else if(p.kind==='place')response={kind:'place',zones:[{controller:0,location:8,sequence:0}]};
 else if(p.kind==='chainPrompt'){assert.equal(v.viewerId,11);assert.ok(p.options.some(o=>o.code===12607053));assert.equal(pass(p,v),v.phase!=='END'&&!((p.timing|p.opponentTiming)&32),JSON.stringify(p));seen.add(`${v.phase}:${p.timing|p.opponentTiming}`);response={kind:p.kind,index:null};}
 else if(p.kind==='battlePrompt')response={kind:p.kind,command:'main2'};else throw Error(p.kind);
 const r=applyAction(g,g.waitingPlayerId,{type:'OCG_RESPONSE',ocgRevision:v.ocgRevision,response});assert.ok(r.ok,r.reason);
 }
 assert.equal(g.turn,3);for(const k of ['DRAW:2162688','STANDBY:2','MAIN1:4','BATTLE:67108864','BATTLE:16','MAIN2:4','END:32'])assert.ok(seen.has(k),k);
 }finally{closeGame(g);}
});
test('minimizar retira a identidade visual do modal sem desmontar as escolhas e impede foco',()=>{
 const s=read('components/decision/DecisionShell.tsx');assert.match(s,/hidden=\{minimized\} inert=\{minimized\}/);assert.match(s,/id=\{minimized \? undefined : id\}/);assert.match(s,/className=\{minimized \? 'md-decision-minimized' : `duel-activation-window/);assert.match(s,/role=\{minimized \? undefined : 'dialog'\}/);assert.match(s,/activation-window-content \$\{contentClassName\}`\}>\{children\}/);assert.match(read('ocgcore/prompt.css'),/\.md-decision-minimized\[hidden\] \{ display:none !important/);
});
