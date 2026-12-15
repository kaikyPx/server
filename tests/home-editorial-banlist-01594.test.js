'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const route = read('src/routes/home.routes.js');
const exported = {exports:{}};
vm.runInNewContext(read('src/services/site-content.service.js'), {module:exported,require:name=> {
  if(name === '../config/database') return {pool:{}};
  throw Error(name);
}});
const {normalizeSiteContent,SITE_KINDS} = exported.exports;
const publication = {pageKey:'inicio',type:'home-news',title:'Nova temporada',body:'Atualização oficial!',label:'LANÇAMENTO',imageUrl:'',actionLabel:'Ver torneios',actionView:'torneios',sortOrder:3,published:true};
test('rascunho, caracteres indevidos e destinos externos continuam bloqueados no editor',()=>{
  assert.equal(normalizeSiteContent({...publication,published:false}).published,false);
  assert.throws(()=>normalizeSiteContent({...publication,title:'<script>\n'}),/title/);
  assert.throws(()=>normalizeSiteContent({...publication,actionView:'https://example.com'}),/Destino/);
  assert.throws(()=>normalizeSiteContent({...publication,published:'true'}),/rascunho/);
});
test('endpoint filtra publicações para notícias e roadmap no servidor, sem textos fixos obsoletos',()=>{
  assert.match(route,/listSiteContent\(true\)/);
  assert.match(route,/item\.pageKey === 'inicio' && item\.type === 'home-news'/);
  assert.match(route,/item\.pageKey === 'inicio' && item\.type === 'home-roadmap'/);
  assert.match(route,/publishedAt: item\.updatedAt/);
  assert.doesNotMatch(route,/news: HOME_NEWS|roadmap: HOME_ROADMAP/);
  assert.match(read('src/services/site-content.service.js'),/WHERE is_published=1/);
});
