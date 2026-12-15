'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');const path=require('node:path');
const {SALE_ENABLED_SQL,SALE_ENABLED_LOCKED_SQL}=require('../src/services/shop-single-sale.service');
const {initializeShopRelease,MARKER}=require('../scripts/shop-release-2002');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function dbFixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE cards(id INTEGER PRIMARY KEY,first_tcg_date TEXT,is_in_game INTEGER);
 CREATE TABLE shop_single_card_sale_overrides(card_id INTEGER PRIMARY KEY,is_enabled INTEGER);
 CREATE TABLE card_packs(id INTEGER PRIMARY KEY,is_active INTEGER);
 CREATE TABLE card_pack_cards(pack_id INTEGER,card_id INTEGER,weight INTEGER);
 INSERT INTO cards VALUES(1,'2002-12-31',1),(2,'2003-01-01',1),(3,'2003-12-31',1),(4,NULL,1),(5,'2002-01-01',0),(6,'2004-01-01',1);
 INSERT INTO card_packs VALUES(10,1),(20,1);
 INSERT INTO card_pack_cards VALUES(10,1,1),(10,2,5),(10,3,3),(10,4,1),(10,5,1),(10,6,1),(20,3,1);`);
 return db;
}
function ids(db,query){return db.prepare(query).all().map(r=>r.id);}
test('SQL comercial real: só 2002, corte inclusivo, data desconhecida e cartas não jogáveis bloqueadas',()=>{
 const db=dbFixture();try{
 assert.deepEqual(ids(db,`SELECT c.id FROM cards c WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}`),[1]);
 }finally{db.close();}
});
test('liberação explícita de 2003 e bloqueio de 2002 atualizam tanto loja quanto packs sem remover sua composição',()=>{
 const db=dbFixture();try{
 db.exec('INSERT INTO shop_single_card_sale_overrides VALUES(1,0),(2,1),(5,1)');
 assert.deepEqual(ids(db,`SELECT c.id FROM cards c WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}`),[2]);
 assert.deepEqual(ids(db,`SELECT c.id FROM card_pack_cards pc JOIN cards c ON c.id=pc.card_id WHERE pc.pack_id=10 AND pc.weight>0 AND c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}`),[2]);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM card_pack_cards').get().n,7);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cards WHERE is_in_game=TRUE').get().n,5);
 db.exec('UPDATE shop_single_card_sale_overrides SET is_enabled=0 WHERE card_id=2');
 assert.deepEqual(ids(db,`SELECT c.id FROM cards c WHERE c.is_in_game=TRUE AND ${SALE_ENABLED_SQL}`),[]);
 }finally{db.close();}
});
test('compras diretas, boosters, estruturais e boosters de recompensa usam a mesma política antes de conceder cartas',()=>{
 const shop=read('src/routes/shop.routes.js'),list=read('src/services/shop.service.js'),structure=read('src/services/shop-structures.service.js');
 assert.match(shop,/pc\.weight>0 AND c\.is_in_game=TRUE AND \$\{SALE_ENABLED_LOCKED_SQL\} FOR UPDATE/);
 assert.match(shop,/\(\$\{SALE_ENABLED_LOCKED_SQL\}\) AS sale_enabled/);
 assert.match(list,/WHERE pc\.weight>0 AND \$\{SALE_ENABLED_SQL\}/);
 assert.match(structure,/\(\$\{SALE_ENABLED_LOCKED_SQL\}\) AS sale_enabled/);
 assert.match(structure,/rows\.some\(row=>!Number\(row\.is_in_game\)\|\|!Number\(row\.sale_enabled\)\)/);
 assert.match(read('src/routes/daily-rewards.routes.js'),/\$\{SALE_ENABLED_LOCKED_SQL\}/);
 assert.match(read('src/services/mission-rewards.service.js'),/\$\{SALE_ENABLED_LOCKED_SQL\}/);
 assert.equal(SALE_ENABLED_LOCKED_SQL.replace(' FOR UPDATE',''),SALE_ENABLED_SQL);
});
function simulated({name='test',marked=false,unknown=0,invalid=false}={}){
 const calls=[],actions=[];let marker=marked;
 const cn={async query(){return [[{name}]];},async beginTransaction(){actions.push('begin');},async commit(){actions.push('commit');},async rollback(){actions.push('rollback');},release(){actions.push('release');},async execute(sql,params=[]){calls.push({sql,params});
 if(sql.includes('SELECT max_year'))return [[{max_year:2003}]];
 if(sql.includes('first_tcg_date IS NULL'))return [[{total:unknown}]];
 if(sql.startsWith('SELECT is_enabled'))return [[...(marker?[{is_enabled:1}]:[])]];
 if(sql.startsWith('INSERT INTO shop_commerce_controls')){assert.equal(params[0],MARKER);marker=true;return [{affectedRows:1}];}
 if(sql.startsWith('DELETE sale'))return [{affectedRows:5}];
 if(sql.includes('GROUP BY YEAR'))return [[{ano:2002,jogaveis:2,venda_liberada:2},{ano:2003,jogaveis:3,venda_liberada:invalid?1:0}]];
 if(sql.includes('liberadas_sem_pack_ativo'))return [[{liberadas_sem_pack_ativo:1}]];
 throw Error(sql);
 }};return {pool:{async getConnection(){return cn;}},calls,actions};
}
const silent={log(){},table(){}};
test('reinicialização comercial é transacional e ocorre uma única vez; nova execução preserva escolhas administrativas',async()=>{
 const h=simulated();await initializeShopRelease(h.pool,{expected:'test',apply:true,logger:silent});
 assert.deepEqual(h.actions,['begin','commit','release']);assert.equal(h.calls.filter(x=>x.sql.startsWith('DELETE sale')).length,1);
 assert.equal(h.calls.filter(x=>x.sql.startsWith('INSERT INTO shop_commerce_controls')).length,1);
 assert.doesNotMatch(h.calls.map(x=>x.sql).join('\n'),/UPDATE cards|DELETE FROM (?:cards|user_cards|decks|deck_cards|card_pack_cards)/i);
 const again=simulated({marked:true});await initializeShopRelease(again.pool,{expected:'test',apply:true,logger:silent});
 assert.ok(!again.calls.some(x=>x.sql.startsWith('DELETE')||x.sql.startsWith('INSERT')));
});
test('auditoria não escreve e banco incorreto, data ausente ou contagem incorreta não confirmam transação',async()=>{
 const h=simulated();await initializeShopRelease(h.pool,{expected:'test',logger:silent});
 assert.ok(!h.calls.some(x=>x.sql.startsWith('DELETE')||x.sql.startsWith('INSERT')));assert.ok(h.actions.includes('rollback'));
 for(const config of [{name:'production'},{unknown:1},{invalid:true}]){
  const bad=simulated(config);await assert.rejects(initializeShopRelease(bad.pool,{expected:'test',apply:true,logger:silent}));assert.ok(!bad.actions.includes('commit'));assert.ok(bad.actions.includes('rollback'));
 }
});
