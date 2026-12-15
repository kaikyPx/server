'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {DatabaseSync}=require('node:sqlite');
const r=require('../src/services/card-diamond-resale.service');const rules=require('../src/game/shop.rules');
const buy=(paid,quantity=1,card_id=42,rarity='rare')=>({action_type:'single_card_purchase',card_id,quantity,coin_delta:0,diamond_delta:-paid*quantity,details:{rarity,currency:'diamonds',unitPrice:paid}});
const sold=(quantity,details={},card_id=42)=>({action_type:'single_card_sale',card_id,quantity,coin_delta:0,diamond_delta:0,details:{rarity:'rare',...details}});
const lots=(rows,owned=99,id=42,rarity='rare')=>r.eligibleLots(r.replayDiamondLots(rows),id,rarity,owned);
test('actual debit, not current price, and rounding per copy',()=>{
 assert.deepEqual(r.resaleQuote(lots([buy(50,2),buy(81)])),[{quantity:2,unitPrice:25},{quantity:1,unitPrice:40}]);
 assert.deepEqual(r.planSale(lots([buy(50,2),buy(81)]),3,3,'diamonds'),{diamondCopiesConsumed:3,priceDiamonds:90});
});
test('gold purchases, booster rewards, unproven or forged receipts are ineligible',()=>{
 const gold={...buy(50),coin_delta:-5000,diamond_delta:0,details:{rarity:'rare',currency:'gold'}};
 assert.deepEqual(lots([gold,{...buy(50),action_type:'pack_opening'},{...buy(50),details:{rarity:'rare',currency:'diamonds',unitPrice:500}},{...buy(50),details:'broken'}]),[]);
 assert.throws(()=>r.planSale([],10,1,'diamonds'),/Somente cópias/);
});
test('historic ambiguous sales conservatively consume the most expensive eligible copies',()=>{
 assert.deepEqual(r.resaleQuote(lots([buy(50,2),buy(100,2),sold(3)])),[{quantity:1,unitPrice:25}]);
 assert.deepEqual(lots([buy(50),sold(1),buy(80)]),[{quantity:1,paid:80}]);
 assert.deepEqual(lots([buy(50),sold(1,{rarity:null})]),[]);
});
test('art and rarity remain distinct, owned quantity caps eligibility',()=>{
 const rows=[buy(50,3),buy(200,1,43),buy(100,1,42,'super rare')];
 assert.equal(lots(rows,1)[0].quantity,1);assert.equal(lots(rows,99,43)[0].paid,200);
 assert.equal(lots(rows,99,42,'super rare')[0].paid,100);assert.deepEqual(lots(rows,0),[]);
});
test('gold sales consume ordinary copies first; recorded diamond sale consumes actual lots FIFO',()=>{
 assert.deepEqual(r.planSale(lots([buy(50,2)]),5,3,'gold'),{diamondCopiesConsumed:0,priceDiamonds:0});
 assert.deepEqual(r.planSale(lots([buy(50,2)]),5,4,'gold'),{diamondCopiesConsumed:1,priceDiamonds:0});
 const rows=[buy(50,2),buy(80),sold(3,{resaleOriginVersion:1,currency:'gold',diamondCopiesConsumed:0}),sold(2,{resaleOriginVersion:1,currency:'diamonds',diamondCopiesConsumed:2})];
 assert.deepEqual(lots(rows),[{quantity:1,paid:80}]);
});
test('discarded unsubstantiated excess is never restored after a recorded sale',()=>{
 const rows=[buy(100,3),buy(50,2)]; const state=r.eligibleState(r.replayDiamondLots(rows),42,'rare',2);
 assert.equal(state.discarded,3);assert.deepEqual(state.lots,[{paid:50,quantity:2}]);
 rows.push(sold(1,{resaleOriginVersion:1,currency:'diamonds',diamondCopiesConsumed:1,diamondCopiesDiscarded:3}));
 assert.deepEqual(lots(rows),[{paid:50,quantity:1}]);
});
function harness(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,coins INT,diamonds INT);INSERT INTO users VALUES(1,1000,100);
 CREATE TABLE cards(id INTEGER PRIMARY KEY,name TEXT,is_in_game INT);INSERT INTO cards VALUES(42,'Monster Reborn',1);
 CREATE TABLE user_cards(user_id INT,card_id INT,rarity TEXT,quantity INT,PRIMARY KEY(user_id,card_id,rarity));INSERT INTO user_cards VALUES(1,42,'rare',5);
 CREATE TABLE decks(id INT,user_id INT);INSERT INTO decks VALUES(1,1);
 CREATE TABLE deck_cards(deck_id INT,card_id INT,quantity INT);INSERT INTO deck_cards VALUES(1,42,2);
 CREATE TABLE user_economy_log(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INT,action_type TEXT,coin_delta INT DEFAULT 0,diamond_delta INT DEFAULT 0,card_id INT,quantity INT,details TEXT);
 CREATE TABLE economy_audit_entries(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INT,event_key TEXT UNIQUE,event_type TEXT,source_log_id INT,coin_delta INT,diamond_delta INT,chip_delta INT,coins_before INT,coins_after INT,diamonds_before INT,diamonds_after INT,chips_before INT,chips_after INT,amount_cents INT,details TEXT);
 CREATE TABLE shop_purchase_requests(user_id INT,request_key TEXT,operation TEXT,request_hash TEXT,response_json TEXT,PRIMARY KEY(user_id,request_key));`);
 const ins=db.prepare('INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,card_id,quantity,details) VALUES(1,?,?,?,?,?,?)');
 for(const l of [buy(50,2)])ins.run(l.action_type,l.coin_delta,l.diamond_delta,l.card_id,l.quantity,JSON.stringify(l.details));
 let failAudit=false;const cn={async beginTransaction(){db.exec('BEGIN');},async commit(){db.exec('COMMIT');},async rollback(){db.exec('ROLLBACK');},release(){},async execute(sql,args=[]){
   if(failAudit&&sql.includes('INSERT INTO economy_audit_entries'))throw Error('audit fail');
   const st=db.prepare(sql.replace(/\bFOR UPDATE\b/g,''));if(/^\s*SELECT\b/i.test(sql))return [st.all(...args)];
   try{const x=st.run(...args);return [{affectedRows:Number(x.changes),insertId:Number(x.lastInsertRowid)}];}catch(e){if(e.errcode===1555||e.errcode===2067){e.code='ER_DUP_ENTRY';}throw e;}
 }};
 const pool={getConnection:async()=>cn};const handlers={};const router={use(){},get(){},post(p,fn){handlers[p]=fn;}};
 const load=(file,resolve)=>{const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{module,require:resolve,Buffer,console,JSON,Number,Error,Date,Math,Map});return module.exports;};
 const economy=load('src/services/economy-security-016132.service.js',n=>n==='../config/database'?{pool}:require(n));
 load('src/routes/shop.routes.js',n=>n==='express'?{Router:()=>router}:n==='../config/database'?{pool}:n==='../game/shop.rules'?rules:n==='../services/card-diamond-resale.service'?r:n==='../services/economy-security-016132.service'?economy:{});
 async function sell(body,key){let out={status:200};const res={status(n){out.status=n;return this;},json(v){out.data=v;return this;},setHeader(){}};await handlers['/cards/:id/sell']({params:{id:'42'},user:{id:1},body:{rarity:'rare',...body},headers:key?{'x-idempotency-key':key}:{}},res,e=>{out.status=500;out.error=e;});return out;}
 const state=()=>({wallet:db.prepare('SELECT coins,diamonds FROM users WHERE id=1').get(),quantity:db.prepare('SELECT quantity FROM user_cards WHERE user_id=1').get()?.quantity,logs:db.prepare('SELECT COUNT(*) n FROM user_economy_log').get().n,audits:db.prepare('SELECT COUNT(*) n FROM economy_audit_entries').get().n});
 return {db,sell,state,fail:()=>{failAudit=true;}};
}
test('real sale handler credits diamonds, consumes one eligible lot, and records audit',async()=>{
 const h=harness();const result=await h.sell({currency:'diamonds',quantity:1,expectedDiamonds:25});assert.equal(result.status,200);assert.equal(result.data.priceDiamonds,25);assert.equal(h.state().wallet.diamonds,125);assert.equal(h.state().quantity,4);assert.equal(h.state().audits,1);
 const bad=await h.sell({currency:'diamonds',quantity:2,expectedDiamonds:50});assert.equal(bad.status,400);assert.equal(h.state().wallet.diamonds,125);h.db.close();
});
test('real handler blocks wrong quote and deck violation before debit or credit',async()=>{
 const h=harness();const before=h.state();assert.equal((await h.sell({currency:'diamonds',quantity:1,expectedDiamonds:999})).status,409);assert.equal((await h.sell({currency:'gold',quantity:4})).status,400);assert.deepEqual(h.state(),before);h.db.close();
});
test('real handler rolls back inventory, balance and log if audit fails',async()=>{
 const h=harness();const before=h.state();h.fail();assert.equal((await h.sell({currency:'diamonds',quantity:1,expectedDiamonds:25})).status,500);assert.deepEqual(h.state(),before);h.db.close();
});
test('real handler preserves diamond eligibility on gold sale and replays idempotent receipt once',async()=>{
 const h=harness();const key='abcdef0123456789abcdef0123456789';assert.equal((await h.sell({currency:'gold',quantity:1})).status,200);assert.equal(h.state().wallet.coins,1800);
 const args={currency:'diamonds',quantity:2,expectedDiamonds:50};assert.equal((await h.sell(args,key)).status,200);const after=h.state();assert.equal(after.wallet.diamonds,150);assert.equal(after.quantity,2);assert.equal((await h.sell(args,key)).status,200);assert.deepEqual(h.state(),after);h.db.close();
});
