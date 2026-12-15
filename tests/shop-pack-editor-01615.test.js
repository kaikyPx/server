'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const {normalizeBoosterDraft,validCoverUrl}=require('../src/game/booster-pack-editor');
function draft(overrides={}){return {
  name:'Relíquias do Egito',description:'Booster especial',priceCurrency:'coins',price:800,
  cardsPerPack:5,sortOrder:7,isActive:true,coverImageUrl:'/assets/packs/metaduel-lob-blue-eyes-pack.jpg',
  cards:[{id:11221122,rarity:'common',weight:875},{id:33443344,rarity:'secret rare',weight:12}],...overrides
};}
function harness({approved=[11221122,33443344],existingPack=null,purchases=0}={}){
  const records=[],events=[];let schemaCount=0;
  const connection={
    async beginTransaction(){events.push('BEGIN');},
    async execute(sql,args=[]){records.push({sql,args});
      if(/SELECT id,slug FROM card_packs/.test(sql))return [[existingPack].filter(Boolean)];
      if(/SELECT id,name,is_in_game FROM cards/.test(sql))return [approved.filter(id=>args.includes(id)).map(id=>({id,name:`Carta ${id}`,is_in_game:1}))];
      if(/INSERT INTO card_packs/.test(sql))return [{insertId:712}];
      if(/SELECT COUNT\(\*\) AS total FROM user_economy_log/.test(sql))return [[{total:purchases}]];
      if(/INSERT INTO shop_pack_editor_state/.test(sql))events.push('MARK_MANAGED');
      if(/DELETE FROM card_pack_cards/.test(sql))events.push('REPLACE_POOL');
      if(/INSERT INTO card_pack_cards/.test(sql))events.push('ADD_CARD');
      if(/DELETE FROM card_packs/.test(sql))events.push('DELETE_PACK');
      return [{affectedRows:1}];
    },
    async commit(){events.push('COMMIT');},
    async rollback(){events.push('ROLLBACK');},
    release(){events.push('RELEASE');}
  };
  const pool={async execute(sql){records.push({sql,args:[]});if(/CREATE TABLE/.test(sql))schemaCount++;return [[]];},
    async getConnection(){return connection;}};
  const module={exports:{}};
  vm.runInNewContext(read('src/services/shop-pack-editor.service.js'),{
    module,console,require(name){
      if(name==='../config/database')return {pool};
      if(name==='./shop.service')return {ensureStoreCatalog:async()=>events.push('CATALOG')};
      if(name==='./card-rarity-admin.service')return {ensureRarityOverrides:async()=>{}};
      return name.startsWith('node:')?require(name):require(path.resolve(root,'src','services',name));
    }
  },{filename:'shop-pack-editor.service.js'});
  return {service:module.exports,records,events,get schemaCount(){return schemaCount;}};
}

test('formulário valida peso, preço, moeda, quantidade e IDs sem duplicação',()=>{
  const normalized=normalizeBoosterDraft(draft());
  assert.equal(normalized.priceCoins,800);
  assert.equal(normalized.priceTournamentChips,0);
  assert.equal(normalized.cards.length,2);
  const chips=normalizeBoosterDraft(draft({priceCurrency:'tournament_chips',price:3}));
  assert.equal(chips.priceCoins,0);assert.equal(chips.priceTournamentChips,3);
  for(const value of [0,-1,51,1.25,501])assert.throws(()=>normalizeBoosterDraft(draft({cardsPerPack:value})),e=>e.status===400);
  for(const value of [0,-1,1.1,10000001])assert.throws(()=>normalizeBoosterDraft(draft({price:value})),e=>e.status===400);
  assert.throws(()=>normalizeBoosterDraft(draft({cards:[{id:1,rarity:'common',weight:100},{id:1,rarity:'rare',weight:2}]})),/duplicada/);
  assert.throws(()=>normalizeBoosterDraft(draft({cards:[{id:1,rarity:'mythic',weight:50}]})),/Raridade inválida/);
  assert.throws(()=>normalizeBoosterDraft(draft({cards:[]})),/Adicione cartas/);
  assert.equal(normalizeBoosterDraft(draft({isActive:false,cards:[]})).cards.length,0);
});

test('URLs de capas permitem somente pastas locais aprovadas e imagens oficiais HTTPS',()=>{
  assert.equal(validCoverUrl('/uploads/booster-covers/'+'a'.repeat(32)+'.webp'),'/uploads/booster-covers/'+'a'.repeat(32)+'.webp');
  assert.equal(validCoverUrl('https://images.ygoprodeck.com/images/cards/89631139.jpg'),'https://images.ygoprodeck.com/images/cards/89631139.jpg');
  for(const url of ['javascript:alert(1)','http://foo.test/image.png','/uploads/avatars/evil.jpg',
    '/assets/packs/../secret.jpg','https://evil.example/cover.jpg','//images.ygoprodeck.com/images/cards/1.jpg'])
    assert.throws(()=>validCoverUrl(url),e=>e.status===400);
});

test('criar booster grava composição e marca como protegido na mesma transação',async()=>{
  const h=harness();const id=await h.service.writePack(draft(),9);
  assert.equal(id,712);
  assert.ok(h.records.some(item=>/CREATE TABLE IF NOT EXISTS shop_pack_editor_state/.test(item.sql)));
  assert.ok(h.records.some(item=>/INSERT INTO card_packs/.test(item.sql)));
  assert.equal(h.events.filter(item=>item==='ADD_CARD').length,2);
  assert.ok(h.events.indexOf('MARK_MANAGED')>h.events.lastIndexOf('ADD_CARD'));
  assert.deepEqual(h.events.slice(-2),['COMMIT','RELEASE']);
});

test('editar booster troca apenas suas cartas, atualiza metadados e conserva proteção',async()=>{
  const h=harness({existingPack:{id:4,slug:'legend-of-blue-eyes'}});
  await h.service.writePack(draft({isActive:false}),9,4);
  assert.ok(h.records.some(item=>/UPDATE card_packs SET/.test(item.sql)&&item.args.at(-1)===4));
  assert.equal(h.events.filter(item=>item==='REPLACE_POOL').length,1);
  assert.equal(h.events.filter(item=>item==='ADD_CARD').length,2);
  assert.ok(h.events.indexOf('REPLACE_POOL')<h.events.indexOf('ADD_CARD'));
  assert.deepEqual(h.events.slice(-3),['MARK_MANAGED','COMMIT','RELEASE']);
});

test('carta não aprovada reverte operação sem alterar o pack',async()=>{
  const h=harness({approved:[11221122]});
  await assert.rejects(h.service.writePack(draft(),9),e=>e.status===400);
  assert.equal(h.events.includes('COMMIT'),false);
  assert.equal(h.events.includes('ADD_CARD'),false);
  assert.deepEqual(h.events.slice(-2),['ROLLBACK','RELEASE']);
});

test('booster oficial nunca é excluído e com compras registradas só pode ser despublicado',async()=>{
  const official=harness({existingPack:{id:5,slug:'legend-of-blue-eyes'}});
  await assert.rejects(official.service.deletePack(5),e=>e.status===409);
  assert.deepEqual(official.events.slice(-2),['ROLLBACK','RELEASE']);
  const purchased=harness({existingPack:{id:5,slug:'custom-arena-abc'},purchases:1});
  await assert.rejects(purchased.service.deletePack(5),e=>e.status===409);
  assert.equal(purchased.events.includes('DELETE_PACK'),false);
  const empty=harness({existingPack:{id:5,slug:'custom-arena-abc'},purchases:0});
  await empty.service.deletePack(5);
  assert.ok(empty.events.includes('DELETE_PACK'));
  assert.deepEqual(empty.events.slice(-2),['COMMIT','RELEASE']);
});

test('a sincronização não sobrescreve boosters editados e não desliga boosters personalizados',()=>{
  const shop=read('src/services/shop.service.js');
  assert.match(shop,/const managedSlugs = await listManagedPackSlugs\(\)/);
  assert.match(shop,/id NOT IN \(SELECT pack_id FROM shop_pack_editor_state\)/);
  for(const key of ['SET_SLUG','MRD_SET_SLUG','SRL_SET_SLUG','TP1_SET_SLUG','TP2_SET_SLUG','TP3_SET_SLUG','PSV_SET_SLUG','LON_SET_SLUG'])
    assert.ok(shop.includes(`if (!managedSlugs.has(${key}))`));
  const purchase=read('src/routes/shop.routes.js');
  assert.match(purchase,/pack\.is_managed/);
  assert.match(purchase,/prizePool\.forEach\(\(item, index\) => \{ item\.weight = Number\(eligibleItems\[index\]\.weight\)/);
  assert.match(shop,/row\.is_managed\) product\.coverImage/);
});

test('admin exige autenticação, oferta editor responsivo e upload restrito',()=>{
  const route=read('src/routes/admin.routes.js');
  assert.match(route,/router\.use\(requireAuth\)/);
  assert.match(route,/isRarityAdmin\(req\.user\.id\)/);
  for(const endpoint of ['get','post','put','delete'])assert.match(route,new RegExp(`router\\.${endpoint}\\('/shop-packs`));
  assert.match(route,/\/shop-packs\/cover-upload/);
});
