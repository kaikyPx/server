'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {publicEquipment,getPublicEquipment,normalizeIds}=require('../src/game/cosmetics.appearance');
const {createGame,viewFor}=require('../src/game/duel.engine');

test('Somente cosméticos equipáveis válidos saem do servidor',()=>{
 const item=publicEquipment({deckbox_key:'deckbox_slifer',sleeve_key:'sleeve_millennium_eye',playmat_key:'playmat_dark_magician',frame_key:'frame_founder_mtd',nickname_color:'color_gold'});
 assert.deepEqual(item,{deckbox_key:'deckbox_slifer',sleeve_key:'sleeve_millennium_eye',playmat_key:'playmat_dark_magician',frame_key:'frame_founder_mtd',nickname_color:'color_gold'});
 const bad=publicEquipment({deckbox_key:'../../../etc/passwd',sleeve_key:'playmat_dark_magician',playmat_key:'sleeve_millennium_eye',frame_key:'none',nickname_color:'color_unknown'});
 for(const value of Object.values(bad))assert.equal(value,null);
});

test('Consulta de aparências pública e limitada a IDs numéricos',async()=>{
 assert.deepEqual(normalizeIds([2,2,'3',0,-1,'wat',2]),[2,3]);
 const observed=[];
 const fake={execute:async(sql,ids)=>{observed.push({sql,ids});return [[{user_id:2,sleeve_key:'sleeve_millennium_eye',deckbox_key:'deckbox_ra'}]]}};
 const data=await getPublicEquipment([2,3,3,-2],fake);
 assert.equal(data[2].sleeve_key,'sleeve_millennium_eye');
 assert.equal(data[2].deckbox_key,'deckbox_ra');
 assert.equal(data[3].deckbox_key,null);
 assert.deepEqual(observed[0].ids,[2,3]);
 assert.match(observed[0].sql,/WHERE user_id IN \(\?,\?\)/);
 assert.doesNotMatch(observed[0].sql,/inventory|coins|diamonds/i);
});

test('Os dois duelistas recebem somente equipamento público no estado individual',()=>{
 const cards=Array.from({length:40},(_,i)=>({id:i+1,name:'Test Monster',type:'Normal Monster',atk:1200,def:1000}));
 const game=createGame({duelId:99,user1:{id:21,username:'Alfa',cosmetics:{sleeve_key:'sleeve_silver',playmat_key:'playmat_temple'}},user2:{id:22,username:'Beta',cosmetics:{sleeve_key:'sleeve_violet',playmat_key:'playmat_nebula'}},deck1:cards,deck2:cards});
 const a=viewFor(game,21),b=viewFor(game,22);
 assert.equal(a.players[21].cosmetics.sleeve_key,'sleeve_silver');
 assert.equal(a.players[22].cosmetics.playmat_key,'playmat_nebula');
 assert.equal(b.players[21].cosmetics.playmat_key,'playmat_temple');
 assert.equal(b.players[22].cosmetics.sleeve_key,'sleeve_violet');
 assert.equal(a.players[22].hand.length,0,'o equipamento não revela a mão adversária');
});

test('Aparência em tempo real distribuída pelo Socket e validada na API',()=>{
 const socket=read('src/sockets/duel.socket.js');
 const route=read('src/routes/cosmetics.routes.js');
 assert.match(socket,/getPublicEquipment/);
 assert.match(socket,/io\.publishCosmeticEquipment/);
 assert.match(socket,/cosmetics:appearance-updated/);
 assert.match(route,/router\.get\('\/appearance'/);
 assert.match(route,/publishCosmeticEquipment/);
 assert.match(route,/publicEquipment/);
});


test('Toda arte padrão do catálogo de cosméticos é local e existe no pacote do frontend',()=>{
 const {DEFAULT_ART,validAsset}=require('../src/game/cosmetics.catalog');
 for(const [key,url] of Object.entries(DEFAULT_ART)){
  assert.ok(validAsset(url),`${key}: caminho fora de /assets/cosmetics`);
  assert.ok(fs.existsSync(path.join(root,'frontend/public',url)),`${key}: arte ausente ${url}`);
 }
});
