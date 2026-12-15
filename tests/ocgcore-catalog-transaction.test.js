'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {createRequire}=require('node:module');
const script=path.resolve(__dirname,'../scripts/ocg-catalog-release.js');
const realRequire=createRequire(script);
const {readIndex}=require('../engine/ocgcore/catalog');
const index=readIndex();
const control=[46986414,89631139,55144522];
const ids=[...control,...[...index.values()].filter(c=>c.type===17&&c.alias===0&&!control.includes(c.id)).slice(0,103).map(c=>c.id)];
// Synthetic date feed; exercises the actual importer without external API or production MySQL.
const candidate=id=>({id,name:index.get(id).name,type:id===55144522?'Spell Card':'Normal Monster',desc:'Test fixture',misc_info:[{tcg_date:'2002-03-08'}],...(id===46986414?{card_images:[{id:46986414},{id:36996508}]}:{})});
const complete=ids.map(candidate);
const {dates}=require('../engine/ocgcore/catalog-reconcile');
const expectedCount=new Set([...ids,...dates.map(x=>x[0])]).size;
async function run({apply=false,fail=false,data=complete,variant=false,legends=false,expectedSha}={}){
 const original={cards:{[ids[0]]:{id:ids[0],name:'Nome preservado',is_in_game:1},10000020:{id:10000020,name:'Slifer',is_in_game:1},10000010:{id:10000010,name:'Ra',is_in_game:0}},inventory:[{user_id:1,card_id:10000020,quantity:3}],decks:[{deck_id:1,card_id:10000020,quantity:1}],release:null};
 if(legends){original.cards[10000020].name=index.get(10000020).name;original.cards[10000010].name=index.get(10000010).name;}
 if(variant){original.cards[36996508]={id:36996508,name:'Dark Magician',is_in_game:1,image_url:'preserved.jpg'};original.inventory.push({user_id:1,card_id:36996508,quantity:2});original.decks.push({deck_id:1,card_id:36996508,quantity:1});}
 let state=structuredClone(original),working=null;const events=[],reports=[];let exitCode=0,errors=[];
 const cn={async beginTransaction(){events.push('begin');working=structuredClone(state);},async execute(sql,args=[]){assert.ok(working);events.push(sql);
   if(sql==='SELECT id,name,first_tcg_date,is_in_game FROM cards')return [Object.values(working.cards)];
   if(sql==='SELECT int_value FROM game_system_settings WHERE setting_key=?')return [legends?[{int_value:1}]:[]];
   if(sql.startsWith('INSERT INTO cards(')){if(fail&&args[0]===ids[5])throw Error('injected write failure');const c=working.cards[args[0]]||{id:args[0],name:args[1]};c.first_tcg_date=args[11];c.is_in_game=1;working.cards[args[0]]=c;return [[]];}
   if(sql.startsWith('UPDATE cards SET is_in_game=FALSE WHERE id IN')){for(const id of args)working.cards[id].is_in_game=0;return [[]];}
   if(sql.startsWith('INSERT INTO ocg_catalog_release')){working.release={year:args[0],count:args[1]};return [[]];}
   throw Error('unexpected SQL: '+sql);
 },async commit(){events.push('commit');state=working;working=null;},async rollback(){events.push('rollback');working=null;},release(){events.push('release');}};
 const pool={async execute(sql){events.push(sql);assert.match(sql,/CREATE TABLE IF NOT EXISTS ocg_catalog_release/);return [[]];},async getConnection(){events.push('connection');return cn;},async end(){events.push('end');}};
 const fakeProcess={argv:['node',script,'--year','2003','--from-file','fixture.json',...(apply?['--apply']:[]),...(expectedSha?['--expected-ids-sha',expectedSha]:[])],set exitCode(v){exitCode=v;}};
 const fakeRequire=id=>id==='dotenv'?{config(){}}:id==='node:fs'?{readFileSync:()=>JSON.stringify({data}),writeFileSync:(p,s)=>reports.push(JSON.parse(s))}:id==='../src/config/database'?{pool}:realRequire(id);
 await vm.runInNewContext(fs.readFileSync(script,'utf8'),{require:fakeRequire,process:fakeProcess,URL,console:{log(){},error(...a){errors.push(a.join(' '));}}},{filename:script});
 return {state,original,events,reports,exitCode,errors};
}
test('catálogo anual: auditoria não abre conexão nem altera dados; fonte incompleta falha antes de qualquer SQL',async()=>{const a=await run();assert.equal(a.exitCode,0);assert.deepEqual(a.events,[]);assert.deepEqual(a.state,a.original);assert.equal(a.reports[0].accepted,expectedCount);const b=await run({apply:true,data:complete.slice(0,2)});assert.equal(b.exitCode,1);assert.match(b.errors.join(' '),/Fonte de datas incompleta/);assert.deepEqual(b.events,[]);assert.deepEqual(b.state,b.original);});
test('catálogo anual: aplica exclusivamente IDs elegíveis, mantém registros, inventários, decks e nome existente',async()=>{const r=await run({apply:true});assert.equal(r.exitCode,0,r.errors.join(' '));assert.equal(r.state.cards[10000020].is_in_game,0);assert.equal(r.state.cards[10000010].is_in_game,0);assert.equal(r.state.cards[ids[0]].name,'Nome preservado');assert.equal(Object.values(r.state.cards).filter(c=>c.is_in_game).length,expectedCount);assert.deepEqual(r.state.inventory,r.original.inventory);assert.deepEqual(r.state.decks,r.original.decks);assert.deepEqual(r.state.release,{year:2003,count:expectedCount});assert.ok(r.events.includes('commit'));assert.ok(!r.events.includes('rollback'));assert.equal(r.events.filter(e=>/DELETE|TRUNCATE|DROP/.test(e)).length,0);});
test('catálogo anual: erro durante importação executa rollback e não muda elegibilidade nem progresso',async()=>{const r=await run({apply:true,fail:true});assert.equal(r.exitCode,1);assert.match(r.errors.join(' '),/injected write failure/);assert.ok(r.events.includes('rollback'));assert.ok(!r.events.includes('commit'));assert.deepEqual(r.state,r.original);assert.ok(r.events.includes('release'));assert.ok(r.events.includes('end'));});

test('catálogo anual: arte alternativa existente permanece habilitada, com inventário, deck e imagem preservados',async()=>{const r=await run({apply:true,variant:true});assert.equal(r.exitCode,0,r.errors.join(' '));assert.equal(r.state.cards[36996508].is_in_game,1);assert.equal(r.state.cards[36996508].image_url,'preserved.jpg');assert.deepEqual(r.state.inventory,r.original.inventory);assert.deepEqual(r.state.decks,r.original.decks);assert.equal(r.state.release.count,expectedCount+1);});
test('catálogo anual: divergência do hash aprovado bloqueia alterações e executa rollback',async()=>{const r=await run({apply:true,expectedSha:'0'.repeat(64)});assert.equal(r.exitCode,1);assert.match(r.errors.join(' '),/IDs elegíveis mudaram/);assert.ok(r.events.includes('rollback'));assert.deepEqual(r.state,r.original);});

test('catálogo anual preserva exatamente as quatro exceções ativadas sem expandir o ano',async()=>{const r=await run({apply:true,legends:true});assert.equal(r.exitCode,0,r.errors.join(' '));for(const id of [10000000,10000010,10000020,23995346])assert.equal(r.state.cards[id].is_in_game,1);assert.equal(r.state.release.year,2003);assert.equal(r.state.release.count,expectedCount+4);assert.equal(r.reports.at(-1).legendaryExceptions,true);assert.deepEqual(r.state.inventory,r.original.inventory);});
