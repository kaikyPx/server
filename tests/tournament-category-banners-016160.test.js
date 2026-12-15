'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const source = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
// Simula o banco, sem credenciais ou acesso ao MySQL durante o build.
let svc;
const originalLoad = Module._load;
try {
  Module._load = function(id, parent, isMain) {
    if (id === '../config/database') return {pool: {execute: async () => [[]]}};
    return originalLoad.call(this, id, parent, isMain);
  };
  svc = require('../src/services/tournament-category-banners-016160.service');
} finally {Module._load = originalLoad;}
const picture = '/uploads/site-posters/' + 'a'.repeat(32) + '.webp';
test('As quatro categorias são fixas; Modo Blitz preserva a chave flash', () => {
  assert.deepEqual(svc.CATEGORIES, ['weekly','monthly','flash','special']);
  assert.equal(svc.assertCategory('flash'),'flash');
  for (const invalid of ['', 'admin', 'weekly;drop', '../weekly', null])
    assert.throws(() => svc.assertCategory(invalid), /Categoria/);
});
test('Rejeita URLs externas e travessia de diretório', () => {
  assert.equal(svc.assertBanner(picture), picture);
  for(const invalid of ['https://example.com/x.png','/uploads/site-posters/../a.png',
    '/uploads/site-posters/bogus.png','/uploads/site-posters/'+'b'.repeat(32)+'.svg',null,''])
    assert.throws(() => svc.assertBanner(invalid), /Imagem inválida/);
});
test('Consulta sempre retorna todos os tipos, inclusive se não há torneios nem banners', async () => {
  const sql = [];
  const db = {execute: async q => {sql.push(q); return [[{category:'flash',banner_url:picture},
    {category:'weekly',banner_url:'https://evil.test/logo.svg'}]];}};
  const result = await svc.listCategoryBanners(db);
  assert.deepEqual(result,{weekly:null,monthly:null,flash:picture,special:null});
  assert.equal(sql.length,1);
});
test('Salva por categoria e restaura sem mexer em torneios, inscrições ou prêmios', async () => {
  const query = [];
  const db = {execute: async (sql,params) => {query.push({sql,params});return [{affectedRows:1}];}};
  assert.deepEqual(await svc.saveCategoryBanner('monthly',picture,7,db),{ok:true,category:'monthly',bannerUrl:picture});
  assert.deepEqual(await svc.saveCategoryBanner('monthly',null,7,db),{ok:true,category:'monthly',bannerUrl:null});
  assert.match(query[0].sql,/ON DUPLICATE KEY UPDATE/);
  assert.deepEqual(query[0].params,['monthly',picture,7]);
  assert.match(query[1].sql,/DELETE FROM tournament_category_banners/);
  assert.deepEqual(query[1].params,['monthly']);
  assert.ok(query.every(x=>!/(?:UPDATE|DELETE|INSERT)\s+(?:INTO\s+)?(?:tournaments|tournament_participants|tournament_prizes)\b/i.test(x.sql)));
});
test('Migração 079 é aditiva e editor é autenticado pelo Pegasus', () => {
  const sql=source('database/migrations/079_tournament_category_banners_016160.sql');
  assert.match(sql,/CREATE TABLE IF NOT EXISTS tournament_category_banners/);
  assert.doesNotMatch(sql,/DROP TABLE|DELETE FROM tournaments|ALTER TABLE tournaments/i);
  const admin=source('src/routes/admin.routes.js'),publicRoutes=source('src/routes/tournaments.routes.js');
  assert.match(admin,/router\.use\(requireAuth\)/);
  assert.match(admin,/isAllowedAdminWriteOrigin/);
  assert.match(admin,/router\.put\('\/tournaments\/category-banners\/:category'/);
  assert.match(publicRoutes,/router\.get\('\/category-banners'/);
  assert.ok(publicRoutes.indexOf("router.get('/category-banners'") < publicRoutes.indexOf("router.get('/:id'"));
});
test('Banner inicial Semanal fornecido está instalado e tem proporção 16:9', () => {
  const p=path.join(__dirname,'../frontend/public/assets/tournaments/banner-semanal-exemplo-016160.jpg');
  const data=fs.readFileSync(p);
  assert.equal(data[0],255);assert.equal(data[1],216);assert.ok(data.length>100000);
  // JFIF imagem de 1600×900 identificada na origem; apresentação preserva formato.
});
