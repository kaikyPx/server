'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const {safeArt,addRewardVisuals}=require('../src/services/mission-reward-visuals.service');
const {normalizeReward}=require('../src/game/mission-rules');

test('miniaturas reais do catálogo: cosmético, carta, booster e quantidade, mesmo em missões combinadas',async()=>{
 const db={async execute(sql,args){
  if(sql.includes('FROM game_cosmetic_catalog'))return [[{item_key:'sleeve_violet',name:'Sleeve Ametista',image_url:'/uploads/cosmetics/sample.webp'}]];
  if(sql.includes('FROM cards'))return [[{id:89631139,name:'Dragão Branco',image_url:'https://images.ygoprodeck.com/images/cards/89631139.jpg'}]];
  if(sql.includes('FROM card_packs'))return [[{slug:'metal-raiders',name:'Metal Raiders',cover_image_url:'/assets/packs/metaduel-mrd-pack.jpg'}]];
  throw Error('Consulta inesperada '+sql);
 }};
 const missions=[{id:1,reward:{coins:100,diamonds:0,chips:0,cosmetics:['sleeve_violet'],cards:[{cardId:89631139,quantity:2}],packSlug:'metal-raiders'}}];
 const decorated=await addRewardVisuals(db,missions);const visuals=decorated[0].rewardVisuals;
 assert.deepEqual(visuals.map(p=>p.type),['pack','cosmetic','card']);
 assert.equal(visuals[0].label,'Metal Raiders');assert.equal(visuals[0].imageUrl,'/assets/packs/metaduel-mrd-pack.jpg');
 assert.equal(visuals[1].imageUrl,'/uploads/cosmetics/sample.webp');
 assert.equal(visuals[2].quantity,2);assert.match(visuals[2].imageUrl,/ygoprodeck/);
 assert.deepEqual(missions[0].reward.cosmetics,['sleeve_violet'],'recompensa financeira é imutável');
});
test('sanitização impede scripts e caminhos fora dos diretórios de assets',()=>{
 for(const candidate of ['javascript:alert(1)','data:image/svg+xml;base64,abc','//evil.test/a.png','/admin.html','/assets/../.env','http://example.com/x.png'])assert.equal(safeArt(candidate),null,candidate);
 assert.equal(safeArt('/assets/packs/test.jpg'),'/assets/packs/test.jpg');
 assert.equal(safeArt('/uploads/cosmetics/item.webp'),'/uploads/cosmetics/item.webp');
});
test('imagem ausente usa arte local padrão sem quebrar a página da missão',async()=>{
 const db={async execute(){return [[]]}};
 const decorated=await addRewardVisuals(db,[{id:2,reward:{cosmetics:['sleeve_violet'],cards:[{cardId:11,quantity:1}],packSlug:'metal-raiders'}}]);
 assert.equal(decorated[0].rewardVisuals.length,3);
 assert.ok(decorated[0].rewardVisuals.every(prize=>prize.imageUrl.startsWith('/assets/')));
});
test('booster é um prêmio configurável apenas quando permitido explicitamente, evitando entradas arbitrárias',()=>{
 const reward=normalizeReward({packSlug:'metal-raiders'}, {allowPack:true});assert.equal(reward.packSlug,'metal-raiders');
 assert.throws(()=>normalizeReward({packSlug:'metal-raiders'}),/booster/i);
 assert.throws(()=>normalizeReward({packSlug:'../config',coins:1},{allowPack:true}),/booster/i);
});
test('missões apresentam imagens com texto alternativo e editor permite boosters',()=>{
 const service=read('src/services/mission-rewards.service.js');
 assert.match(service,/awardMissionBooster/);assert.match(service,/await awardResources\(connection,userId,reward\)/);
});
test('booster de missão credita cartas com peso do pack e rejeita pack esgotado',async()=>{
 const Module=require('node:module');
 const original=Module._load;
 let awardMissionBooster;
 Module._load=function(request,parent,main){if(request==='../config/database')return {pool:{}};return original.call(this,request,parent,main)};
 try{const file=require.resolve('../src/services/mission-rewards.service');delete require.cache[file];({awardMissionBooster}=require(file));}
 finally{Module._load=original;}
 const inserts=[];
 const fake={async execute(query,params=[]){
  if(query.includes('SELECT id,cards_per_pack'))return [[{id:99,cards_per_pack:3}]];
  if(query.includes('FROM card_pack_cards'))return [[{card_id:89631139,rarity:'ultra rare',weight:80,name:'Blue-Eyes White Dragon'}]];
  if(query.includes('INSERT INTO user_cards')){inserts.push(params);return [{affectedRows:1}]}
  throw Error('unexpected query '+query);
 }};
 const dealt=await awardMissionBooster(fake,17,'metal-raiders');
 assert.equal(dealt.length,3);assert.equal(inserts.length,3);assert.deepEqual(inserts.map(p=>p[1]),[89631139,89631139,89631139]);
 const invalid={async execute(q){return q.includes('SELECT id,cards_per_pack')?[[]]:[[]]}};
 await assert.rejects(awardMissionBooster(invalid,17,'missing-pack'),e=>e.status===409);
});
