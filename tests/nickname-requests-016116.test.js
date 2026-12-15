'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const path=require('node:path');

function fakeAuthDatabase(exists=[]) {
  const known=new Set(exists.map(n=>n.toLowerCase()));
  const calls=[];
  const connection={
    async beginTransaction(){calls.push('BEGIN')},async commit(){calls.push('COMMIT')},
    async rollback(){calls.push('ROLLBACK')},release(){calls.push('RELEASE')},
    async execute(sql,args){
      calls.push({sql,args});
      if(sql.includes('LOWER(username)=LOWER'))return [[...known].filter(n=>n===args[0].toLowerCase()).map(id=>({id}))];
      if(sql.includes('AS next_id FROM game_system_settings'))return [[]];
      if(sql.startsWith('SELECT int_value FROM game_system_settings'))return [[{int_value:1}]];
      if(sql.startsWith('SELECT setting_key,int_value'))return [[]];
      if(sql.startsWith('INSERT INTO users')){known.add(args[0].toLowerCase());return[{insertId:77}]}
      if(sql.startsWith('SELECT id, username, email'))return[[{id:77,username:args.length?'AB':'AB',email:'ab@game.test',coins:15000,rating:1000}]];
      return [{affectedRows:1}];
    }
  };
  return {calls,known,pool:{getConnection:async()=>connection,execute:(...args)=>connection.execute(...args)}};
}
function loadAuth(db) {
  const file=require.resolve('../src/routes/auth.routes.js');
  delete require.cache[file];
  const handlers=new Map();
  const router={get(path,...args){handlers.set('GET '+path,args.at(-1));},post(path,...args){handlers.set('POST '+path,args.at(-1));},patch(path,...args){handlers.set('PATCH '+path,args.at(-1));},use(){}};
  const original=Module._load;
  Module._load=function(name,parent){
    if(parent?.filename===file){
      if(name==='express')return{Router:()=>router};
      if(name==='bcryptjs')return{hash:async()=> 'hashed',compare:async()=>true};
      if(name==='../config/database')return{pool:db.pool};
      if(name==='../middleware/auth')return{requireAuth:(req,res,next)=>next(),signToken:()=> 'signed',setAuthCookie:()=>{},clearAuthCookie:()=>{}};
      if(name==='../services/starter-decks.service')return{listTemplates:async()=>[],ensureTemplates:async()=>{}};
      if(name==='../services/admin-banlist.service')return{ensureAdminBanlist:async()=>{}};
      if(name==='../services/legal-acceptance.service')return{validAcknowledgement:x=>x.legalAccepted===true,ensureSchema:async()=>{},recordAcceptance:async()=>{}};
    }
    return original.apply(this,arguments);
  };
  try{require(file)}finally{Module._load=original;delete require.cache[file]}
  return handlers;
}
function response(){return{code:200,data:null,status(n){this.code=n;return this},set(){return this},json(x){this.data=x;return this}}}
async function register(handlers,name){
  const res=response(),body={username:name,email:'test@example.com',password:'longpassword1',legalAccepted:true};
  let nextError=null;
  await handlers.get('POST /register')({body},res,e=>{nextError=e});
  return {res,nextError};
}
test('0.16.116: AB pode ser cadastrado e a conta mantém escolha inicial',async()=>{
  const db=fakeAuthDatabase();const handlers=loadAuth(db);
  const {res,nextError}=await register(handlers,'AB');
  assert.equal(nextError,null);assert.equal(res.code,201);
  assert.equal(res.data.user.username,'AB');
  assert.equal(res.data.starterChoicePending,true);
  assert.ok(db.known.has('ab'));
  assert.ok(db.calls.includes('COMMIT'));
});
test('0.16.116: ab não pode duplicar AB; cancela a transação antes de criar conta',async()=>{
  const db=fakeAuthDatabase(['AB']);const handlers=loadAuth(db);
  const {res,nextError}=await register(handlers,'ab');
  assert.equal(nextError,null);assert.equal(res.code,409);
  assert.match(res.data.error,/nickname já está em uso/);
  assert.ok(db.calls.includes('ROLLBACK'));
  assert.ok(!db.calls.some(c=>typeof c==='object'&&c.sql.startsWith('INSERT INTO users')));
});
test('0.16.116: nome A_ não é cadastrado nem consulta banco',async()=>{
  const db=fakeAuthDatabase();const handlers=loadAuth(db);
  const {res}=await register(handlers,'A_');
  assert.equal(res.code,400);
  assert.equal(db.calls.length,0);
});

test('0.16.116: troca para nickname ocupado retorna 409 sem debitar Diamantes', async()=>{
  const file=require.resolve('../src/routes/cosmetics.routes.js');
  const handlers=new Map();const calls=[];
  const router={get(){},use(){},post(p,fn){handlers.set(p,fn)},put(){}};
  const connection={beginTransaction:async()=>calls.push('BEGIN'),commit:async()=>calls.push('COMMIT'),rollback:async()=>calls.push('ROLLBACK'),release(){},
    async execute(sql,args){calls.push(sql);
      if(sql.includes('SELECT id,username,diamonds FROM users'))return [[{id:7,username:'CD',diamonds:500}]];
      if(sql.includes('SELECT id FROM users WHERE username=? AND id<>?')){assert.equal(args[0],'AB');return [[{id:9}]]}
      throw new Error('SQL inesperado '+sql);
    }
  };
  const original=Module._load;
  Module._load=function(name,parent){
    if(parent?.filename===file){
      if(name==='express')return {Router:()=>router};
      if(name==='../config/database')return {pool:{getConnection:async()=>connection,execute:connection.execute}};
      if(name==='../middleware/auth')return {requireAuth:(_req,_res,next)=>next(),signToken:()=>'',setAuthCookie:()=>{}};
      if(name==='../game/cosmetics.catalog')return {EQUIPMENT_COLUMNS:{deckbox:'deckbox_key'},listItems:async()=>[],validKey:()=>true};
      if(name==='../game/cosmetics.appearance')return {getPublicEquipment:async()=>({}),normalizeIds:()=>[],publicEquipment:()=>({})};
      if(name==='../game/nickname-economy')return {getRenamePrice:async()=>100};
    }
    return original.apply(this,arguments);
  };
  delete require.cache[file];
  try{require(file)}finally{Module._load=original;delete require.cache[file]}
  let error=null;const res=response();
  await handlers.get('/rename')({user:{id:7},body:{username:'AB'}},res,e=>error=e);
  assert.equal(error.status,409);
  assert.match(error.message,/indisponível/);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.some(c=>typeof c==='string'&&c.startsWith('UPDATE users SET username=')));
  assert.ok(!calls.includes('COMMIT'));
});
