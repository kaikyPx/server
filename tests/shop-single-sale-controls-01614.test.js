'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const serviceSource=read('src/services/shop-single-sale.service.js');
function harness(active=[10,20]) {
  const calls=[], events=[], denied=new Set([20]);
  const connection={
    async beginTransaction(){events.push('begin');},
    async execute(sql,args=[]){calls.push({sql,args});
      if(sql.includes('SELECT id FROM cards WHERE id=?'))return [[active.includes(args[0])?{id:args[0]}:undefined].filter(Boolean)];
      if(sql.startsWith('DELETE')){events.push(['enable',args[0]]);denied.delete(args[0]);}
      if(sql.startsWith('INSERT')){events.push([args[1]?'enable':'disable',args[0]]);if(args[1])denied.delete(args[0]);else denied.add(args[0]);}
      return [{affectedRows:1}];},
    async commit(){events.push('commit');},async rollback(){events.push('rollback');},release(){events.push('release');}
  };
  const pool={
    async execute(sql,args=[]){calls.push({sql,args});
      if(sql.startsWith('CREATE TABLE'))return [{affectedRows:0}];
      if(sql.startsWith('SELECT c.id AS card_id FROM'))return [[...denied].filter(id=>args.includes(id)).map(card_id=>({card_id}))];
      if(sql.startsWith('SELECT COUNT(*)'))return [[{total:active.length}]];
      if(sql.includes('AS sale_enabled'))return [active.map(id=>({id,name:`Carta ${id}`,image_url:`/${id}.jpg`,card_type:'Spell Card',sale_enabled:denied.has(id)?0:1}))];
      return [[]];
    },async getConnection(){return connection;}
  };
  const module={exports:{}};
  vm.runInNewContext(serviceSource,{module,require(name){assert.equal(name,'../config/database');return {pool};}});
  return {service:module.exports,calls,events,denied};
}
test('padrão é corte comercial até 2002 e esquema usa FK com mesmo tipo de cards.id',async()=>{
  const {service,calls}=harness();
  await service.ensureShopSingleSaleControls();await service.ensureShopSingleSaleControls();
  assert.equal(calls.filter(c=>c.sql.includes('CREATE TABLE')).length,1);
  assert.match(calls[0].sql,/card_id BIGINT UNSIGNED/);
  assert.match(service.SALE_ENABLED_SQL,/COALESCE[\s\S]*?sale\.is_enabled[\s\S]*?first_tcg_date < '2003-01-01'/);
});
test('Admin desabilita a carta com transação e usa bloqueio da linha da carta',async()=>{
  const {service,events,denied,calls}=harness();
  const result=await service.updateSingleCardSale(10,false,7);
  assert.equal(result.saleEnabled,false);assert.equal(denied.has(10),true);
  assert.deepEqual(JSON.parse(JSON.stringify(events)),['begin',['disable',10],'commit','release']);
  assert.ok(calls.some(c=>/FOR UPDATE/.test(c.sql)&&c.args[0]===10));
});
test('Admin habilita novamente uma carta, sem mudar a propriedade das cartas',async()=>{
  const {service,events,denied}=harness();
  await service.updateSingleCardSale(10,false,7);
  const result=await service.updateSingleCardSale(10,true,7);
  assert.equal(result.saleEnabled,true);assert.equal(denied.has(10),false);
  assert.ok(events.some(e=>Array.isArray(e)&&e[0]==='enable'));
});
test('não permite desabilitar carta não jogável e reverte transação',async()=>{
  const {service,events}=harness();
  await assert.rejects(service.updateSingleCardSale(99,false,7),e=>e.status===404);
  assert.deepEqual(JSON.parse(JSON.stringify(events)),['begin','rollback','release']);
});
test('não aceita IDs ou valores de status inválidos',async()=>{
  const {service,events}=harness();
  await assert.rejects(service.updateSingleCardSale(-1,true,7),e=>e.status===400);
  await assert.rejects(service.updateSingleCardSale(10,'false',7),e=>e.status===400);
  assert.equal(events.length,0);
});
test('consulta da loja exclui apenas cartas desabilitadas',async()=>{
  const {service}=harness();
  await service.updateSingleCardSale(10,false,7);
  await service.updateSingleCardSale(20,true,7);
  const sale=await service.excludeDisabledSingleSales([{id:10},{id:20}]);
  assert.deepEqual(JSON.parse(JSON.stringify(sale)),[{id:20}]);
  assert.equal((await service.listAdminSingleCardSales({})).cards[0].saleEnabled,false);
});
test('API impede cobrança por Ouro e Diamantes e aplica o mesmo controle a boosters',()=>{
  const shop=read('src/routes/shop.routes.js');
  const buy=shop.slice(shop.indexOf("router.post('/cards/:id/buy'"),shop.indexOf("router.post('/cards/:id/sell'"));
  const price=shop.slice(shop.indexOf("router.get('/cards/:id/price'"),shop.indexOf("router.post('/cards/:id/buy'"));
  assert.match(price,/sale_enabled[\s\S]*?status\(409\)/);
  assert.match(buy,/sale_enabled[\s\S]*?status\(409\)/);
  assert.ok(buy.indexOf('sale_enabled')<buy.indexOf('UPDATE users SET'));
  assert.match(shop,/const clauses = \['c\.is_in_game=TRUE', SALE_ENABLED_SQL\]/);
  assert.match(shop,/WHERE c\.is_in_game=TRUE AND \$\{SALE_ENABLED_SQL\}/);
  assert.match(shop.slice(shop.indexOf("router.post('/packs/:id/open'"),shop.indexOf("router.get('/cards/:id/price'")),/SALE_ENABLED_LOCKED_SQL/);
});
test('Admin apresenta painel e editor responsivo e protege operações',()=>{
  const admin=read('src/routes/admin.routes.js');
  assert.match(admin,/router\.use\(requireAuth\)/);
  assert.match(admin,/isRarityAdmin\(req\.user\.id\)/);
  assert.match(admin,/router\.get\('\/shop-single-sales'/);
  assert.match(admin,/router\.put\('\/shop-single-sales\/:id'/);
});
