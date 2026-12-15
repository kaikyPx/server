'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const Module=require('node:module');
const root=path.resolve(__dirname,'..');
function harness(queryFn){
 const routes=new Map(), calls=[];
 const conn={beginTransaction:async()=>{calls.push('BEGIN')},commit:async()=>{calls.push('COMMIT')},rollback:async()=>{calls.push('ROLLBACK')},release:()=>{calls.push('RELEASE')},
  execute:async(sql,args)=>{calls.push({sql,args});return queryFn(sql,args)}};
 const pool={getConnection:async()=>conn,execute:conn.execute};
 const router={use:()=>{},get:(p,cb)=>routes.set('GET '+p,cb),post:(p,cb)=>routes.set('POST '+p,cb),put:(p,cb)=>routes.set('PUT '+p,cb)};
 const fakeExpress={Router:()=>router};
 const filename=path.join(root,'src/routes/cosmetics.routes.js');
 const module={exports:{}};const original=Module.createRequire(filename);
 const stub=id=>{
  if(id==='express')return fakeExpress;
  if(id==='../config/database')return{pool};
  if(id==='../middleware/auth')return{requireAuth:(req,res,next)=>next(),signToken:({id,username})=>`token-${id}-${username}`,setAuthCookie:()=>{}};
  if(id==='../game/cosmetics.catalog')return{EQUIPMENT_COLUMNS:{frame:'frame_key',playmat:'playmat_key',color:'nickname_color',deckbox:'deckbox_key',sleeve:'sleeve_key'},listItems:async()=>[],validKey:key=>/^[a-z][a-z0-9_]{2,63}$/.test(key)};
  if(id==='../game/cosmetics.appearance')return{getPublicEquipment:async()=>({}),normalizeIds:()=>[],publicEquipment:()=>({})};
  if(id==='../game/nickname-economy')return{getRenamePrice:async()=>125};
  return original(id);
 };
 const source=fs.readFileSync(filename,'utf8');
 Function('require','module',source)(stub,module);
 async function request(method,url,body={},userId=7){
  const fn=routes.get(method+' '+url);assert.ok(fn,method+' '+url);
  let result,code=200,err;
  const req={body,user:{id:userId},app:{get:()=>null}};
  const res={status:n=>{code=n;return res},setHeader:()=>res,json:data=>{result=data;return res}};
  await fn(req,res,e=>{err=e});
  if(err)return{error:err,status:err.status||500};
  return{data:result,status:code};
 }
 return{request,calls};
}
test('troca de nickname debita apenas Diamantes e registra o custo sob transação',async()=>{
 let diamonds=200;const h=harness((sql,args)=>{
  if(sql.includes('SELECT id,username,diamonds FROM users'))return[[{id:7,username:'ANTIGO',diamonds}]];
  if(sql.includes('SELECT id FROM users WHERE username='))return[[]];
  if(sql.includes('UPDATE users SET username=')){assert.equal(args[1],125);diamonds-=args[1];return[{affectedRows:1}]}
  if(sql.includes('INSERT INTO game_nickname_change_log')){assert.deepEqual(args,[7,'ANTIGO','NOVO',125]);return[{insertId:1}]}
  if(sql.includes('SELECT id,username,coins,diamonds FROM users'))return[[{id:7,username:'NOVO',coins:30000,diamonds}]];
  if(sql.includes('SELECT item_key'))return[[]];
  if(sql.includes('SELECT deckbox_key'))return[[]];
  throw new Error('SQL não previsto '+sql);
 });
 const res=await h.request('POST','/rename',{username:'NOVO'});
 assert.equal(res.status,200);assert.equal(res.data.username,'NOVO');assert.equal(res.data.state.diamonds,75);
 assert.ok(h.calls.some(c=>c==='BEGIN'));assert.ok(h.calls.some(c=>c==='COMMIT'));
 assert.ok(!h.calls.some(c=>typeof c==='object'&&/coins=coins-/.test(c.sql)));
});
test('troca sem diamantes suficientes não altera nickname, faz rollback e devolve erro',async()=>{
 const h=harness(sql=>{if(sql.includes('SELECT id,username,diamonds FROM users'))return[[{id:7,username:'ANTIGO',diamonds:20}]];throw Error('SQL inesperado: '+sql)});
 const res=await h.request('POST','/rename',{username:'NOVO'});
 assert.equal(res.status,400);assert.match(res.error.message,/Diamantes insuficientes/);
 assert.ok(h.calls.includes('ROLLBACK'));assert.ok(!h.calls.some(c=>typeof c==='object'&&c.sql.includes('UPDATE users')));
});
test('Deckbox de outro usuário e Deckbox não comprada são recusadas sob bloqueio',async()=>{
 const foreign=harness(sql=>{if(sql.includes('SELECT id FROM decks'))return[[]];throw Error('SQL inesperado '+sql)});
 const a=await foreign.request('PUT','/deckbox',{deckId:44,key:'deckbox_pharaoh'});
 assert.equal(a.status,404);assert.ok(foreign.calls.includes('ROLLBACK'));
 const missing=harness(sql=>{if(sql.includes('SELECT id FROM decks'))return[[{id:44}]];
  if(sql.includes('SELECT item_key FROM game_cosmetic_catalog'))return[[{item_key:'deckbox_pharaoh'}]];
  if(sql.includes('SELECT item_key FROM game_cosmetic_inventory'))return[[]];throw Error('SQL inesperado '+sql)});
 const b=await missing.request('PUT','/deckbox',{deckId:44,key:'deckbox_pharaoh'});
 assert.equal(b.status,403);assert.ok(missing.calls.includes('ROLLBACK'));
});
test('Deckbox escolhida fica vinculada apenas ao deck do usuário, Padrão grava NULL',async()=>{
 const rows=[];
 const h=harness((sql,args)=>{
  if(sql.includes('SELECT id FROM decks'))return[[{id:32}]];
  if(sql.includes('SELECT item_key FROM game_cosmetic_catalog'))return[[{item_key:'deckbox_pharaoh'}]];
  if(sql.includes('SELECT item_key FROM game_cosmetic_inventory'))return[[{item_key:'deckbox_pharaoh'}]];
  if(sql.includes('INSERT INTO game_deck_cosmetic_equipment')){rows.push(args);return[{affectedRows:1}]}
  throw Error('SQL inesperado '+sql);
 });
 const a=await h.request('PUT','/deckbox',{deckId:32,key:'deckbox_pharaoh'});
 const b=await h.request('PUT','/deckbox',{deckId:32,key:null});
 assert.equal(a.data.deckboxKey,'deckbox_pharaoh');assert.equal(b.data.deckboxKey,null);
 assert.deepEqual(rows,[[32,7,'deckbox_pharaoh'],[32,7,null]]);
 assert.equal(h.calls.filter(c=>c==='COMMIT').length,2);
});
