'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {driver}=require('../engine/ocgcore/driver');
const {DuelSession}=require('../engine/ocgcore/dist/session');
const {splitOcgFrames,decodeOcgFrame}=require('../engine/ocgcore/dist/protocol');
const WABOKU=12607053,SHADOW=58621589,MAGICIAN=97590747,SWORDS=72302403;
const repeat=ids=>Array.from({length:40},(_,i)=>ids[i%ids.length]);
const setup=(a,b)=>{
 const prompts=[];const passes=[];let last=null;
 const observe=r=>{last=null;for(const f of splitOcgFrames(r.message)){const e=decodeOcgFrame(f);if(e.kind==='chainPrompt'){last=e;prompts.push(e);}}return r;};
 const d={...driver,createDuel(...args){const r=driver.createDuel(...args);observe(r.initial);return r;},respond(id,buf){if(last&&buf.length===4&&buf.readInt32LE()===-1)passes.push(last);return observe(driver.respond(id,buf));}};
 const s=new DuelSession(d,{userId:11,main:repeat(a),extra:[]},{userId:22,main:repeat(b),extra:[]});
 return {s,prompts,passes};
};
function current(s){const a=s.view(11);return a.prompt?a:s.view(22);}
function send(s,response,seat){const v=current(s);if(seat!==undefined)assert.equal(v.seat,seat);assert.equal(v.prompt.kind,response.kind);s.submit(v.seat===0?11:22,v.revision,response);return current(s);}
function set(s,command,loc,code){const v=current(s),p=v.prompt;assert.equal(p.kind,'idle');const i=p[command].findIndex(c=>c.code===code);assert.ok(i>=0,`missing ${code}`);const z=send(s,{kind:'idle',command,index:i},v.seat);assert.equal(z.prompt.kind,'place');const seq=[0,1,2,3,4].find(i=>!(z.prompt.mask&(1<<((loc===8?8:0)+i))));assert.notEqual(seq,undefined);return send(s,{kind:'place',zones:[{controller:v.seat,location:loc,sequence:seq}]},v.seat);}
function advance(s,seat){for(let i=0;i<25;i++){const v=current(s),p=v.prompt;if(p.kind==='idle'&&v.seat===seat)return v;if(p.kind==='idle')send(s,{kind:'idle',command:'end'});else if(p.kind==='chainPrompt'&&!p.forced)send(s,{kind:'chainPrompt',index:null});else throw Error(p.kind);}throw Error('no idle');}
for(const [name,command,loc,code,timing] of [['magia/armadilha','setSpellTrap',8,SWORDS,0x400],['monstro','setMonster',4,MAGICIAN,0x200]]){
 test(`OCGCore real: baixar ${name} passa Waboku adversário sem exibir janela, mantém fim de fase e sigilo`,()=>{
  const {s,prompts,passes}=setup([WABOKU],[MAGICIAN,SWORDS]);try{
   set(s,'setSpellTrap',8,WABOKU);advance(s,1);const before=prompts.length,passed=passes.length;
   const v=set(s,command,loc,code);assert.equal(v.seat,1);assert.equal(v.prompt.kind,'idle');
   const p=prompts.slice(before).find(p=>p.player===0&&p.options.some(o=>o.code===WABOKU));assert.ok(p);assert.equal(p.specialCount,0);assert.ok(p.opponentTiming&timing);assert.ok(passes.slice(passed).includes(p));
   assert.equal(s.view(11).prompt,null);const card=s.view(11).field.players.find(p=>p.seat===1).zones[loc===4?'monsters':'spells'][0];assert.equal(card.code,0);
   const end=send(s,{kind:'idle',command:'end'},1);assert.equal(end.seat,0);assert.equal(end.prompt.kind,'chainPrompt');assert.ok(end.prompt.opponentTiming&4);assert.ok(end.prompt.options.some(o=>o.code===WABOKU));
  }finally{s.close();}
 });
}
test('OCGCore real: Shadow of Eyes continua disponível ao baixar monstro e resolve seu efeito',()=>{
 const {s}=setup([SHADOW],[MAGICIAN,SWORDS]);try{
  set(s,'setSpellTrap',8,SHADOW);advance(s,1);
  const v=set(s,'setMonster',4,MAGICIAN);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.specialCount>0);const i=v.prompt.options.findIndex(o=>o.code===SHADOW);assert.ok(i>=0);
  const n=send(s,{kind:'chainPrompt',index:i},0);assert.equal(n.prompt.kind,'idle');assert.equal(n.seat,1);const card=s.view(11).field.players.find(p=>p.seat===1).zones.monsters[0];assert.equal(card.code,MAGICIAN);assert.equal(card.position,1);
 }finally{s.close();}
});
test('OCGCore real: janela mista com Waboku e Shadow of Eyes conserva as opções do motor',()=>{
 const {s}=setup([WABOKU,SHADOW],[MAGICIAN,SWORDS]);try{
  set(s,'setSpellTrap',8,WABOKU);set(s,'setSpellTrap',8,SHADOW);advance(s,1);
  const v=set(s,'setMonster',4,MAGICIAN);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.specialCount>0);assert.ok(v.prompt.options.some(o=>o.code===WABOKU));assert.ok(v.prompt.options.some(o=>o.code===SHADOW));
  const n=send(s,{kind:'chainPrompt',index:null},0);assert.equal(n.prompt.kind,'idle');assert.equal(n.seat,1);
 }finally{s.close();}
});
test('OCGCore real: invocação normal e ativação de magia continuam pedindo respostas livres',()=>{
 const {s}=setup([WABOKU],[MAGICIAN,SWORDS]);try{
  set(s,'setSpellTrap',8,WABOKU);advance(s,1);
  send(s,{kind:'idle',command:'summon',index:0},1);let v=send(s,{kind:'place',zones:[{controller:1,location:4,sequence:0}]},1);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.opponentTiming&0x40);v=send(s,{kind:'chainPrompt',index:null},0);assert.equal(v.prompt.kind,'idle');
  v=send(s,{kind:'idle',command:'activate',index:v.prompt.activate.findIndex(c=>c.code===SWORDS)},1);assert.equal(v.prompt.kind,'place');v=send(s,{kind:'place',zones:[{controller:1,location:8,sequence:0}]},1);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.options.some(o=>o.code===WABOKU));assert.ok(v.visual.chains.length);
 }finally{s.close();}
});
test('OCGCore real: mantém resposta recomendada pelo timing de baixar magia/armadilha',()=>{
 const TWINS=35479109;const {s}=setup([TWINS,WABOKU],[MAGICIAN,SWORDS]);try{
  set(s,'setSpellTrap',8,TWINS);set(s,'setSpellTrap',8,WABOKU);advance(s,1);
  const v=set(s,'setSpellTrap',8,SWORDS);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.specialCount>0);assert.ok(v.prompt.options.some(o=>o.code===TWINS));
  const next=send(s,{kind:'chainPrompt',index:null},0);assert.equal(next.seat,1);assert.equal(next.prompt.kind,'idle');
 }finally{s.close();}
});
test('OCGCore real: preserva escolha do próprio jogador e passa a resposta livre do oponente após sua recusa',()=>{
 const {s}=setup([WABOKU],[WABOKU,MAGICIAN]);try{
  set(s,'setSpellTrap',8,WABOKU);advance(s,1);set(s,'setSpellTrap',8,WABOKU);advance(s,0);
  const v=set(s,'setSpellTrap',8,WABOKU);assert.equal(v.seat,0);assert.equal(v.prompt.kind,'chainPrompt');assert.ok(v.prompt.options.some(o=>o.code===WABOKU));
  const next=send(s,{kind:'chainPrompt',index:null},0);assert.equal(next.seat,0);assert.equal(next.prompt.kind,'idle');
 }finally{s.close();}
});
