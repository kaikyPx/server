'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const root=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {normalizeMediaUrl,structureRewards}=require('../src/game/structure-deck-media');
const {normalizeStructureForm}=require('../src/game/structure-deck-editor');
const cover='/uploads/booster-covers/'+'a'.repeat(32)+'.png';
const cover2='/uploads/booster-covers/'+'b'.repeat(32)+'.webp';
const image1='/uploads/cosmetics/00000000-0000-4000-8000-000000000001.webp';
const image2='/uploads/cosmetics/00000000-0000-4000-8000-000000000002.png';
const deck={id:112,name:'Dragões de Ouro',deckbox_image_url:image1,sleeve_image_url:image2};
test('0.16.125: URL de capa e brindes só aceita uploads autenticados do próprio Pegasus',()=>{
 assert.equal(normalizeMediaUrl(cover,'cover'),cover);assert.equal(normalizeMediaUrl(image1,'deckbox'),image1);
 for(const bad of ['https://other.site/s.svg','javascript:alert(1)','/uploads/cosmetics/../evil.png','/uploads/cosmetics/a.svg','/uploads/booster-covers/a.jpg','/uploads/booster-covers/a'.repeat(12) + '.jpg']){
  assert.throws(()=>normalizeMediaUrl(bad,'cover'));
  assert.throws(()=>normalizeMediaUrl(bad,'sleeve'));
 }
 assert.equal(normalizeMediaUrl(null,'cover'),null);assert.equal(normalizeMediaUrl('','sleeve'),null);
});
test('0.16.125: editor preserva regras de deck e acrescenta 3 artes opcionais',()=>{
 const data=normalizeStructureForm({name:'Dragões de Ouro',priceCoins:1000,accent:'gold',sortOrder:0,cards:[],
  coverImageUrl:cover,deckboxImageUrl:image1,sleeveImageUrl:image2});
 assert.equal(data.coverImageUrl,cover);assert.equal(data.deckboxImageUrl,image1);assert.equal(data.sleeveImageUrl,image2);
 assert.throws(()=>normalizeStructureForm({...data,coverImageUrl:'https://evil.test/a.png'}),/Imagem inválida/);
 assert.throws(()=>normalizeStructureForm({...data,deckboxImageUrl:'/uploads/booster-covers/'+ '1'.repeat(32)+'.png'}),/Imagem inválida/);
});
test('0.16.125: brindes têm chaves imutáveis, não recriam itens antigos quando capa ou nome muda',()=>{
 const r=structureRewards(deck);assert.equal(r.length,2);assert.match(r[0].key,/^deckbox_sd112_[0-9a-f]{12}$/);
 assert.match(r[1].key,/^sleeve_sd112_[0-9a-f]{12}$/);assert.equal(r[0].imageUrl,image1);
 assert.equal(structureRewards({...deck,name:'Outro nome'})[0].key,r[0].key);
 assert.notEqual(structureRewards({...deck,deckbox_image_url:image2})[0].key,r[0].key);
 assert.deepEqual(structureRewards({...deck,deckbox_image_url:null,sleeve_image_url:null}),[]);
});
function purchaseHarness(failAt=''){
 const source=read('src/routes/shop.routes.js');
 const start=source.indexOf("router.post('/structures/:slug/buy'");
 const end=source.indexOf("router.get('/packs'",start);
 assert.ok(start>=0&&end>start);
 const log=[];let handler;
 const router={post:(url,cb)=>{assert.equal(url,'/structures/:slug/buy');handler=cb;}};
 const connection={async beginTransaction(){log.push('BEGIN')},async commit(){log.push('COMMIT')},async rollback(){log.push('ROLLBACK')},release(){log.push('RELEASE')},
  async execute(sql,args=[]){const compact=sql.replace(/\s+/g,' ').trim();log.push(compact);
   if(failAt&&compact.includes(failAt))throw Error('Simulated DB exception');
   if(compact.includes('SELECT id,coins FROM users'))return [[{id:3,coins:5000}]];
   if(compact.includes('UPDATE users SET coins'))return [{affectedRows:1}];
   if(compact.includes('INSERT INTO decks'))return [{insertId:881}];
   if(compact.includes('SELECT coins,diamonds,tournament_chips'))return [[{coins:4250,diamonds:10,tournament_chips:0}]];
   return [[]];
  }};
 const state={res:null,error:null};const res={json:value=>(state.res=value),status:status=>({json:payload=>(state.res={...payload,status})})};
 const ctx={router,pool:{getConnection:async()=>connection},seedStructuresIfNeeded:async()=>log.push('SEED'),
  getStructureForPurchase:async()=>({deck:{...deck,slug:'deck-112',price_coins:750},cards:[{card_id:100,quantity:40,rarity:'common',deck_section:'main'}]}),
  structureRewards,economy:{reservePurchase:async()=>({key:null,replay:null}),appendAudit:async()=>{},completePurchase:async()=>{}},JSON,Number,String,Error,Array};
 vm.runInNewContext(source.slice(start,end),ctx,{filename:'shop-structure-buy.js'});
 return {run:()=>handler({user:{id:3},params:{slug:'deck-112'}},res,e=>(state.error=e)),log,state};
}
test('0.16.125: compra concede dois cosméticos no mesmo COMMIT, sem preço extra e equipa deckbox do novo deck',async()=>{
 const h=purchaseHarness();await h.run();assert.equal(h.state.error,null);assert.equal(h.state.res.cosmetics.length,2);
 assert.equal(h.state.res.wallet.coins,4250);
 const sql=h.log.join('\n');assert.match(sql,/INSERT IGNORE INTO game_cosmetic_catalog/);
 assert.equal((sql.match(/INSERT IGNORE INTO game_cosmetic_inventory/g)||[]).length,2);
 assert.match(sql,/INSERT INTO game_deck_cosmetic_equipment/);
 assert.ok(h.log.indexOf('COMMIT')>h.log.findIndex(x=>x.includes('game_deck_cosmetic_equipment')));
 assert.ok(!h.log.includes('ROLLBACK'));
});
test('0.16.125: erro ao entregar brinde reverte compra, não deixa cobrança parcial',async()=>{
 const h=purchaseHarness('INSERT IGNORE INTO game_cosmetic_inventory');await h.run();
 assert.ok(h.state.error);assert.ok(h.log.includes('ROLLBACK'));assert.ok(!h.log.includes('COMMIT'));assert.equal(h.state.res,null);
});
test('0.16.125: rotas e UI públicas são conectadas, sem alterar os cosméticos existentes',()=>{
 const admin=read('src/routes/admin.routes.js'),service=read('src/services/shop-structures.service.js');
 assert.ok(admin.indexOf("router.use(requireAuth)")<admin.indexOf("router.post('/shop-structures/media-upload/:kind'"));
 assert.ok(admin.indexOf('isAllowedAdminWriteOrigin')<admin.indexOf("router.post('/shop-structures/media-upload/:kind'"));
 assert.match(admin,/express.raw\(\{type:\['image\/png','image\/jpeg','image\/webp'\],limit:5\*1024\*1024\}\)/);
 assert.match(service,/information_schema.columns/);assert.match(service,/ALTER TABLE shop_structure_decks ADD COLUMN/);
 assert.match(service,/deckboxImage:deck.deckbox_image_url/);
});
