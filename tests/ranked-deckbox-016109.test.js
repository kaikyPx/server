'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const mm=require('../src/game/ranked-matchmaking');
const entry=(userId,ranked,rating,queuedAt)=>({userId,ranked,rating,queuedAt});

test('Pareamento progressivo: patente limita o pareamento imediato',()=>{
 assert.equal(mm.RANK_TIER_RESTRICTION_ENABLED,true);
 assert.equal(mm.canPair(entry(1,true,0,1),entry(2,true,3000,2),2),false);
 assert.equal(mm.canPair(entry(2,true,500,1),entry(3,true,2000,2),2),false);
 assert.equal(mm.canPair(entry(1,true,1000,1),entry(2,false,1000,1),900000),false);
 assert.equal(mm.canPair(entry(1,true,1000,1),entry(1,true,1000,2),900000),false);
});

test('0.16.134: ranqueado equilibra pontuação próxima e tempo de fila',()=>{
 const joining=entry(4,true,1400,300);
 const queue=[entry(1,true,3000,100),entry(2,true,1390,180),entry(3,false,1400,50)];
 assert.equal(mm.pickOpponent(queue,joining,300),1);
 const pending=[entry(1,true,100,100),entry(2,false,900,80),entry(3,true,400,120)];
 const pair=mm.pickWaitingPair(pending,300);
 assert.deepEqual([pair.i,pair.j],[0,2]);
});

test('Texto da fila reflete a expansão progressiva; torneios não mudam',()=>{
 const socket=read('src/sockets/duel.socket.js');
 assert.match(socket,/Buscando adversário ranqueado \(mesma patente primeiro; expansão progressiva com proteção aos iniciantes\)/);
 assert.match(socket,/const ranked = payload\.ranked !== false/);
 assert.match(socket,/pickOpponent\(queue,entry,Date\.now\(\)\)/);
 assert.match(socket,/pickWaitingPair\(queue,Date\.now\(\)\)/);
});

test('0.16.109: cada deck devolve chave exata e arte correspondente validada',()=>{
 const route=read('src/routes/decks.routes.js');
 assert.match(route,/c\.image_url AS deckbox_image_url/);
 assert.match(route,/LEFT JOIN game_cosmetic_catalog c ON c\.item_key=dc\.deckbox_key AND c\.type='deckbox'/);
 assert.match(route,/deckboxImageUrl:validAsset/);
 assert.match(route,/deckboxKey:deckBoxes\.get/);
});

test('0.16.109: compra, controle de propriedade e atualização de Deckbox não perdem segurança',()=>{
 const route=read('src/routes/cosmetics.routes.js');
 assert.match(route,/SELECT id FROM decks WHERE id=\? AND user_id=\? FOR UPDATE/);
 assert.match(route,/game_cosmetic_inventory WHERE user_id=\? AND item_key=\?/);
 assert.match(route,/INSERT INTO game_deck_cosmetic_equipment/);
 assert.match(route,/key===null/);
});

test('0.16.109: API /decks entrega artes exatas e independentes para decks diferentes',async()=>{
 const Module=require('node:module');
 const filename=path.join(root,'src/routes/decks.routes.js');
 const source=read('src/routes/decks.routes.js');
 const handlers=new Map();
 const router={use(){},get(route,cb){handlers.set('GET '+route,cb)},post(){},put(){},delete(){},patch(){}};
 const sqlCalls=[];
 const pool={execute:async(sql,args)=>{
  sqlCalls.push({sql,args});
  if(sql.includes('FROM decks d LEFT JOIN deck_cards'))return [[
   {id:41,name:'Blue-Eyes',is_active:1,main_count:40,extra_count:0,side_count:0,disabled_count:0},
   {id:42,name:'La Jinn',is_active:0,main_count:40,extra_count:0,side_count:0,disabled_count:0},
   {id:43,name:'Sem Deckbox',is_active:0,main_count:40,extra_count:0,side_count:0,disabled_count:0}
  ]];
  if(sql.includes("WHERE d.user_id=? AND dc.deck_section"))return [[]];
  if(sql.includes('FROM game_deck_cosmetic_equipment'))return [[
   {deck_id:41,deckbox_key:'deckbox_pharaoh',deckbox_image_url:'/assets/cosmetics/deckbox_pharaoh.png',deckbox_name:'Faraó'},
   {deck_id:42,deckbox_key:'deckbox_obsidian',deckbox_image_url:'/assets/cosmetics/deckbox_obsidian.png',deckbox_name:'Obsidiana'}
  ]];
  throw Error('SQL não prevista: '+sql);
 }};
 const req = id => {
  if(id==='express')return {Router:()=>router};
  if(id==='../config/database')return {pool};
  if(id==='../game/cosmetics.catalog')return {validAsset:src=>/^\/assets\/cosmetics\/[a-z0-9_-]+\.png$/.test(String(src||''))};
  if(id==='../game/deck-gallery.rules')return {featuredMonstersForDeck:()=>[]};
  return new Proxy({}, {get:()=>()=>{}});
 };
 const mod={exports:{}};
 Function('require','module',source)(req,mod);
 const get=handlers.get('GET /');assert.ok(get);
 let payload;
 await get({user:{id:7}},{json:data=>{payload=data}},error=>{throw error});
 assert.equal(payload.data[0].deckboxKey,'deckbox_pharaoh');
 assert.equal(payload.data[0].deckboxImageUrl,'/assets/cosmetics/deckbox_pharaoh.png');
 assert.equal(payload.data[1].deckboxKey,'deckbox_obsidian');
 assert.equal(payload.data[1].deckboxImageUrl,'/assets/cosmetics/deckbox_obsidian.png');
 assert.equal(payload.data[2].deckboxKey,null);
 assert.equal(payload.data[2].deckboxImageUrl,null);
 assert.ok(sqlCalls.every(call=>call.args.length===1 && call.args[0]===7));
});
