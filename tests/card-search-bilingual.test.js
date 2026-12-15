'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { findLocalizedCardIds, normalizeSearchName } = require('../src/services/card-name-localization.service');
const fixture={names:{46986414:'Mago Negro',89631139:'Dragão Branco de Olhos Azuis',123:'Dragão de Teste',456:'Dragão de Teste',789:'<script>'},autoNames:{83764718:'Monstro Renascido',89631139:'Dragão Branco de Olhos Azuis'}};
function predicateWithFixture(){
 const mod={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/services/card-search.service.js'),'utf8'),{module:mod,require(name){assert.equal(name,'./card-name-localization.service');return {searchLocalizedCardIds:async(q,exact)=>findLocalizedCardIds(q,fixture,exact)};}});
 return mod.exports.cardSearchPredicate;
}
const makeDb=()=>{const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE cards(id INTEGER PRIMARY KEY, name TEXT COLLATE NOCASE, archetype TEXT, is_in_game INTEGER, sale_enabled INTEGER, card_type TEXT); INSERT INTO cards VALUES(46986414,'Dark Magician','Dark Magician',1,1,'monster'),(89631139,'Blue-Eyes White Dragon','Blue-Eyes',1,1,'monster'),(83764718,'Monster Reborn','',1,0,'spell'),(123,'Test Dragon A','',1,1,'monster'),(456,'Test Dragon B','',0,1,'monster'),(18144506,'Harpie''s Feather Duster','Harpie',1,1,'spell');`);return db;};
test('nomes PT parciais, acentos, maiúsculas, espaços e deduplicação',()=>{
 assert.deepEqual(findLocalizedCardIds(' DRAGAO   BRANCO ',fixture),[89631139]);
 assert.deepEqual(findLocalizedCardIds('mago negro',fixture,true),[46986414]);
 assert.deepEqual(findLocalizedCardIds('mago',fixture,true),[]);
 assert.deepEqual(findLocalizedCardIds('monstro renascido',fixture),[83764718]);
 assert.deepEqual(findLocalizedCardIds('espanador de penas',{}),[18144506]);
 assert.deepEqual(findLocalizedCardIds('script',fixture),[]);
 assert.deepEqual(findLocalizedCardIds('',fixture),[]);
 assert.equal(normalizeSearchName('  DRAGÃO '),'dragao');
});
test('consulta SQL real em SQLite isolado: português, inglês, ID, arquétipo e catálogo ativo',async()=>{
 const db=makeDb(), pred=predicateWithFixture();
 try {for (const [query,id] of [['mago negro',46986414],['Dark Magician',46986414],['dragao branco',89631139],['Blue-Eyes White Dragon',89631139],['89631139',89631139],['monstro renascido',83764718],['Harpie',18144506],['Dragão de Teste',123]]){
   const m=await pred(query,{archetype:true}); const rows=db.prepare(`SELECT c.id FROM cards c WHERE c.is_in_game=1 AND ${m.sql} ORDER BY c.id`).all(...m.params); assert.ok(rows.some(r=>r.id===id),query); assert.ok(!rows.some(r=>r.id===456));
 }}finally{db.close();}
});
test('filtro comercial, tipo, paginação e contagem permanecem independentes do idioma',async()=>{
 const db=makeDb(),pred=predicateWithFixture();try{
 const m=await pred('dragao',{archetype:true});const where=`c.is_in_game=1 AND c.sale_enabled=1 AND c.card_type='monster' AND ${m.sql}`;
 const total=db.prepare(`SELECT COUNT(*) AS n FROM cards c WHERE ${where}`).get(...m.params).n; assert.equal(total,2);
 const p1=db.prepare(`SELECT c.id FROM cards c WHERE ${where} ORDER BY c.id LIMIT ? OFFSET ?`).all(...m.params,1,0); const p2=db.prepare(`SELECT c.id FROM cards c WHERE ${where} ORDER BY c.id LIMIT ? OFFSET ?`).all(...m.params,1,1); assert.deepEqual([...p1,...p2].map(r=>r.id),[123,89631139]);
 const blocked=await pred('monstro renascido');assert.equal(db.prepare(`SELECT count(*) n FROM cards c WHERE c.is_in_game=1 AND c.sale_enabled=1 AND ${blocked.sql}`).get(...blocked.params).n,0);
 }finally{db.close();}
});
test('consulta exata aceita ambos os idiomas, sem interpolar entradas do jogador',async()=>{
 const pred=predicateWithFixture(), db=makeDb();try{for(const name of ['Dark Magician','Mago Negro']){const m=await pred(name,{alias:'',exact:true});assert.equal(db.prepare(`SELECT id FROM cards WHERE is_in_game=1 AND ${m.sql}`).get(...m.params).id,46986414);}
 const hostile="' OR 1=1 --";const m=await pred(hostile);assert.ok(!m.sql.includes(hostile));assert.equal(db.prepare(`SELECT count(*) n FROM cards c WHERE c.is_in_game=1 AND ${m.sql}`).get(...m.params).n,0);
 assert.deepEqual(JSON.parse(JSON.stringify(await pred(''))),{sql:'1=1',params:[]});await assert.rejects(pred('test',{alias:'bad; DROP'}));}finally{db.close();}
});
test('React usa o mesmo catálogo para localizar nome canônico e português, sem revelar carta oculta',()=>{
 const ts=require('../frontend/node_modules/typescript');const mod={exports:{}};
 const data={byId:{46986414:'Mago Negro',89631139:'Dragão Branco de Olhos Azuis'},byCanonicalName:{'Dark Magician':'Mago Negro'}};
 const source=fs.readFileSync(path.join(__dirname,'../frontend/src/components/shared/card-names/useCardNames.ts'),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(js,{module:mod,exports:mod.exports,require(name){if(name==='@tanstack/react-query')return {useQuery:o=>({data:o.select(data)})};if(name==='@/lib/queryClient')return {queryKeys:{cards:{localizedNames:['test']}}};return {fetchLocalizedCardNames:()=>{throw Error('network not expected');}};}});
 const lookup=mod.exports.useCardNames(), c={id:46986414,name:'Dark Magician'};
 for(const q of ['dark magician','mago negro','MAGO  NEGRO'])assert.equal(lookup.matches(c,q),true);
 assert.equal(lookup.matches({id:89631139,name:'Blue-Eyes White Dragon'},'dragao branco'),true);
 assert.equal(lookup.matches({id:46986414,name:''},'mago negro'),false);
 assert.equal(lookup.name(c),'Mago Negro');assert.equal(c.name,'Dark Magician');
});
test('buscas de servidor mantêm filtros e usam o predicado compartilhado',()=>{
 for(const name of ['src/services/game-catalog.service.js','src/routes/shop.routes.js','src/routes/admin.routes.js','src/routes/rarities.routes.js','src/services/shop-single-sale.service.js','src/services/shop-pack-editor.service.js']){
 const s=fs.readFileSync(path.join(__dirname,'..',name),'utf8');assert.match(s,/cardSearchPredicate/);assert.match(s,/is_in_game=TRUE/);}
});
test('buscas locais conectadas ao índice de traduções, inclusive declaração de carta',()=>{
 for(const [p,pattern] of [['decks/pages/DecksPage.tsx',/cardNames\.matches/],['collection/pages/CollectionPage.tsx',/cardNames\.matches/],['shop/hooks/useSellableCards.ts',/cardNames\.matches/],['duel/ocgcore/PromptPanel.tsx',/cardNames\.matches\(\{id:c.code,name:c.name\}/],['profile/pages/ProfilePage.tsx',/searchCardNames\.matches/],['admin/tabs/BotsTab.tsx',/cardNames\.matches/],['admin/tabs/RewardMailTab.tsx',/cardNames\.matches/],['admin/tabs/MissionsTab.tsx',/normalizeCardSearch\(cardNames\.name\(o\)\)/],['tournaments/components/TournamentDetailPanel.tsx',/cardNames\.matches/]])assert.match(fs.readFileSync(path.join(__dirname,'../frontend/src/features',p),'utf8'),pattern,p);
});
