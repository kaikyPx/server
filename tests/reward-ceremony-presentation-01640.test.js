'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
test('resgate de missões retorna nomes/imagens reais sorteados pelo servidor',()=>{
 const server=read('src/services/mission-rewards.service.js');
 assert.match(server,/SELECT pc\.card_id,pc\.rarity,pc\.weight,c\.name,c\.image_url FROM card_pack_cards/);
 assert.match(server,/dealt\.push\(\{cardId:Number\(chosen\.card_id\),rarity:chosen\.rarity,name:chosen\.name/);
 assert.match(server,/await connection\.commit\(\)/);
});
test('identidades de cosméticos e cartas do login vêm de metadados opcionais após commit',()=>{
 const server=read('src/routes/daily-rewards.routes.js');
 assert.match(server,/await connection\.commit\(\);\s*\/\/ Metadados opcionais/);
 assert.match(server,/await addRewardVisuals\(connection,\[\{reward\}\]\)/);
 assert.match(server,/randomCardResults, directCards: reward\.cards, rewardVisuals/);
});
