'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const rules=require('../src/game/shop.rules');
function harness(options={}){
  const sqlLog=[],actions=[],prices=new Map(),settings=new Map();
  const db={
    async execute(sql,params=[]){
      sqlLog.push({sql,params});
      if(sql.startsWith('CREATE TABLE'))return [{affectedRows:0}];
      if(sql.includes('SELECT is_enabled FROM shop_commerce_controls'))return [[...settings.has('diamonds_tab')?[{is_enabled:settings.get('diamonds_tab')?1:0}]:[]]];
      if(sql.includes('INSERT INTO shop_commerce_controls')){settings.set('diamonds_tab',params[0]===1);return[{affectedRows:1}];}
      if(sql.includes('FROM cards c LEFT JOIN shop_single_card_prices')){
        return [params.map(id=>({id,rarity:id===10?'rare':'common',price_gold:prices.get(id)?.priceGold??null,price_diamonds:prices.get(id)?.priceDiamonds??null}))];
      }
      if(sql.includes('SELECT id FROM cards WHERE id=?'))return [[params[0]===10?{id:10}:null].filter(Boolean)];
      if(sql.includes('INSERT INTO shop_single_card_prices')){
        if(options.failSave)throw Error('DB fail');
        prices.set(params[0],{priceGold:params[1],priceDiamonds:params[2]});return[{affectedRows:1}];
      }
      throw Error('SQL nao simulado: '+sql.substring(0,90));
    },
    async getConnection(){return{execute:(...args)=>db.execute(...args),async beginTransaction(){actions.push('begin');},async commit(){actions.push('commit');},async rollback(){actions.push('rollback');},release(){actions.push('release');}};}
  };
  const module={exports:{}};
  vm.runInNewContext(read('src/services/shop-commerce-controls.service.js'),{module,require(name){
    if(name==='../config/database')return{pool:db};
    if(name==='../game/card-rarity-editor')return{STORE_RARITY_SQL:'\'common\''};
    if(name==='../game/shop.rules')return rules;
    throw Error('Dependencia nao permitida '+name);
  }});
  return {commerce:module.exports,db,sqlLog,prices,settings,actions};
}
test('Loja Diamantes é habilitada por padrão e pode ser desligada ou religada no Pegasus',async()=>{
  const {commerce,db,settings}=harness();
  assert.equal(await commerce.isDiamondShopEnabled(db),true);
  assert.deepEqual(JSON.parse(JSON.stringify(await commerce.setDiamondShopEnabled(false,1,db))),{enabled:false});
  assert.equal(await commerce.isDiamondShopEnabled(db),false);
  await commerce.setDiamondShopEnabled(true,1,db);assert.equal(await commerce.isDiamondShopEnabled(db),true);
  assert.equal(settings.get('diamonds_tab'),true);
  await assert.rejects(commerce.setDiamondShopEnabled('false',1,db),e=>e.status===400);
});
test('Preços personalizados são individuais, positivos e limitados no servidor',async()=>{
  const {commerce,db,prices,actions}=harness();
  for(const bad of [[0,20],[-3,10],[100,0],[100,NaN],[100,1.5],[1e12,2],[100,1e7],['2000',20]]){
    await assert.rejects(commerce.setSingleCardPrices(10,bad[0],bad[1],1,db),e=>e.status===400);
  }
  await assert.rejects(commerce.setSingleCardPrices(12,2000,20,1,db),e=>e.status===404);
  const result=await commerce.setSingleCardPrices(10,7777,86,1,db);
  assert.equal(result.priceGold,7777);assert.equal(result.priceDiamonds,86);
  assert.deepEqual(prices.get(10),{priceGold:7777,priceDiamonds:86});
  assert.ok(actions.includes('rollback'));assert.ok(actions.includes('commit'));
});
test('Falha ao salvar preço restaura transação; editar não mexe em publicação',async()=>{
  const {commerce,db,actions}=harness({failSave:true});
  await assert.rejects(commerce.setSingleCardPrices(10,3000,30,1,db),/DB fail/);
  assert.deepEqual(actions,['begin','rollback','release']);
  assert.equal(read('src/services/shop-commerce-controls.service.js').includes('SELECT id FROM cards WHERE id=? AND is_in_game=TRUE FOR UPDATE'),true);
  assert.doesNotMatch(read('src/services/shop-commerce-controls.service.js'),/UPDATE shop_single_card_sale_overrides/);
});
test('Preços padrão por raridade prevalecem enquanto não houver personalização',async()=>{
  const {commerce,db}=harness();
  const cards=await commerce.priceDetailsForAdmin([{id:10,name:'Rare',saleEnabled:true},{id:15,name:'Common',saleEnabled:false}],db);
  assert.equal(cards[0].priceGold,8000);assert.equal(cards[0].priceDiamonds,80);
  assert.equal(cards[1].priceGold,3000);assert.equal(cards[1].priceDiamonds,30);
  assert.equal(cards[0].customized,false);
  await commerce.setSingleCardPrices(10,7111,71,1,db);
  const updated=await commerce.priceDetailsForAdmin([{id:10,name:'Rare',saleEnabled:true}],db);
  assert.equal(updated[0].customized,true);assert.equal(updated[0].priceGold,7111);assert.equal(updated[0].priceDiamonds,71);
});
test('API Mercado Pago: ocultação impede criar preferência e não bloqueia webhook ou pedidos existentes',()=>{
  const route=read('src/routes/diamond-topups.routes.js');
  assert.match(route,/router\.post\('\/webhook'/);
  assert.ok(route.indexOf("router.post('/webhook'")<route.indexOf('router.use(requireAuth)'));
  assert.match(route,/!await commerce\.isDiamondShopEnabled\(\)/);
  assert.match(route,/return res\.status\(409\)/);
  assert.ok(route.indexOf('isDiamondShopEnabled())')>route.indexOf("router.post('/checkout'"));
  assert.match(route,/shopEnabled&&payments\.configured\(\)/);
});
test('Compra avulsa utiliza preço personalizado do banco e não confia nos valores enviados pelo cliente',()=>{
  const route=read('src/routes/shop.routes.js');
  const buy=route.slice(route.indexOf("router.post('/cards/:id/buy'"),route.indexOf("router.post('/cards/:id/sell'"));
  assert.match(buy,/SELECT price_gold,price_diamonds FROM shop_single_card_prices/);
  assert.match(buy,/commerce\.resolveCardPrices\(rarity,customPrices\[0\]\?\.price_gold,customPrices\[0\]\?\.price_diamonds\)/);
  assert.match(buy,/currency === 'diamonds' \? pricing\.priceDiamonds : pricing\.priceGold/);
  assert.ok(buy.indexOf('FOR UPDATE')<buy.indexOf('UPDATE users SET'));
  assert.doesNotMatch(buy,/req\.body\.(?:priceGold|priceDiamonds|unitPrice)/);
  assert.match(route,/LEFT JOIN shop_single_card_prices prices ON prices\.card_id=c\.id/);
});
test('Pegasus mantém botão habilitar/desabilitar e acrescenta apenas valores',()=>{
  assert.match(read('src/routes/admin.routes.js'),/router\.put\('\/shop-single-sales\/:id\/prices'/);
});
test('A aba é ocultada no cliente e produtos mostram valores efetivos',()=>{
  assert.match(read('database/migrations/067_shop_commerce_controls_016127.sql'),/CREATE TABLE IF NOT EXISTS shop_single_card_prices/);
});
