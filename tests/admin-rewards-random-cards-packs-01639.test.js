'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {normalizeReward}=require('../src/game/mission-rules');
const {addRewardVisuals}=require('../src/services/mission-reward-visuals.service');
const Module=require('node:module');
function service(){const old=Module._load;let mod;Module._load=function(req,parent,main){if(req==='../config/database')return{pool:{}};return old.call(this,req,parent,main)};try{const p=require.resolve('../src/services/mission-rewards.service');delete require.cache[p];mod=require(p)}finally{Module._load=old}return mod;}

test('prêmio aceita 10 boosters e cartas aleatórias de qualquer raridade preservando pack legado',()=>{
 const reward=normalizeReward({packSlug:'spell-ruler',packQuantity:4,randomCards:[{rarity:'common',quantity:3},{rarity:'ultra rare',quantity:2}],coins:100},{allowPack:true});
 assert.equal(reward.packQuantity,4);assert.deepEqual(reward.randomCards,[{rarity:'common',quantity:3},{rarity:'ultra rare',quantity:2}]);
 assert.equal(normalizeReward({packSlug:'metal-raiders'},{allowPack:true}).packQuantity,1);
 assert.equal(normalizeReward({randomCards:[{rarity:'secret rare',quantity:1}]}).packSlug,null);
});
test('bloqueia quantidade excessiva, raridade falsa, duplicação e pack não escolhido',()=>{
 const bad=[{packSlug:'spell-ruler',packQuantity:11},{packSlug:'spell-ruler',packQuantity:0},{packQuantity:2,coins:1},{randomCards:[{rarity:'legendary',quantity:1}]},{randomCards:[{rarity:'common',quantity:11}]},{randomCards:[{rarity:'common',quantity:1},{rarity:'common',quantity:2}]}];
 for(const value of bad)assert.throws(()=>normalizeReward(value,{allowPack:true}),e=>e.status===400,JSON.stringify(value));
});
test('sorteia apenas cartas da raridade elegível, exclui proibidas e registra quantidade certa',async()=>{
 const awarded=[];const conn={async execute(sql,params){
  if(sql.includes('SELECT DISTINCT'))return [[{card_id:61740673,rarity:params[0],name:'Imperial Order',image_url:null},{card_id:89631139,rarity:params[0],name:'Blue-Eyes White Dragon',image_url:'/assets/mock.jpg'}]];
  if(sql.includes('INSERT INTO user_cards')){awarded.push(params);return[{affectedRows:1}]};throw Error(sql);
 }};
 const result=await service().awardRandomRarityCards(conn,7,[{rarity:'ultra rare',quantity:3}]);
 assert.equal(result.length,3);assert.deepEqual(awarded.map(row=>row[1]),[89631139,89631139,89631139]);
 assert.ok(result.every(row=>row.rarity==='ultra rare'));
});
test('rejeita sem distribuir prêmios quando não houver carta elegível naquela raridade',async()=>{
 const conn={async execute(sql){if(sql.includes('SELECT DISTINCT'))return [[{card_id:61740673,rarity:'secret rare',name:'Imperial Order'}]];throw Error('Não deve inserir carta')}};
 await assert.rejects(service().awardRandomRarityCards(conn,7,[{rarity:'secret rare',quantity:1}]),e=>e.status===409);
});
test('quantidade de boosters multiplica as cartas sorteadas sem alterar o peso da coleção',async()=>{
 let count=0;
 const conn={async execute(sql){if(sql.includes('SELECT id,cards_per_pack'))return [[{id:8,cards_per_pack:4}]];
  if(sql.includes('FROM card_pack_cards'))return [[{card_id:89631139,rarity:'ultra rare',weight:100,name:'Blue-Eyes White Dragon'}]];
  if(sql.includes('INSERT INTO user_cards')){count++;return[{affectedRows:1}]};throw Error(sql)}};
 const cards=await service().awardMissionBooster(conn,7,'spell-ruler',3);
 assert.equal(cards.length,12);assert.equal(count,12);
});
test('galeria mostra booster com quantidade e carta misteriosa para cada raridade',async()=>{
 const db={async execute(sql){if(sql.includes('FROM card_packs'))return [[{slug:'spell-ruler',name:'Spell Ruler',cover_image_url:'/assets/packs/metaduel-spell-ruler-pack.jpg'}]];throw Error(sql)}};
 const rewards=[{id:11,reward:normalizeReward({packSlug:'spell-ruler',packQuantity:3,randomCards:[{rarity:'rare',quantity:2},{rarity:'secret rare',quantity:1}]},{allowPack:true})}];
 const [result]=await addRewardVisuals(db,rewards);
 assert.deepEqual(result.rewardVisuals.map(v=>v.type),['pack','random-card','random-card']);
 assert.equal(result.rewardVisuals[0].quantity,3);assert.equal(result.rewardVisuals[1].quantity,2);
 for(const reward of result.rewardVisuals.slice(1))assert.ok(fs.existsSync(root+'/frontend/public'+reward.imageUrl));
});
test('rotas de login e de missão registram resultado do sorteio na auditoria sem depender do cliente',()=>{
 const daily=read('src/routes/daily-rewards.routes.js'),missions=read('src/services/mission-rewards.service.js');
 assert.match(daily,/awardRandomRarityCards\(connection, userId, reward\.randomCards\)/);
 assert.match(daily,/count \* \(reward\.packQuantity \|\| 1\)/);
 assert.match(missions,/await awardRandomRarityCards\(connection,userId,reward\.randomCards\)/);
 assert.match(missions,/JSON\.stringify\(\{missionId:Number\(missionId\),periodKey:period\.key,reward,packCards,randomCardResults\}\)/);
 assert.match(daily,/await connection\.beginTransaction\(\)/);
});
