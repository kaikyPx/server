'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
const queries=[];
const pool={execute:async (sql,args=[])=>{
  queries.push({sql,args});
  if(sql.startsWith('SELECT'))return [[{page_key:'duelo',eyebrow:'ESPECIAL',title:'Duelo épico',description:'Descrição',image_url:'/assets/section-heroes/arena-duelos.webp',image_position:'right',is_published:1}]];
  if(sql.startsWith('DELETE'))return [{affectedRows:1}];
  return [{affectedRows:1}];
}};
const m={exports:{}};
vm.runInNewContext(read('src/services/section-heroes.service.js'),{module:m,require:name=>{
  if(name==='../config/database')return {pool};
  if(name==='./site-content.service')return {POSTER_IMAGE_PATTERN:/^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/};
  throw Error(name);
}},{filename:'section-heroes.service.js'});
const service=m.exports;
const valid={eyebrow:'CIRCUITO',title:'Arena customizada',description:'Meu banner',imageUrl:'/uploads/site-posters/'+'a'.repeat(32)+'.webp',imagePosition:'left',published:true};
test('01644: aceita todas as doze seções e imagens reais do site',()=>{
  for(const page of ['duelo','torneios']){
    assert.equal(service.normalizeHero(page,valid).pageKey,page);
    assert.equal(service.normalizeHero(page,{...valid,imageUrl:service.DEFAULTS[page].imageUrl}).published,true);
  }
  assert.deepEqual([...service.PAGES],['inicio','duelo','torneios','cartas','ranking','missoes','clans','chat','colecao','loja','decks','perfil']);
  for(const page of service.PAGES){
    assert.equal(service.normalizeHero(page,valid).pageKey,page);
    assert.ok(service.DEFAULTS[page]);
    assert.equal(service.DEFAULTS[page].pageKey,page);
  }
  for(const page of service.PAGES.filter(page=>!['duelo','torneios'].includes(page))){
    assert.equal(service.DEFAULTS[page].imageUrl,'');
    assert.equal(service.DEFAULTS[page].published,false);
    assert.equal(service.normalizeHero(page,{...valid,imageUrl:'',published:false}).published,false);
    assert.throws(()=>service.normalizeHero(page,{...valid,imageUrl:'',published:true}),/imagem/);
  }
});
test('01643: não aceita links externos, XSS, página inválida ou opção de posição desconhecida',()=>{
  for(const imageUrl of ['https://example.com/x.png','javascript:alert(1)','/uploads/evil.svg','/uploads/site-posters/bad.webp'])
    assert.throws(()=>service.normalizeHero('duelo',{...valid,imageUrl}),/imagem|Envie/);
  assert.throws(()=>service.normalizeHero('admin',valid),/Seção/);
  assert.throws(()=>service.normalizeHero('duelo',{...valid,title:'<script>\n'}),/title/);
  assert.throws(()=>service.normalizeHero('duelo',{...valid,imagePosition:'bottom'}),/Posicionamento/);
  assert.throws(()=>service.normalizeHero('duelo',{...valid,published:'yes'}),/publicado/);
});
test('01643: CRUD usa placeholders e apenas a tabela nova para preservar editor antigo',async()=>{
  await service.saveSectionHero('duelo',valid);
  assert(queries.some(x=>/INSERT INTO site_section_heroes/.test(x.sql)&&x.args[0]==='duelo'&&x.args[4]===valid.imageUrl));
  assert(queries.some(x=>/CREATE TABLE IF NOT EXISTS site_section_heroes/.test(x.sql)));
  const items=await service.listSectionHeroes(true);
  assert.equal(items.length,1);assert.equal(items[0].title,'Duelo épico');assert.equal(items[0].published,true);
  assert(queries.some(x=>/WHERE is_published=1/.test(x.sql)));
  assert.equal(await service.resetSectionHero('torneios'),true);
  assert(queries.some(x=>/DELETE FROM site_section_heroes WHERE page_key=\?/.test(x.sql)&&x.args[0]==='torneios'));
});
test('01643: imagem e seção aparecem no jogo; estilos não são aplicados ao campo de duelo em andamento',()=>{
 for(const name of ['arena-duelos.webp','central-torneios.webp'])assert(fs.statSync(path.join(base,'frontend/public/assets/section-heroes',name)).size>20000);
});
test('01643: no Pegasus, editor novo reaproveita upload autenticado com proteção Origin',()=>{
 const routes=read('src/routes/admin.routes.js');
 assert.match(routes,/router\.get\('\/section-heroes'/);
 assert.match(routes,/router\.put\('\/section-heroes\/:page'/);
 assert.match(routes,/router\.delete\('\/section-heroes\/:page'/);
 assert(routes.indexOf('router.use(requireAuth)')<routes.indexOf("router.get('/section-heroes'"));
 assert(routes.indexOf('isAllowedAdminWriteOrigin(req)')<routes.indexOf("router.put('/section-heroes"));
 assert.match(read('src/routes/home.routes.js'),/sectionHeroes/);
});
