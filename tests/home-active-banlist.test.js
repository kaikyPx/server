'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const rules = require('../src/game/banlist');
const source = fs.readFileSync(path.join(__dirname, '../src/routes/home.routes.js'), 'utf8');

function setup(t) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE cards (id INTEGER PRIMARY KEY, name TEXT, is_in_game INTEGER)');
  const insert = db.prepare('INSERT INTO cards VALUES (?,?,?)');
  const routes = {}, headers = {}, middleware = [];
  const modules = {
    express: { Router: () => ({use(...args){middleware.push(args);},get(name, fn){routes[name]=fn;}}) },
    '../config/database': {pool:{async execute(sql) {
      if (sql.includes('FROM cards WHERE')) return [db.prepare(sql).all()];
      return [[]];
    }}},
    '../middleware/auth': {requireAuth(){}},
    './daily-news.routes': { player: function dailyNewsPlayer() {} },
    '../game/banlist': rules,
    '../services/shop.service': {listPacks:async()=>[]},
    '../services/tournament.service': {listTournaments:async()=>[]},
    '../services/site-content.service': {listSiteContent:async()=>[]},
    '../services/home-banners.service': {listHomeBanners:async()=>[]},
    '../services/section-heroes.service': {listSectionHeroes:async()=>[]},
    '../services/admin-banlist.service': {ensureAdminBanlist:async()=>{}}
  };
  vm.runInNewContext(source,{module:{exports:{}},require(name){assert.ok(name in modules,name);return modules[name];},console});
  t.after(()=>{rules.replaceAdminBanlistOverrides([]); db.close();});
  return {db,insert,headers,middleware,modules,async get(){let data,error;await routes['/overview']({user:{id:1}},{setHeader(k,v){headers[k]=v;},json(value){data=value;}},e=>{error=e;});if(error)throw error;return data;}};
}
const ids = data => Array.from(data.banlist.entries, e=>e.cardId);

test('Home só exibe cartas restritas com is_in_game=TRUE; contadores correspondem',async t=>{
  const h=setup(t);
  h.insert.run(55144522,'Pot of Greed',1);
  h.insert.run(83764718,'Monster Reborn',1);
  h.insert.run(82732705,'Skill Drain',0);
  h.insert.run(72302403,'Swords of Revealing Light',1);
  h.insert.run(46986414,'Dark Magician',1);
  h.insert.run(61740673,'Imperial Order',null);
  const d=await h.get();
  assert.deepEqual(ids(d).sort((a,b)=>a-b),[55144522,72302403,83764718]);
  assert.equal(d.stats.activeCards,4);
  assert.equal(d.banlist.counts.forbidden,1);assert.equal(d.banlist.counts.limited,1);assert.equal(d.banlist.counts['semi-limited'],1);
  assert.equal(h.headers['Cache-Control'],'private, no-store');
  assert.equal(rules.getCardBanlistInfo(82732705).status,'semi-limited');
});

test('alterar a disponibilidade no banco reflete na próxima consulta; não há cache próprio',async t=>{
  const h=setup(t);h.insert.run(82732705,'Skill Drain',0);
  assert.deepEqual(ids(await h.get()),[]);
  h.db.exec('UPDATE cards SET is_in_game=1');
  assert.deepEqual(ids(await h.get()),[82732705]);
  h.db.exec('UPDATE cards SET is_in_game=0');
  assert.deepEqual(ids(await h.get()),[]);
});

test('versão alternativa habilitada usa limite real e nunca exibe ID desabilitado',async t=>{
  const h=setup(t);
  h.insert.run(83764718,'Monster Reborn',0);
  h.insert.run(83764719,'Monster Reborn',1);
  h.insert.run(83764720,'Monster Reborn',1);
  const d=await h.get();assert.deepEqual(ids(d),[83764719]);
  assert.equal(d.banlist.entries[0].maxCopies,1);
  h.db.exec('UPDATE cards SET is_in_game=1 WHERE id=83764718');
  assert.deepEqual(ids(await h.get()),[83764718]);
});

test('respeita alterações administrativas, inclusive restrição aplicada em outra impressão',async t=>{
  const h=setup(t);h.insert.run(83764718,'Monster Reborn',1);h.insert.run(46986414,'Dark Magician',1);h.insert.run(46986415,'Dark Magician',0);h.insert.run(82732705,'Skill Drain',0);
  rules.replaceAdminBanlistOverrides([{cardId:83764718,name:'Monster Reborn',status:'unlimited'},{cardId:46986415,name:'Dark Magician',status:'forbidden'},{cardId:82732705,name:'Skill Drain',status:'limited'}]);
  const d=await h.get();assert.deepEqual(ids(d),[46986414]);assert.equal(d.banlist.entries[0].maxCopies,0);
  assert.equal(rules.getPublicBanlist().entries.find(e=>e.cardId===82732705).status,'limited');
});

test('falha ao consultar catálogo não retorna a lista global sem filtro',async t=>{
  const h=setup(t);h.db.exec('DROP TABLE cards');await assert.rejects(h.get(),/no such table/);
});

test('integração de notícias, quando presente, permanece autenticada e montada', t=>{
  const h=setup(t);
  const auth=h.middleware.findIndex(args=>args[0]===h.modules['../middleware/auth'].requireAuth);
  assert.ok(auth>=0);
  const news=h.middleware.findIndex(args=>args[0]==='/daily-news');
  if(source.includes("require('./daily-news.routes')")){
    assert.ok(news>auth);
    assert.equal(h.middleware[news][1],h.modules['./daily-news.routes'].player);
  } else assert.equal(news,-1);
});
