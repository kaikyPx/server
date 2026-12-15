'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const shop=read('src/routes/shop.routes.js');

test('remover a tabela visual não altera sorteio e cobrança dos packs no backend',()=>{
  assert.match(shop,/rewardCount/);
  assert.match(shop,/totalPrice/);
  assert.match(shop,/packQuantity/);
  assert.match(shop,/INSERT INTO user_cards|UPDATE user_cards/i);
});

test('três moedas têm SVG próprio no pacote do frontend',()=>{
  for(const type of ['ouro','diamantes','chips']) {
    const file=path.join(root,'frontend/public/assets/currency',`${type}.svg`);
    assert.ok(fs.existsSync(file),`${type}.svg deve existir`);
    assert.match(fs.readFileSync(file,'utf8'),/<svg\b/);
  }
});
