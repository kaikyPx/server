'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('0.16.107: catálogo semeia a moldura Fundador com preço em Diamantes e arte própria',()=>{
  const src=read('src/game/cosmetics.catalog.js');
  assert.match(src,/frame_founder_mtd/);
  assert.match(src,/Moldura Fundador MTD/);
  assert.match(src,/ensureCatalogSeed/);
  assert.match(src,/INSERT IGNORE INTO game_cosmetic_catalog/);
  const {KEYS,DEFAULT_ART,isEquipableKey}=require('../src/game/cosmetics.catalog');
  const founder=KEYS.get('frame_founder_mtd');
  assert.equal(founder?.type,'frame');
  assert.equal(founder.price,0);
  assert.equal(founder.priceDiamonds,2500);
  assert.equal(DEFAULT_ART.frame_founder_mtd,'/assets/cosmetics/frame_founder_mtd.png');
  assert.equal(isEquipableKey('frame_founder_mtd','frame'),true);
  const png=fs.readFileSync(path.join(root,'frontend/public/assets/cosmetics/frame_founder_mtd.png'));
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  // a loja do React usa a mesma arte como padrão
  assert.match(read('frontend/src/components/shared/cosmetics/cosmeticArt.ts'),/frame_founder_mtd: '\/assets\/cosmetics\/frame_founder_mtd\.png'/);
});

test('0.16.107: a interface carrega o novo CSS e o cliente reconhece a moldura Fundador',()=>{
  const route=read('src/routes/cosmetics.routes.js');
  assert.match(route,/--md-frame-custom-art:url/);
  assert.match(route,/ensureCatalogSeed\(cn\)/);
});
