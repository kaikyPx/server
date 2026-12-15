'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {publicEquipment}=require('../src/game/cosmetics.appearance');
const {listItems,validAsset,validKey}=require('../src/game/cosmetics.catalog');
test('057: migração cria catálogo sem apagar inventário, respeitando os 12 cosméticos antigos',()=>{
 const sql=read('database/migrations/057_admin_cosmetic_catalog.sql');
 assert.match(sql,/CREATE TABLE IF NOT EXISTS game_cosmetic_catalog/);assert.match(sql,/INSERT IGNORE INTO game_cosmetic_catalog/);
 assert.equal((sql.match(/\('(?:deckbox|sleeve|playmat|frame|color)_[a-z_]+','/g)||[]).length,12);
 assert.doesNotMatch(sql,/\b(?:DROP|TRUNCATE|DELETE FROM|UPDATE users|UPDATE game_cosmetic_inventory)\b/i);
 assert.match(sql,/price_coins INT UNSIGNED/);assert.match(sql,/price_diamonds INT UNSIGNED/);
});
test('caminhos de imagem só aceitam uploads e assets locais, sem SVG enviado ou URL externa',()=>{
 assert.equal(validAsset('/uploads/cosmetics/abc123.webp'),true);assert.equal(validAsset('/assets/cosmetics/sleeve_silver.svg'),true);
 for(const bad of ['https://evil.test/file.png','/uploads/cosmetics/x.svg','/uploads/cosmetics/../a.png','javascript:alert(1)']) assert.equal(validAsset(bad),false);
 assert.equal(validKey('sleeve_2026'),true);assert.equal(validKey('bad/key'),false);
});
test('novas chaves registradas no banco são públicas mesmo após retirada de venda',async()=>{
 const fake={execute:async(sql)=>[[{item_key:'sleeve_2026',type:'sleeve',name:'Sleeve 2026',price_coins:0,price_diamonds:22,preview:'✦',image_url:'/uploads/cosmetics/abc123.webp',is_active:0}]]};
 const items=await listItems(fake,true);assert.equal(items[0].active,false);
 assert.equal(publicEquipment({sleeve_key:'sleeve_2026'}).sleeve_key,'sleeve_2026');
 assert.equal(publicEquipment({sleeve_key:'playmat_temple'}).sleeve_key,null);
});
test('API do Pegasus mantém ACL e verificação de Origin antes do editor',()=>{
 const route=read('src/routes/admin.routes.js');
 assert.ok(route.indexOf("router.use(requireAuth)")<route.indexOf("router.get('/cosmetics'"));
 assert.ok(route.indexOf('isAllowedAdminWriteOrigin')<route.indexOf("router.get('/cosmetics'"));
 for(const endpoint of ["router.get('/cosmetics'","router.post('/cosmetics'","router.put('/cosmetics/:key'","router.delete('/cosmetics/:key'","router.post('/cosmetics/image'"]) assert.match(route,new RegExp(endpoint.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
});
test('compra só debita preço servidor em Ouro ou Diamantes, sob bloqueio de linha',()=>{
 const src=read('src/routes/cosmetics.routes.js');assert.match(src,/price_diamonds/);assert.match(src,/price_coins/);
 assert.match(src,/SELECT coins,diamonds FROM users WHERE id=\? FOR UPDATE/);
 assert.match(src,/INSERT INTO game_cosmetic_inventory/);assert.match(src,/currency==='diamonds'/);
 assert.match(src,/is_active=1/);
});
test('admin permite upload, preços nas duas moedas e desativação sem deletar compras',()=>{
 const admin=read('src/services/admin-cosmetics.service.js');
 assert.match(admin,/price_diamonds/);assert.match(admin,/is_active=0 WHERE item_key/);
 assert.doesNotMatch(admin,/DELETE FROM game_cosmetic_inventory/);
 assert.match(admin,/crypto\.randomUUID/);assert.match(admin,/detectImage/);
});

test('validação real de cadastro não permite cosmético sem arte, preço inventado ou URL externa',()=>{
 const Module=require('node:module');const filename=path.join(root,'src/services/admin-cosmetics.service.js');
 const m={exports:{}};const serviceRequire=Module.createRequire(filename);
 const req=id=>id==='../config/database'?{pool:{}}:serviceRequire(id);
 Function('require','module',read('src/services/admin-cosmetics.service.js'))(req,m);
 const sample={key:'sleeve_prata2027',type:'sleeve',name:'Sleeve prata 2027',price:0,priceDiamonds:40,imageUrl:'/uploads/cosmetics/abc.webp',active:true};
 const d=m.exports.validate(sample);
 assert.equal(d.diamonds,40);
 assert.throws(()=>m.exports.validate({...sample,key:'sleeve_sem_arte',imageUrl:null}),/Envie uma imagem/);
 assert.throws(()=>m.exports.validate({...sample,key:'sleeve_risco',imageUrl:'https://evil.tld/image.png'}),/arte enviada/);
 assert.throws(()=>m.exports.validate({...sample,key:'sleeve_gratis',price:0,priceDiamonds:0}),/preço positivo/);
 const good=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(30)]);
 assert.equal(m.exports.detectImage(good,'image/png'),'png');
 assert.throws(()=>m.exports.detectImage(Buffer.from('<svg/onload=alert(1)>'),'image/png'),/Imagem inválida/);
});
