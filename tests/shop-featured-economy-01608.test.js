'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const { PACK_PRICE } = require('../src/game/shop.rules');
const { COIN_REWARDS, RANKED_POINT_CHANGES } = require('../src/game/match-rewards');
test('boosters com Ouro custam 2500 e recompensa ranqueada premia 500 ou 200 sem alterar pontos',()=>{
  assert.equal(PACK_PRICE,2500);
  assert.deepEqual(COIN_REWARDS.ranked,{win:500,loss:200});
  assert.deepEqual(RANKED_POINT_CHANGES,{win:30,loss:-20});
  assert.match(read('src/services/shop.service.js'),/PACK_PRICE, CARDS_PER_PACK/);
});
test('ficha da carta mostra os dois pagamentos diretos com preços reais do servidor',()=>{
  assert.match(read('src/routes/shop.routes.js'), /const unitPrice = currency === 'diamonds' \? pricing\.priceDiamonds : pricing\.priceGold/);
});
test('curadoria exclusiva do administrador valida IDs, transação e ordem de até 12 cartas',()=>{
  const admin=read('src/routes/admin.routes.js');
  const service=read('src/services/shop-featured.service.js');
  const shop=read('src/routes/shop.routes.js');
  assert.match(admin,/router.put\('\/shop-featured'/);
  assert.match(admin,/router.use\(\(req,res,next\) => isRarityAdmin/);
  assert.match(service,/rawIds.length > 12/);
  assert.match(service,/new Set\(ids\).size !== ids.length/);
  assert.match(service,/beginTransaction\(\)/);
  assert.match(service,/connection.rollback\(\)/);
  assert.match(shop,/FROM shop_featured_cards s JOIN cards c/);
  assert.match(shop,/ORDER BY s.sort_order, s.card_id LIMIT 12/);
});
