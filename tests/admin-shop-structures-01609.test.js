'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=p=>fs.readFileSync(path.join(root,p),'utf8');
const {normalizeStructureForm,validateStructureCardTypes}=require('../src/game/structure-deck-editor');
const card=(id,qty=1,section='main')=>({cardId:id,quantity:qty,section});
const form=(cards=[],overrides={})=>({name:'Guerreiros do Faraó',subtitle:'Deck clássico',description:'Um deck estrutural.',priceCoins:750,accent:'gold',sortOrder:0,isActive:false,cards,...overrides});
const catalog=(id,name='Carta '+id,type='Normal Monster',frame='normal')=>({id,name,card_type:type,frame_type:frame,is_in_game:1});
test('v0.16.14: formulário aceita rascunho incompleto para edição posterior',()=>{
  const d=normalizeStructureForm(form([card(2,2),card(3,1)]));
  assert.equal(d.mainCount,3);assert.equal(d.extraCount,0);assert.equal(d.isActive,false);
});
test('v0.16.14: publicação exige no mínimo 40 cartas e máximo de 60 no main',()=>{
  assert.throws(()=>normalizeStructureForm(form([card(2,3)],{isActive:true})),/40 a 60/);
  assert.equal(normalizeStructureForm(form(Array.from({length:40},(_,i)=>card(i+1)),{isActive:true})).mainCount,40);
  assert.throws(()=>normalizeStructureForm(form(Array.from({length:21},(_,i)=>card(i+1,3)))),/60/);
});
test('v0.16.14: limite de 15 cartas no Extra Deck e seções válidas',()=>{
  assert.throws(()=>normalizeStructureForm(form(Array.from({length:6},(_,i)=>card(i+1,3,'extra')))),/15/);
  assert.throws(()=>normalizeStructureForm(form([card(1,1,'side')])),/Seção/);
});
test('v0.16.14: rejeita cópias inválidas, IDs duplicados e capa fora do deck',()=>{
  assert.throws(()=>normalizeStructureForm(form([card(1,4)])),/1 a 3/);
  assert.throws(()=>normalizeStructureForm(form([card(1,1),card(1,1)])),/repetida/);
  assert.throws(()=>normalizeStructureForm(form([card(1,1)],{coverCardId:2})),/capa/);
});
test('v0.16.14: valida preço, nome e cor enviados ao servidor',()=>{
  assert.throws(()=>normalizeStructureForm(form([],{priceCoins:-1})),/preço/);
  assert.throws(()=>normalizeStructureForm(form([],{name:'X'})),/nome/);
  assert.throws(()=>normalizeStructureForm(form([],{accent:'script'})),/Cor/);
});
test('v0.16.14: bloqueia cartas não habilitadas e respeita Main/Extra',()=>{
  assert.throws(()=>validateStructureCardTypes([card(1)],[{...catalog(1),is_in_game:0}]),/habilitada/);
  assert.throws(()=>validateStructureCardTypes([card(2)], [catalog(2,'Fusion','Fusion Monster','fusion')]),/Extra Deck/);
  assert.throws(()=>validateStructureCardTypes([card(3,1,'extra')],[catalog(3)]),/não pertence ao Extra/);
  assert.doesNotThrow(()=>validateStructureCardTypes([card(2,2,'extra')],[catalog(2,'Fusion','Fusion Monster','fusion')]));
});
test('v0.16.14: três cópias por nome, inclusive se os IDs forem diferentes',()=>{
  assert.throws(()=>validateStructureCardTypes([card(1,2),card(2,2)],[catalog(1,'Dark Magician'),catalog(2,'Dark Magician')]),/limite de 3/);
});
test('v0.16.14: painel administrativo inclui listagem, criação, edição e exclusão',()=>{
  const admin=source('src/routes/admin.routes.js');
  for(const route of ["router.get('/shop-structures'","router.post('/shop-structures'","router.put('/shop-structures/:id'","router.delete('/shop-structures/:id'"]) assert.ok(admin.includes(route));
  assert.match(admin,/router\.use\(\(req,res,next\) => isRarityAdmin/);
});
test('v0.16.14: loja usa catálogo administrável e preço do servidor, sem reconstruir decks apagados',()=>{
  const service=source('src/services/shop-structures.service.js'),shop=source('src/routes/shop.routes.js');
  assert.match(service,/shop_structure_bootstrap/);assert.match(service,/SELECT seeded FROM shop_structure_bootstrap WHERE id=1 FOR UPDATE/);
  assert.match(shop,/getStructureForPurchase\(connection/);
  assert.match(shop,/Number\(product.price_coins\)/);
  assert.match(shop,/INSERT INTO user_cards/);assert.match(shop,/INSERT INTO deck_cards/);
  assert.match(shop,/connection\.commit\(\)/);
  assert.match(service,/DELETE FROM shop_structure_decks WHERE id=\?/);
});
