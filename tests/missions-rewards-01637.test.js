'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {normalizeReward,brazilPeriod,missionProgress}=require('../src/game/mission-rules');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('missões aceitam ouro, diamantes, chips, cartas com raridade e cosméticos ao mesmo tempo',()=>{
 const reward=normalizeReward({coins:900,diamonds:4,chips:2,cosmetics:['sleeve_violet','deckbox_obsidian','sleeve_violet'],cards:[{cardId:89631139,quantity:2,rarity:'ultra rare'}]});
 assert.deepEqual(reward.cosmetics,['sleeve_violet','deckbox_obsidian']);
 assert.equal(reward.cards[0].quantity,2);assert.equal(reward.diamonds,4);assert.equal(reward.chips,2);
 assert.equal(reward.packSlug,null);
});
test('validação bloqueia valores negativos, raridades inválidas, cosméticos arbitrários e recompensas vazias',()=>{
 assert.throws(()=>normalizeReward({coins:-10}),/inválida/i);
 assert.throws(()=>normalizeReward({coins:0,diamonds:0,chips:0}),/pelo menos um/i);
 assert.throws(()=>normalizeReward({cards:[{cardId:1,quantity:1,rarity:'legendary'}]}),/raridade/i);
 assert.throws(()=>normalizeReward({cosmetics:['../admin']}),/cosmético/i);
 assert.throws(()=>normalizeReward({coins:1,packSlug:'metal-raiders'}),/booster/i);
 assert.equal(normalizeReward({packSlug:'metal-raiders'},{allowPack:true}).packSlug,'metal-raiders');
});
test('períodos usam Fortaleza e delimitam dias, semanas, meses e viradas de ano',()=>{
 const saturday=new Date('2026-11-07T23:30:00Z');
 assert.deepEqual([brazilPeriod('daily',saturday).key,brazilPeriod('weekly',saturday).key,brazilPeriod('monthly',saturday).key],
  ['2026-11-07','2026-11-02','2026-11']);
 assert.equal(brazilPeriod('weekly',new Date('2026-11-09T01:00:00Z')).key,'2026-11-02','antes da meia-noite BR ainda é domingo');
 assert.equal(brazilPeriod('weekly',new Date('2026-11-09T03:01:00Z')).key,'2026-11-09');
 assert.equal(brazilPeriod('daily',new Date('2026-11-08T02:30:00Z')).key,'2026-11-07');
 assert.equal(brazilPeriod('monthly',new Date('2027-01-01T02:00:00Z')).key,'2026-12');
 const period=brazilPeriod('daily',saturday);assert.equal(period.endEpoch-period.startEpoch,86400);
});
test('contagem reconhece logs do motor sem duplicar premiações ou inventar vitórias',()=>{
 const stats=missionProgress([
  {action_type:'duel_reward',details:JSON.stringify({outcome:'win',ranked:true})},
  {action_type:'duel_reward',details:{outcome:'loss',ranked:false}},
  {action_type:'pack_opening',quantity:3},
  {action_type:'single_card_purchase',quantity:2},
  {action_type:'daily_login'},
  {action_type:'structure_deck_purchase',quantity:40},
  {action_type:'mission_claim',coin_delta:5000}
 ]);
 assert.deepEqual(stats,{duels:2,wins:1,ranked_duels:1,ranked_wins:1,boosters:3,cards_bought:2,logins:1,shop_orders:3});
});
test('migração contém chaves de idempotência e não altera inventários anteriores',()=>{
 const sql=read('database/migrations/058_missions_reward_editor.sql');
 assert.match(sql,/PRIMARY KEY \(user_id,mission_id,period_key\)/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS game_daily_login_reward_settings/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS game_missions/);
 assert.doesNotMatch(sql,/\bDROP\s+TABLE\b|\bTRUNCATE\b|\bDELETE\s+FROM\s+users\b/i);
});
test('rotas de missões só concedem prêmio no servidor; o painel mantém proteção admin/Origin',()=>{
 const server=read('server.js');const mission=read('src/routes/missions.routes.js');const admin=read('src/routes/admin.routes.js');
 assert.match(server,/app\.use\('\/api\/missions', missionsRouter\)/);
 assert.match(mission,/router\.use\(requireAuth\)/);
 assert.match(mission,/claimMission\(req\.user\.id/);
 assert.match(admin,/isAllowedAdminWriteOrigin\(req\)/);
 assert.match(admin,/\/rewards\/missions\/\:id/);
 assert.match(admin,/\/rewards\/login\/\:day/);
});
