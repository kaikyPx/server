'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const vm=require('node:vm');
const siteModule={exports:{}};
vm.runInNewContext(read('src/services/site-content.service.js'), {module:siteModule, require: (name)=>{if(name==='../config/database')return {pool:{}};throw Error('Dependência não permitida: '+name);}});
const {SITE_PAGES,normalizeSiteContent,POSTER_IMAGE_PATTERN}=siteModule.exports;
const {validatePoster,MAX_POSTER_BYTES}=require('../src/services/site-poster-upload.service');
const base={pageKey:'inicio',type:'noticia',title:'Campeonato do mês',body:'Inscrições abertas',label:'EVENTO',imageUrl:'',actionLabel:'',actionView:'',sortOrder:0,published:false};
test('não aceita HTML arbitrário em URL de imagem, protocolo externo ou caminhos de arquivo',()=>{
  for(const imageUrl of ['https://remote.example/poster.png','javascript:alert(1)','/uploads/../../.env','/assets/evil.svg'])
    assert.throws(()=>normalizeSiteContent({...base,type:'poster',imageUrl}),/imagem/);
  const imageUrl='/uploads/site-posters/'+'a'.repeat(32)+'.webp';
  assert.match(imageUrl,POSTER_IMAGE_PATTERN);
  assert.equal(normalizeSiteContent({...base,type:'poster',imageUrl}).imageUrl,imageUrl);
});
test('conteúdo só usa destinos internos e respeita tamanho, visibilidade e ordenação',()=>{
  assert.throws(()=>normalizeSiteContent({...base,actionLabel:'Comprar',actionView:'https://evil.example'}),/Destino/);
  assert.throws(()=>normalizeSiteContent({...base,title:'a'.repeat(121)}),/título|title/);
  assert.throws(()=>normalizeSiteContent({...base,published:'true'}),/rascunho/);
  assert.throws(()=>normalizeSiteContent({...base,sortOrder:99999}),/Ordem/);
  assert.equal(normalizeSiteContent({...base,actionLabel:'Visitar loja',actionView:'loja'}).actionView,'loja');
});
test('upload valida tipo, tamanho e assinatura antes de armazenar',()=>{
  assert.equal(MAX_POSTER_BYTES,5*1024*1024);
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(16)]);
  assert.equal(validatePoster(png,'image/png'),'png');
  assert.throws(()=>validatePoster(Buffer.from('<svg></svg>'),'image/svg+xml'),/PNG/);
  assert.throws(()=>validatePoster(Buffer.from('evil data'),'image/jpeg'),/assinatura/);
  assert.throws(()=>validatePoster(Buffer.alloc(MAX_POSTER_BYTES+1),'image/png'),/5 MB/);
});
test('rotas admin exigem autenticação, proteção contra outra origem e não expõem rascunhos no portal',()=>{
  const routes=read('src/routes/admin.routes.js'),home=read('src/routes/home.routes.js');
  assert.match(routes,/router\.use\(requireAuth\)/);
  assert.match(routes,/isRarityAdmin\(req\.user\.id\)/);
  assert.match(routes,/isAllowedAdminWriteOrigin\(req\)/);
  for(const method of ['get','post','put','delete'])assert.match(routes,new RegExp(`router\\.${method}\\('\\/site-content`));
  assert.match(routes,/storePoster\(req\.body/);
  assert.match(home,/listSiteContent\(true\)/);
  assert.match(read('src/services/site-content.service.js'),/WHERE is_published=1/);
});
