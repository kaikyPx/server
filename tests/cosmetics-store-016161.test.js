'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const root=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('o catálogo não usa preço fornecido pelo cliente nem altera o Score competitivo',()=>{
 const api=read('src/routes/cosmetics.routes.js');
 assert.match(api,/SELECT item_key,type,price_coins,price_diamonds FROM game_cosmetic_catalog WHERE item_key=\? AND is_active=1/);
 assert.match(api,/SELECT coins,diamonds FROM users WHERE id=\? FOR UPDATE/);
 assert.doesNotMatch(api,/UPDATE users SET rating=rating-/);
});
test('Exclusivos: coluna da migração, validação servidor e edição Pegasus',()=>{
 const sql=read('database/migrations/080_cosmetic_store_categories_016161.sql'), srv=read('src/services/admin-cosmetics.service.js'), catalog=read('src/game/cosmetics.catalog.js');
 assert.match(sql,/ADD COLUMN is_exclusive TINYINT\(1\) NOT NULL DEFAULT 0/);
 assert.doesNotMatch(sql,/\bDROP\b|\bTRUNCATE\b|DELETE FROM|UPDATE users/i);
 assert.match(srv,/d\.exclusive\?1:0/);assert.match(srv,/is_exclusive=\?/);
 assert.match(catalog,/exclusive:Boolean\(Number\(row\.is_exclusive\|\|0\)\)/);
});
