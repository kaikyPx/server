'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {legendaryEntries,withLegends,MARKER}=require('../engine/ocgcore/legendary-cards');
const {releaseLegends}=require('../scripts/release-legendary-cards');
const {readIndex,playable}=require('../engine/ocgcore/catalog');
const {validateLoadedDeck}=require('../src/game/ocgcore.engine');
const {DuelSession}=require('../engine/ocgcore/dist/session');const {driver,health}=require('../engine/ocgcore/driver');
const ids=[10000000,10000010,10000020,23995346], NORMAL=91152256, DRAGON=89631139, POLY=24094653;
const quiet={table(){},log(){}};
test('quatro IDs canônicos, scripts, metadados e seção do deck corretos',()=>{
 const entries=legendaryEntries();assert.deepEqual(entries.map(x=>x.card.id),ids);assert.equal(entries[3].card.type,'Fusion Monster');assert.equal(entries[3].card.atk,4500);
 const raw=readIndex(),fill=[...raw.values()].filter(c=>c.type===17&&c.alias===0).slice(0,39);
 for(const id of ids.slice(0,3)){assert.equal(validateLoadedDeck(1,[raw.get(id),...fill],[]).main[0],id);assert.throws(()=>validateLoadedDeck(1,[raw.get(id),...fill],[raw.get(id)]));}
 assert.equal(validateLoadedDeck(1,[...fill,raw.get(NORMAL)],[raw.get(ids[3])]).extra[0],ids[3]);assert.throws(()=>validateLoadedDeck(1,[raw.get(ids[3]),...fill],[]));
 assert.throws(()=>legendaryEntries(id=>id===ids[3]?{...raw.get(id),name:'Blue-Eyes Toon Dragon'}:raw.get(id),playable));
});
test('exceções explícitas não abrem outros anos nem aceitam ID legado errado',()=>{
 const plan={year:2003,accepted:[{card:{id:NORMAL}}],excluded:[{id:ids[0]},{id:123}]};const r=withLegends(plan,[]);assert.deepEqual(r.accepted.map(x=>x.card.id),[NORMAL,...ids]);assert.deepEqual(r.excluded,[{id:123}]);assert.equal(plan.accepted.length,1);assert.throws(()=>withLegends(plan,[{id:ids[3],name:'Blue-Eyes Toon Dragon'}]),/Conflito/);
});
function fake({fail=false,conflict=false,marker=false}={}){
 let state={cards:conflict?{[ids[3]]:{id:ids[3],name:'Blue-Eyes Toon Dragon'}}:{[NORMAL]:{id:NORMAL,name:'Celtic Guardian',enabled:true}},sale:{[ids[0]]:false},marker:marker?1:0,count:1,inventory:[{id:NORMAL,quantity:3}],year:2003};let working,events=[];
 const cn={async beginTransaction(){working=structuredClone(state);},async execute(sql,args){events.push(sql);
 if(sql.startsWith('SELECT max_year'))return [[{max_year:working.year}]];
 if(sql.startsWith('SELECT int_value'))return [working.marker?[{int_value:working.marker}]:[]];
 if(sql.startsWith('SELECT id,name'))return [Object.values(working.cards).filter(c=>args.includes(c.id))];
 if(sql.startsWith('INSERT INTO cards')){if(fail&&args[0]===ids[2])throw Error('injected');working.cards[args[0]]={id:args[0],name:args[1],enabled:true,type:args[2]};return [[]];}
 if(sql.startsWith('INSERT INTO shop_single')){if(!Object.hasOwn(working.sale,args[0])||sql.endsWith('=TRUE'))working.sale[args[0]]=true;return [[]];}
 if(sql.startsWith('INSERT INTO game_system')){assert.equal(args[0],MARKER);working.marker=1;return [[]];}
 if(sql.startsWith('UPDATE ocg_catalog_release')){working.count=Object.values(working.cards).filter(c=>c.enabled).length;return [[]];}throw Error(sql);
 },async commit(){state=working;},async rollback(){working=null;},release(){}};
 return {pool:{async getConnection(){return cn;}},state:()=>structuredClone(state),events};
}
test('liberação é transacional, aditiva, não muda ano, inventário ou outras cartas',async()=>{
 const f=fake();await releaseLegends(f.pool,{apply:true,logger:quiet});const s=f.state();assert.equal(s.year,2003);assert.equal(s.count,5);assert.equal(s.marker,1);assert.deepEqual(s.inventory,[{id:NORMAL,quantity:3}]);assert.ok(ids.every(id=>s.cards[id].enabled&&s.sale[id]));assert.ok(!f.events.some(x=>/DELETE|TRUNCATE|DROP/.test(x)));
});
test('auditoria não abre banco; reaplicação respeita venda desativada pelo Pegasus',async()=>{
 await releaseLegends(null,{logger:quiet});const f=fake({marker:true});await releaseLegends(f.pool,{apply:true,logger:quiet});assert.equal(f.state().sale[ids[0]],false);
});
test('erro intermediário e conflito de identidade fazem rollback integral',async()=>{
 for(const opts of [{fail:true},{conflict:true}]){const f=fake(opts),before=f.state();await assert.rejects(releaseLegends(f.pool,{apply:true,logger:quiet}));assert.deepEqual(f.state(),before);}
});
// Ordered native fixtures intentionally use repeated fillers to exercise effects deterministically.
// Production deck-size/copy validation is separately exercised above.
function session(hand,extra=[]){return new DuelSession(driver,{userId:1,main:[...hand,...Array(40-hand.length).fill(NORMAL)].reverse(),extra},{userId:2,main:Array(40).fill(NORMAL),extra:[]});}
function send(s,uid,r){s.submit(uid,s.view(uid).revision,r);assert.equal(s.view(1).status,'waiting');}
function settle(s,{yes=true,prefer}={}){for(let i=0;i<50;i++){
 const uid=s.view(1).prompt?1:2,p=s.view(uid).prompt;assert.ok(p,'native prompt missing');if(p.kind==='idle'||p.kind==='battlePrompt')return {uid,p};
 let r;switch(p.kind){
 case 'place':{let zone;for(const location of [4,8])for(let sequence=0;sequence<5;sequence++)if(!(p.mask&(1<<(location===4?sequence:sequence+8)))&&!zone)zone={controller:p.player,location,sequence};assert.ok(zone);r={kind:p.kind,zones:[zone]};break;}
 case 'selectPosition':r={kind:p.kind,position:[1,4,8,2].find(x=>p.positions&x)};break;
 case 'selectCard':case 'selectTribute':r={kind:p.kind,indices:prefer?p.cards.map((c,j)=>({c,j})).filter(x=>x.c.code===prefer).slice(0,p.min).map(x=>x.j):Array.from({length:p.min},(_,j)=>j)};break;
 case 'selectUnselect':r={kind:p.kind,index:p.finishable?null:prefer?p.selectable.findIndex(c=>c.code===prefer):0};break;
 case 'effectYesNo':case 'yesNo':r={kind:p.kind,yes};break;
 case 'chainPrompt':r={kind:p.kind,index:p.forced?0:null};break;
 default:throw Error(JSON.stringify(p));}
 send(s,uid,r);
 }throw Error('limite de prompts');}
function idle(s,uid,command,code){const current=settle(s);assert.equal(current.uid,uid);assert.equal(current.p.kind,'idle');const index=code===undefined?undefined:current.p[command].findIndex(c=>c.code===code);if(index!==undefined)assert.ok(index>=0,`${code} não disponível em ${command}`);send(s,uid,{kind:'idle',command,...(index===undefined?{}:{index})});return settle(s);}
function field(s,seat=0){return s.view(1).field.players[seat];}
for(const god of ids.slice(0,3))test(`OCGCore: ${god} exige três tributos, não pode ser baixado e aplica ATK/DEF`,()=>{
 const s=session([god]);try{for(let i=0;i<3;i++){const {p}=settle(s);assert.ok(!p.summon.some(c=>c.code===god));assert.ok(!p.setMonster.some(c=>c.code===god));idle(s,1,'summon',NORMAL);idle(s,1,'end');idle(s,2,'end');}
 const {p}=settle(s);assert.ok(p.summon.some(c=>c.code===god));assert.ok(!p.setMonster.some(c=>c.code===god));idle(s,1,'summon',god);
 const f=field(s),m=f.zones.monsters.find(c=>c?.code===god);assert.ok(m);assert.equal(f.zones.grave.filter(c=>c.code===NORMAL).length,3);const atk=god===ids[0]?4000:god===ids[1]?7900:f.counts.hand*1000;assert.equal(m.attack,atk);assert.equal(m.defense,atk);assert.equal(f.lp,god===ids[1]?100:8000);
 if(god===ids[2]){idle(s,1,'end');idle(s,2,'summon',NORMAL);assert.ok(!field(s,1).zones.monsters.some(c=>c?.code===NORMAL));assert.ok(field(s,1).zones.grave.some(c=>c.code===NORMAL));}
 assert.equal(health().lastScriptError,null);
 }finally{s.close();}
});
test('OCGCore: fusão real por Polimerização com três Dragões Brancos, 4500/3800',()=>{
 const s=session([POLY,DRAGON,DRAGON,DRAGON],[ids[3]]);try{idle(s,1,'activate',POLY);const f=field(s),m=f.zones.monsters.find(c=>c?.code===ids[3]);assert.ok(m);assert.equal(m.attack,4500);assert.equal(m.defense,3800);assert.equal(f.zones.grave.filter(c=>c.code===DRAGON).length,3);assert.ok(f.zones.grave.some(c=>c.code===POLY));assert.equal(f.counts.extra,0);assert.equal(health().lastScriptError,null);}finally{s.close();}
});
test('OCGCore: Polimerização não oferece a fusão com apenas dois materiais',()=>{const s=session([POLY,DRAGON,DRAGON],[ids[3]]);try{assert.ok(!s.view(1).prompt.activate.some(c=>c.code===POLY));}finally{s.close();}});
// Keep the opening tribute path identical but choose whether Ra pays down to 100.
function bringGod(s,god,yes){for(let i=0;i<3;i++){idle(s,1,'summon',NORMAL);idle(s,1,'end');idle(s,2,'end');}const {p}=settle(s);send(s,1,{kind:'idle',command:'summon',index:p.summon.findIndex(c=>c.code===god)});settle(s,{yes});}
test('OCGCore: Obelisco paga dois tributos, limpa monstros rivais e não pode atacar nesse turno',()=>{
 const s=session([ids[0]]);try{bringGod(s,ids[0],true);idle(s,1,'end');idle(s,2,'summon',NORMAL);idle(s,2,'end');idle(s,1,'summon',NORMAL);idle(s,1,'end');idle(s,2,'summon',NORMAL);idle(s,2,'end');idle(s,1,'summon',NORMAL);
 const before=field(s);assert.equal(before.zones.monsters.filter(Boolean).length,3);assert.equal(field(s,1).zones.monsters.filter(Boolean).length,2);const a=s.view(1).prompt;send(s,1,{kind:'idle',command:'activate',index:a.activate.findIndex(c=>c.code===ids[0])});settle(s,{prefer:NORMAL});assert.deepEqual(field(s).zones.monsters.filter(Boolean).map(c=>c.code),[ids[0]]);assert.equal(field(s,1).zones.monsters.filter(Boolean).length,0);assert.equal(field(s).zones.grave.filter(c=>c.code===NORMAL).length,5);
 const {p}=settle(s);if(p.battle){const {p:b}=idle(s,1,'battle');assert.ok(!b.attack.some(c=>c.code===ids[0]));}assert.equal(health().lastScriptError,null);
 }finally{s.close();}
});
test('OCGCore: Rá pode recusar conversão de PV e pagar 1000 para destruir monstro',()=>{
 const s=session([ids[1]]);try{bringGod(s,ids[1],false);assert.equal(field(s).lp,8000);idle(s,1,'end');idle(s,2,'summon',NORMAL);idle(s,2,'end');const p=s.view(1).prompt;assert.ok(p.activate.some(c=>c.code===ids[1]));send(s,1,{kind:'idle',command:'activate',index:p.activate.findIndex(c=>c.code===ids[1])});const sel=s.view(1).prompt;assert.equal(sel.kind,'selectCard');const ix=sel.cards.findIndex(c=>c.card.controller===1);assert.ok(ix>=0);send(s,1,{kind:sel.kind,indices:[ix]});settle(s);assert.equal(field(s).lp,7000);assert.ok(field(s,1).zones.grave.some(c=>c.code===NORMAL));assert.equal(health().lastScriptError,null);
 }finally{s.close();}
});
