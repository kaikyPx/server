'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { transformSync } = require('../frontend/node_modules/esbuild');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const dir = 'frontend/src/features/decks/';
const compiled = transformSync(read(dir+'utils/libraryFilters.ts'), { loader:'ts', format:'cjs', target:'node22' }).code;
const moduleOut = { exports:{} }; new Function('module','exports',compiled)(moduleOut,moduleOut.exports);
const { matchesDeckLibraryFilters: match, compareDeckLibraryStats: compare } = moduleOut.exports;
const defaults = { type:'all', attribute:'all', race:'all', level:'all', atk:'all', def:'all' };
const normal = {id:1,name:'Normal',type:'Normal Monster',frameType:'normal',attribute:'WATER',race:'Aqua',level:4,atk:1200,def:2000};
const effect = {id:2,name:'Toon',type:'Toon Monster',frameType:'effect',attribute:'DARK',race:'Beast-Warrior',level:4,atk:1900,def:900};
const spell = {id:3,name:'Spell',type:'Spell Card',frameType:'spell',atk:null,def:null,level:null};
const trap = {id:4,name:'Trap',type:'Trap Card',frameType:'trap'};
const fusion = {id:5,name:'Fusion',type:'Fusion Monster',frameType:'fusion',atk:2000,def:1800,level:6};
const all = [normal,effect,spell,trap,fusion];
const filtered = f => all.filter(c=>match(c,{...defaults,...f})).map(c=>c.id);
const page=read(dir+'pages/DecksPage.tsx'), css=read(dir+'styles/deckbuilder.css');
test('tipos da loja: normal, efeito, monstro, magia, armadilha e extra',()=>{
 assert.deepEqual(filtered({type:'normal_monster'}),[1]); assert.deepEqual(filtered({type:'effect_monster'}),[2]); assert.deepEqual(filtered({type:'monster'}),[1,2,5]); assert.deepEqual(filtered({type:'spell'}),[3]); assert.deepEqual(filtered({type:'trap'}),[4]); assert.deepEqual(filtered({type:'extra'}),[5]);
});
test('filtros combinados de atributo, raça, nível e estatísticas',()=>{
 assert.deepEqual(filtered({attribute:'water',race:'aqua',level:'4',def:'1500'}),[1]);
 assert.deepEqual(filtered({type:'monster',level:'4',atk:'1500'}),[2]);
 assert.deepEqual(filtered({race:'Beast'}),[]); assert.deepEqual(filtered({race:'beast-warrior'}),[2]);
 assert.deepEqual(filtered({level:'6'}),[5]); assert.deepEqual(filtered({level:'4',def:'2000'}),[1]);
});
test('cartas sem estatística não passam por filtros numéricos',()=>{
 assert.equal(match(spell,{...defaults,atk:'0'}),false); assert.equal(match(spell,{...defaults,level:'0'}),false);
 assert.equal(match(spell,defaults),true);
});
test('ordenação crescente e decrescente de ATK, DEF e nível mantém desconhecidos no fim',()=>{
 const a=[normal,effect,spell,fusion,{id:6,name:'?',atk:-1}];
 for (const [key,asc,desc] of [['attack',[1,2,5],[5,2,1]],['defense',[2,5,1],[1,5,2]],['level',[1,2,5],[5,1,2]]]) {
  assert.deepEqual([...a].sort((x,y)=>compare(x,y,key+'_asc')).map(x=>x.id),[...asc,3,6]);
  assert.deepEqual([...a].sort((x,y)=>compare(x,y,key)).map(x=>x.id),[...desc,3,6]);
 }
});
test('usa opções compartilhadas da loja, conserva filtros locais e reinicia paginação',()=>{
 for(const name of ['TYPE','ATTRIBUTE','RACE','LEVEL']) assert.match(page,new RegExp('options=\\{'+name+'_FILTER_OPTIONS\\}'));
 assert.match(page,/options=\{DECK_LIBRARY_SORT_OPTIONS\}/); assert.match(page,/value !== 'price_asc' && value !== 'price_desc'/);
 for(const key of ['atk','def','banlist']) assert.match(page,new RegExp('deck-collection-'+key+'-filter'));
 const reset=page.match(/function resetLibraryFilters\(\) \{([\s\S]*?)\n  \}/)[1];
 for(const setter of ['setCardSearch','setTypeFilter','setAttributeFilter','setRaceFilter','setLevelFilter','setAtkFilter','setDefFilter','setBanlistFilter','setLibrarySort','setLibraryPage']) assert.ok(reset.includes(setter+'('));
 assert.match(page,/setter\(value\);\s*setLibraryPage\(1\)/);
});
test('remove cabeçalhos redundantes, conserva controles do deck e oito colunas desktop',()=>{
 assert.doesNotMatch(page,/<h2>(Cartas no deck|Biblioteca de cartas)<\/h2>/); assert.match(page,/aria-label="Cartas no deck"/);
 assert.match(page,/data-drop-zone="deck-panel"/); assert.match(page,/data-drop-zone="library-panel"/);
 assert.match(css,/\.md-db-deck-grid\s*\{[^}]*repeat\(8, minmax\(0, 1fr\)\)/);
 assert.match(css,/repeat\(8, minmax\(0, 1fr\)\)/); assert.match(css,/repeat\(5, minmax\(0, 1fr\)\)/);
 assert.match(page,/LIBRARY_PAGE_SIZE = 48/); assert.match(page,/loading="lazy"/);
});

test('restaura grade original sem limite de largura pela altura',()=>{
 assert.doesNotMatch(css,/--md-db-fit-rows|100cqh|repeat\(10,\s*minmax/);
 assert.match(css,/\.md-db-deck-grid\s*\{[^}]*repeat\(8, minmax\(0, 1fr\)\)/);
 assert.match(css,/\.md-db-deck-grid\s*\{[^}]*repeat\(5, minmax\(0, 1fr\)\)/);
});
test('Tipo sempre visível, Outros recolhido, filtros preservados no editor',()=>{
 const component=read(dir+'components/DeckLibraryFilterDisclosure.tsx');
 assert.match(component,/useState\(false\)/); assert.match(component,/aria-expanded=\{open\}/);
 assert.match(component,/aria-controls=\{panelId\}/); assert.match(component,/hidden=\{!open\}/);
 assert.match(component,/\{open && children\}/); assert.match(component,/\{typeFilter\}/);
 assert.match(page,/active=\{hasOtherFilters\}/); assert.match(page,/const hasOtherFilters = attributeFilter/);
 const panel=page.match(/<DeckLibraryFilterDisclosure([\s\S]*?)<\/DeckLibraryFilterDisclosure>/)[1];
 for(const key of ['type','attribute','race','level','atk','def','banlist']) assert.ok(panel.includes('deck-collection-'+key+'-filter'));
 assert.ok(panel.includes('deck-library-sort')); assert.ok(panel.includes('resetLibraryFilters'));
 assert.match(css,/\.md-db-other-filter-panel\[hidden\]\s*\{ display:none; \}/);
});
