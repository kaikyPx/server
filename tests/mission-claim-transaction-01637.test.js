'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const Module=require('node:module');
function mockedService(state){
 const copy=()=>structuredClone(state);
 const connection={snapshot:null,async beginTransaction(){this.snapshot=copy()},async commit(){this.snapshot=null},async rollback(){if(this.snapshot){Object.keys(state).forEach(k=>delete state[k]);Object.assign(state,this.snapshot)}this.snapshot=null},release(){},
  async query(sql,params){
   if(/FROM game_cosmetic_catalog/i.test(sql))return [[{item_key:params[0]}]];
   if(/FROM cards WHERE/i.test(sql))return [[{id:params[0]}]];
   throw Error('SQL query não simulado: '+sql);
  },
  async execute(sql,params=[]){
   const q=sql.toLowerCase().replace(/\s+/g,' ');
   if(q.includes('from users where id=? for update'))return [[{id:17}]];
   if(q.includes('from game_missions where id=?'))return [[{id:9,title:'Missão Teste',cadence:'daily',metric:'duels',target:1,reward_json:JSON.stringify(state.reward)}]];
   if(q.includes('from user_economy_log'))return [[{action_type:'duel_reward',quantity:0,details:{outcome:'win',ranked:true}}]];
   if(q.includes('from game_mission_claims'))return [state.claim?[{mission_id:9}]:[]];
   if(q.startsWith('update users set')){state.coins+=params[0];state.diamonds+=params[1];state.chips+=params[2];return [{affectedRows:1}]}
   if(q.startsWith('insert ignore into game_cosmetic_inventory')){state.cosmetics.push(params[1]);return [{affectedRows:1}]}
   if(q.startsWith('insert into user_cards')){state.cards.push({id:params[1],quantity:params[3]});return [{affectedRows:1}]}
   if(q.startsWith('insert into game_mission_claims')){state.claim=params;return [{affectedRows:1}]}
   if(q.startsWith('insert into user_economy_log')){state.logs.push(params);return [{affectedRows:1}]}
   if(q.includes('select coins,diamonds,tournament_chips from users'))return [[{coins:state.coins,diamonds:state.diamonds,tournament_chips:state.chips}]];
   throw Error('SQL execute não simulado: '+q);
  }
 };
 const fakePool={getConnection:async()=>connection,execute:connection.execute.bind(connection)};
 const original=Module._load;
 Module._load=function(request,parent,main){if(request==='../config/database')return {pool:fakePool};return original.call(this,request,parent,main)};
 let service;
 try{const file=require.resolve('../src/services/mission-rewards.service');delete require.cache[file];service=require(file)}finally{Module._load=original}
 return service;
}
test('resgate credita todos os tipos de prêmio na mesma transação e rejeita repetição',async()=>{
 const state={coins:100,diamonds:0,chips:0,cosmetics:[],cards:[],logs:[],claim:null,
  reward:{coins:50,diamonds:3,chips:2,cosmetics:['sleeve_violet'],cards:[{cardId:89631139,quantity:1,rarity:'rare'}]}};
 const service=mockedService(state);
 const result=await service.claimMission(17,9,new Date('2026-11-07T17:00:00Z'));
 assert.deepEqual(result.wallet,{coins:150,diamonds:3,tournamentChips:2});
 assert.deepEqual(state.cosmetics,['sleeve_violet']);assert.deepEqual(state.cards,[{id:89631139,quantity:1}]);
 assert.equal(state.logs.length,1);assert.equal(state.claim[2],'2026-11-07');
 await assert.rejects(service.claimMission(17,9,new Date('2026-11-07T17:00:00Z')),e=>e.status===409);
 assert.equal(state.coins,150);assert.equal(state.logs.length,1);assert.equal(state.cards.length,1);
});
test('recompensa inválida reverte resgate inteiro, sem alterar saldo ou inventário',async()=>{
 const state={coins:100,diamonds:0,chips:0,cosmetics:[],cards:[],logs:[],claim:null,
  reward:{coins:-1,diamonds:3,chips:2}};
 const service=mockedService(state);
 await assert.rejects(service.claimMission(17,9,new Date('2026-11-07T17:00:00Z')),e=>e.status===400);
 assert.equal(state.coins,100);assert.equal(state.claim,null);assert.equal(state.logs.length,0);
});
