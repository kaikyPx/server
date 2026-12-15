'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const match=require('../src/game/ranked-matchmaking');
const {validatePrice,getRenamePrice,setRenamePrice}=require('../src/game/nickname-economy');
const {connectedUserIds,listOnlinePlayers,safeAvatar}=require('../src/services/chat-presence.service');
const entry=(id,ranked,rating,queuedAt=100000)=>({userId:id,ranked,rating,queuedAt});

test('Ranqueada protege Aprendiz e permite vizinhos após expansão',()=>{
 const now=150000;
 const novato=entry(1,true,700),outroNovato=entry(2,true,800),prata=entry(3,true,801),ouro=entry(4,true,2500);
 assert.equal(match.RANK_TIER_RESTRICTION_ENABLED,true);
 assert.equal(match.tierIndex(700),match.tierIndex(800));
 assert.notEqual(match.tierIndex(800),match.tierIndex(801));
 assert.equal(match.canPair(novato,outroNovato,now),true);
 assert.equal(match.canPair(novato,prata,now),true);
 assert.equal(match.canPair(novato,ouro,now),false);
 assert.equal(match.pickOpponent([prata,outroNovato],novato,now),1); // 0.16.134: rating próximo prevalece enquanto espera é semelhante
});
test('0.16.109: filas casual e ranqueada continuam separadas',()=>{
 const novo=entry(1,true,1050),prata=entry(2,true,1160),ouro=entry(3,true,2000),casual=entry(4,false,1050);
 assert.equal(match.canPair(novo,prata,100001),true);
 assert.equal(match.canPair(novo,ouro,100001),true);
 assert.equal(match.canPair(novo,casual,999999),false);
 assert.equal(match.canPair(entry(5,false,0),entry(6,false,5000),100001),true);
 assert.equal(match.canPair(novo,novo,999999),false);
 // Limites da expansão; segundo degrau é exclusivo do grupo avançado.
 assert.equal(match.allowedGap(14999),0);
 assert.equal(match.allowedGap(15000),1);
 assert.equal(match.allowedGap(59999),1);
 assert.equal(match.allowedGap(60000),2);
});
test('0.16.134: fila pondera proximidade e tempo de espera',()=>{
 const now=400000;
 const ranking=entry(8,true,1360,300000);
 assert.equal(match.pickOpponent([entry(1,true,1580,100000),entry(2,true,1400,390000)],ranking,now),0); // mais de 3 min: fila mais antiga prevalece
 assert.deepEqual((({i,j})=>({i,j}))(match.pickWaitingPair([entry(1,true,1300,100000),entry(2,true,1050,100000),entry(3,true,1002,120000)],now)),{i:1,j:2});
 assert.equal(match.canPair(entry(1,true,1350),entry(1,true,1500),now),false);
});
test('0.16.103: presença deduplica abas, ignora sockets desconectados e só expõe perfis públicos',async()=>{
 const sockets=[
  {connected:true,data:{userId:7,username:'A'}},
  {connected:true,data:{userId:7,username:'A'}},
  {connected:true,data:{userId:8,username:'B'}},
  {connected:false,data:{userId:9}},
  {connected:true,data:{userId:'oops'}}
 ];
 const io={sockets:{sockets:new Map(sockets.map((socket,i)=>[i,socket]))}};
 assert.deepEqual(connectedUserIds(io),[7,8]);
 const db={execute:async(query,params)=>{
  assert.match(query,/SELECT id,username,avatar_url FROM users WHERE id IN/);
  assert.deepEqual(params,[7,8]);
  return [[{id:8,username:'Beta',avatar_url:'/uploads/avatars/aaaa-3333.webp',email:'private@example.com'},
           {id:7,username:'Alfa',avatar_url:'https://unsafe.example/a.png'}]];
 }};
 const result=await listOnlinePlayers(io,db);
 assert.equal(result.total,2);
 assert.deepEqual(result.players.map(p=>p.username),['Alfa','Beta']);
 assert.equal(result.players[0].avatarUrl,null);
 assert.equal(result.players[1].avatarUrl,'/uploads/avatars/aaaa-3333.webp');
 assert.ok(!JSON.stringify(result).includes('private@example.com'));
 assert.equal(safeAvatar('/uploads/avatars/../../secret.png'),null);
});
test('0.16.103: nickname tem preço positivo em diamantes e configurável pelo Pegasus',async()=>{
 assert.equal(validatePrice(100),100);for(const bad of [0,-1,100001,'hi',1.4])assert.equal(validatePrice(bad),null);
 const db={execute:async(sql,params)=>{
  if(sql.startsWith('SELECT')){assert.deepEqual(params,['nickname_change_diamonds']);return [[{int_value:220}]];}
  assert.match(sql,/game_system_settings/);assert.deepEqual(params,['nickname_change_diamonds',350]);return [{affectedRows:1}];
 }};
 assert.equal(await getRenamePrice(db,true),220);
 assert.equal(await setRenamePrice(db,350),350);
 await assert.rejects(()=>setRenamePrice(db,0),/1 a 100.000/);
});
test('0.16.103: migration é aditiva, controla deckbox por deck e audita diamantes',()=>{
 const sql=read('database/migrations/064_customization_ranked_presence_016103.sql');
 for(const name of ['game_deck_cosmetic_equipment','game_system_settings','cost_diamonds'])assert.match(sql,new RegExp(name));
 assert.match(sql,/deck_id BIGINT UNSIGNED NOT NULL PRIMARY KEY/);
 assert.match(sql,/REFERENCES decks\(id\) ON DELETE CASCADE/);
 assert.doesNotMatch(sql,/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
 const route=read('src/routes/cosmetics.routes.js');
 assert.match(route,/router\.post\('\/unequip'/);
 assert.match(route,/router\.put\('\/deckbox'/);
 assert.match(route,/SELECT id FROM decks WHERE id=\? AND user_id=\? FOR UPDATE/);
 assert.match(route,/game_cosmetic_inventory WHERE user_id=\? AND item_key=\?/);
 assert.match(route,/UPDATE users SET username=\?,diamonds=diamonds-\?/);
 assert.match(route,/INSERT INTO game_nickname_change_log.*cost_diamonds/);
 assert.match(route,/await cn\.rollback/);
 const deck=read('src/routes/decks.routes.js');assert.match(deck,/deckboxCustomized/);
});
test('0.16.103: match temporizado, preço admin, chat online, UI e moldura',()=>{
 const socket=read('src/sockets/duel.socket.js');
 assert.match(socket,/pickOpponent\(queue,entry,Date\.now\(\)\)/);
 assert.match(socket,/setInterval\(\(\)=>\{void drainWaitingQueue/);
 assert.match(socket,/game_deck_cosmetic_equipment WHERE/);
 const admin=read('src/routes/admin.routes.js');assert.match(admin,/router\.put\('\/nickname-price'/);
 assert.ok(admin.indexOf('isAllowedAdminWriteOrigin')<admin.indexOf("router.put('/nickname-price'"));
 const presence=read('src/routes/social-chat.routes.js');assert.match(presence,/router\.get\('\/online'/);
});
