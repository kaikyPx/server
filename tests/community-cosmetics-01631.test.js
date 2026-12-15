'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const {ITEMS,KEYS,EQUIPMENT_COLUMNS,RENAME_PRICE} = require('../src/game/cosmetics.catalog');

test('Loja de cosméticos: catálogo fechado, sem IDs repetidos, preços positivos e tipos conhecidos',()=>{
  assert.ok(ITEMS.length >= 10);
  assert.equal(KEYS.size,ITEMS.length);
  assert.equal(RENAME_PRICE,15000);
  for (const item of ITEMS) {
    assert.equal(KEYS.get(item.key),item);
    assert.equal(typeof item.name,'string');
    assert.ok(Number.isSafeInteger(item.price) && item.price >= 0);
    assert.ok(Number.isSafeInteger(item.priceDiamonds ?? 0) && (item.priceDiamonds ?? 0) >= 0);
    assert.ok(item.price > 0 || item.priceDiamonds > 0, "Item deve custar Ouro ou Diamantes.");
    assert.match(item.key,/^[a-z_]+$/);
    assert.ok(EQUIPMENT_COLUMNS[item.type]);
  }
  for(const type of ['deckbox','sleeve','playmat','frame','color']) assert.ok(ITEMS.some(item=>item.type===type));
});

test('API usa preço persistido no servidor, bloqueia carteira e registra compra em transação',()=>{
 const src=read('src/routes/cosmetics.routes.js');
 assert.match(src,/game_cosmetic_catalog WHERE item_key=\? AND is_active=1/);
 assert.match(src,/SELECT coins,diamonds FROM users WHERE id=\? FOR UPDATE/);
 assert.match(src,/await cn\.beginTransaction\(\)/);
 assert.match(src,/await cn\.commit\(\)/);
 assert.match(src,/await cn\.rollback\(\)/);
 assert.match(src,/SET \${currency}=\${currency}-\?/);
 assert.match(src,/EQUIPMENT_COLUMNS\[matches\[0\]\?\.type\]/);
 assert.match(src,/INSERT INTO game_nickname_change_log/);
});

test('Migração independente e sem comandos de limpeza',()=>{
  const sql=read('database/migrations/056_cosmetics_global_chat.sql');
  for (const table of ['game_global_chat_messages','game_cosmetic_inventory','game_cosmetic_equipment','game_nickname_change_log'])
    assert.match(sql,new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  assert.doesNotMatch(sql,/\b(DROP|TRUNCATE|DELETE\s+FROM|UPDATE\s+users)\b/i);
});

test('Chat global autenticado e chat clã reaproveitado com restrição de associação',()=>{
  const social=read('src/routes/social-chat.routes.js');
  const clans=read('src/routes/clans.routes.js');
  assert.match(social,/router\.use\(requireAuth\)/);
  assert.match(social,/router\.post\('\/global'/);
  assert.match(social,/normalizeClanChatMessage/);
  assert.match(social,/429/);
  assert.match(clans,/router\.get\('\/:id\/chat'/);
  assert.match(clans,/Somente membros podem ler o chat/);
  assert.match(clans,/Somente membros podem escrever no chat/);
});

test('Loja: ordenação por ATK, DEF, preço, níveis e destaques paginados',()=>{
  const route=read('src/routes/shop.routes.js');
  for (const sort of ['attack_asc','defense_asc','price_asc','price_desc','level_asc']) assert.match(route,new RegExp(sort));
  assert.match(route,/ORDER BY s\.sort_order, s\.card_id LIMIT 12/);
  assert.match(route,/levelFilter/);
});
