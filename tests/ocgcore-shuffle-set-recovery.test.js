'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {driver}=require('../engine/ocgcore/driver');
const {DuelSession}=require('../engine/ocgcore/dist/session');
const {splitOcgFrames,decodeOcgFrame,projectOcgEvent}=require('../engine/ocgcore/dist/protocol');
const {consumeVisual,newVisualState}=require('../engine/ocgcore/dist/visual-events');
const {isCanceledHttpRequest,isCanceledFileTransfer}=require('../src/services/http-abort');
function ref(controller=0,location=4,sequence=0,position=8){const b=Buffer.alloc(10);b[0]=controller;b[1]=location;b.writeUInt32LE(sequence,2);b.writeUInt32LE(position,6);return b;}
function msg(before,after,location=4){return Buffer.concat([Buffer.from([36,location,before.length]),...before,...after]);}
function decode(payload){return decodeOcgFrame({type:36,payload});}
test('MSG_SHUFFLE_SET_CARD: grupo unitário válido; nenhuma identidade ou destino privado publicado',()=>{
 const e=decode(msg([ref()],[Buffer.alloc(10)]));assert.equal(e.kind,'shuffleSet');assert.deepEqual(e.after,[null]);
 for(const viewer of [0,1])assert.deepEqual(projectOcgEvent(e,viewer),{kind:'shuffleSet',location:4,slots:[{controller:0,sequence:0}]});
 const visual=newVisualState();visual.targets=[{controller:0,location:4,sequence:0}];consumeVisual(visual,e);assert.deepEqual(visual.targets,[]);
});
test('MSG_SHUFFLE_SET_CARD: grupos múltiplos seguem aceitos; dados truncados e localizações inválidas continuam rejeitados',()=>{
 const b=msg([ref(0,4,0),ref(0,4,1)],[Buffer.alloc(10),ref(0,4,0)]);assert.equal(decode(b).before.length,2);
 for(const invalid of [msg([],[]),msg([ref()],[Buffer.alloc(10)],2),msg([ref(0,2)],[Buffer.alloc(10)]),msg([ref(),ref()],[Buffer.alloc(10),Buffer.alloc(10)]),msg([ref()],[ref(0,8)]),b.subarray(0,-1),Buffer.concat([b,Buffer.from([0])])])assert.throws(()=>decode(invalid));
});
test('OCGCore real: Wandering Mummy sozinha emite mensagem 36 de uma carta e duelo segue ativo',()=>{
 const frames=[],diagnostics=[];const d={...driver,onFailure:x=>diagnostics.push(x),respond(id,b){const r=driver.respond(id,b);frames.push(...splitOcgFrames(r.message).filter(f=>f.type===36));return r;}};
 const s=new DuelSession(d,{userId:11,main:Array(40).fill(42994702),extra:[]},{userId:22,main:Array(40).fill(46986414),extra:[]});
 const step=(id,a)=>s.submit(id,s.view(id).revision,a);
 try{step(11,{kind:'idle',command:'summon',index:0});step(11,{kind:'place',zones:[{controller:0,location:4,sequence:0}]});step(11,{kind:'idle',command:'activate',index:0});
 assert.equal(frames.length,1);assert.equal(frames[0].payload[2],1);assert.equal(s.view(11).status,'waiting');assert.equal(s.view(22).field.players[0].zones.monsters[0].code,0);assert.equal(s.view(11).field.players[0].zones.monsters[0].code,42994702);assert.deepEqual(diagnostics,[]);step(11,{kind:'idle',command:'end'});assert.equal(s.view(22).turn,2);
 }finally{s.close();}
});
test('Falhas de criação nativas recebem categoria segura sem passcode, caminhos ou detalhes de Lua',()=>{
 const a={userId:11,main:[42994702],extra:[]},b={userId:22,main:[46986414],extra:[]};
 for(const [message,code] of [['Script obrigatório ausente: c42994702.lua','OCGCORE_NATIVE_SCRIPT_MISSING'],['Erro OCGCore/Lua: /private/c42994702.lua','OCGCORE_NATIVE_LUA_ERROR'],['Erro Lua ao carregar: /private/c42994702.lua','OCGCORE_NATIVE_SCRIPT_LOAD_FAILED'],['Uma carta do deck não existe na tabela datas da base .cdb configurada.','OCGCORE_NATIVE_CARD_MISSING'],['OCG_CreateDuel falhou; confira a versão do core, Lua e callbacks.','OCGCORE_NATIVE_CREATE_FAILED'],['PRIVATE_CARD_42994702','NATIVE_OR_INTERNAL_FAILURE']]){
 const seen=[];assert.throws(()=>new DuelSession({...driver,createDuel(){throw Error(message)},onFailure:x=>seen.push(x)},a,b),/DUEL_ENGINE_FAILURE/);assert.equal(seen.length,1);assert.equal(seen[0].stage,'create');assert.equal(seen[0].code,code);assert.doesNotMatch(JSON.stringify(seen),/42994702|private|\.lua/i);
 }
});
test('Falha real da ponte ao criar com carta inexistente é categorizada sem revelar a carta',()=>{
 const seen=[];assert.throws(()=>new DuelSession({...driver,onFailure:x=>seen.push(x)},{userId:11,main:[2147483647],extra:[]},{userId:22,main:[46986414],extra:[]}),/DUEL_ENGINE_FAILURE/);assert.equal(seen[0].stage,'create');assert.equal(seen[0].code,'OCGCORE_NATIVE_CARD_MISSING');assert.doesNotMatch(JSON.stringify(seen),/2147483647/);
});
test('HTTP: callback sendFile reconhece cancelamento explícito, sem ocultar falhas de arquivo ou erros gerais',()=>{
 const canceled=Object.assign(Error('Request aborted'),{code:'ECONNABORTED'});assert.equal(isCanceledFileTransfer(canceled),true);assert.equal(isCanceledHttpRequest(canceled,{},{}),false);
 for(const e of [{code:'ECONNABORTED',message:'database timeout'},{code:'EACCES',message:'Request aborted'},{code:'ENOENT'},null])assert.equal(isCanceledFileTransfer(e),false);
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');assert.equal((source.match(/isCanceledFileTransfer\(error\)/g)||[]).length,2);
});
test('OCGCore real: Morphing Jar #2 com um monstro reorganiza uma carta após invocação especial e mantém a partida',()=>{
 const seen=[],diagnostics=[];const d={...driver,onFailure:x=>diagnostics.push(x),respond(id,b){const r=driver.respond(id,b);const f=splitOcgFrames(r.message);if(f.some(x=>x.type===36))seen.push(f);return r;}};
 const s=new DuelSession(d,{userId:11,main:Array(40).fill(79106360),extra:[]},{userId:22,main:Array(40).fill(46986414),extra:[]});
 const step=(id,a)=>s.submit(id,s.view(id).revision,a);
 const place={kind:'place',zones:[{controller:0,location:4,sequence:0}]};
 try{step(11,{kind:'idle',command:'setMonster',index:0});step(11,place);step(11,{kind:'idle',command:'end'});step(22,{kind:'idle',command:'end'});step(11,{kind:'idle',command:'reposition',index:0});step(11,place);
 assert.equal(seen.length,1);const types=seen[0].map(f=>f.type);assert.ok(types.includes(62)&&types.includes(63));assert.equal(seen[0].find(f=>f.type===36).payload[2],1);assert.equal(s.view(11).status,'waiting');assert.equal(s.view(11).prompt.kind,'idle');assert.equal(s.view(22).field.players[0].zones.monsters[0].code,0);assert.deepEqual(diagnostics,[]);
 }finally{s.close();}
});
