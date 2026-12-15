'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=filename=>fs.readFileSync(path.join(__dirname,'..',filename),'utf8');
const sql=[];
const pool={execute:async (query,args)=>{sql.push({query,args}); if(/^SELECT/.test(query.trim()))return [[{id:9,title:'Torneio',subtitle:'Venha participar',label:'DESTAQUE',image_url:'/uploads/site-posters/'+'a'.repeat(32)+'.webp',primary_label:'Ver torneio',primary_target:'torneios',secondary_label:'Regras',secondary_target:'https://example.com/',sort_order:0,is_published:1}]];if(/^INSERT/.test(query.trim()))return [{insertId:12}];return [{affectedRows:1}];}};
const source=read('src/services/home-banners.service.js');
const moduleMock={exports:{}};
vm.runInNewContext(source,{module:moduleMock,require(name){if(name==='../config/database')return {pool};if(name==='./site-content.service')return {POSTER_IMAGE_PATTERN:/^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/};throw Error(name);},URL}, {filename:'home-banners.service.js'});
const svc=moduleMock.exports;
const valid=()=>({title:'Nova temporada',subtitle:'Participe!',label:'AO VIVO',imageUrl:'/uploads/site-posters/'+'b'.repeat(32)+'.webp',primaryLabel:'Ver torneio',primaryTarget:'torneios',secondaryLabel:'Conhecer',secondaryTarget:'https://example.com/info',sortOrder:5,published:true});

test('01591: valida imagem enviada, botões e destinos internos/HTTPS sem script injetado',()=>{
  const b=svc.normalizeHomeBanner(valid());assert.equal(b.primaryTarget,'torneios');assert.equal(b.secondaryTarget,'https://example.com/info');
  for(const link of ['javascript:alert(1)','data:text/html,x','http://example.com','//evil.com','file:///etc/passwd','https://user:pass@example.com/','https://example.com:8080/']){
    assert.throws(()=>svc.normalizeHomeBanner({...valid(),primaryTarget:link}),/link|botão|HTTPS/i);
  }
  for(const image of ['https://example.com/img.png','/admin','/uploads/site-posters/x.svg','/uploads/site-posters/../../a.png'])assert.throws(()=>svc.normalizeHomeBanner({...valid(),imageUrl:image}),/imagem/i);
  assert.throws(()=>svc.normalizeHomeBanner({...valid(),primaryLabel:''}),/botão/);
  assert.throws(()=>svc.normalizeHomeBanner({...valid(),published:'true'}),/publicado/);
  assert.throws(()=>svc.normalizeHomeBanner({...valid(),title:'<script>\n'}),/inválido/);
  const artOnly=svc.normalizeHomeBanner({...valid(),title:'',subtitle:'',primaryLabel:'',primaryTarget:'',secondaryLabel:'',secondaryTarget:''});
  assert.equal(artOnly.title,'');
});

test('01591: tabela, CRUD e leitura pública só de banners publicados',async()=>{
  sql.length=0;await svc.ensureHomeBanners();
  assert.match(sql[0].query,/CREATE TABLE IF NOT EXISTS site_home_banners/);
  assert.equal(await svc.createHomeBanner(valid(),12),12);
  assert.equal(await svc.updateHomeBanner(12,valid()),true);
  assert.equal(await svc.deleteHomeBanner(12),true);
  const result=await svc.listHomeBanners(true);
  assert.equal(result.length,1);assert.equal(result[0].primaryTarget,'torneios');
  assert(sql.some(x=>/WHERE is_published=1/.test(x.query)));
  assert(sql.some(x=>/INSERT INTO site_home_banners/.test(x.query)));
  assert(sql.some(x=>/UPDATE site_home_banners/.test(x.query)));
});

test('01591: endpoints, interface e fallback do banner original integrados',()=>{
  const adminRoutes=read('src/routes/admin.routes.js'), homeRoutes=read('src/routes/home.routes.js');
  for(const verb of ['get','post','put','delete'])assert.match(adminRoutes,new RegExp(`router\\.${verb}\\('/home-banners`));
  assert(adminRoutes.indexOf("router.use(requireAuth)")<adminRoutes.indexOf("router.get('/home-banners'"));
  assert(adminRoutes.indexOf('isRarityAdmin(req.user.id) ? next()')<adminRoutes.indexOf("router.get('/home-banners'"));
  assert.match(homeRoutes,/listHomeBanners\(true\)/);
});
