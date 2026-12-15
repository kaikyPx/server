'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const {validateConfig,activeAt,levelFor,missionPeriod,rewardFor,DURATION}=require('../src/game/battle-pass-rules');
const service=require('../src/services/battle-pass.service');
const start=Date.parse('2026-11-28T15:00:00Z')/1000;
const raw=()=>({title:'Passe dos Faraós',description:'Teste',starts:start,xpPerLevel:100,price:600,image:'/assets/home/welcome.webp',levels:Array.from({length:100},()=>({free:{coins:100},premium:{diamonds:2}})),missions:[{title:'Duelo',cadence:'daily',metric:'ranked_duels',target:1,xp:100}]});
const config=()=>validateConfig(raw());
const errStatus=status=>e=>e.status===status;
test('100 níveis, duração exata de 30 dias e níveis limitados',()=>{const p=config();assert.equal(p.ends-p.starts,30*86400);assert.equal(p.levels.length,100);assert.equal(levelFor(99,100),0);assert.equal(levelFor(100,100),1);assert.equal(levelFor(50000,100),100);assert.equal(activeAt(p,start),true);assert.equal(activeAt(p,start+DURATION),false);});
test('rejeita XP, preços, níveis, recompensas e objetivos inválidos',()=>{for(const v of [{xpPerLevel:0},{price:-1},{levels:[]},{missions:[]},{image:'javascript:alert(1)'},{starts:-1},{missions:[{title:'Hack',cadence:'daily',metric:'hack',target:1,xp:10}]}])assert.throws(()=>validateConfig({...raw(),...v}),errStatus(400));const r=raw();r.levels[0].free={coins:-1};assert.throws(()=>validateConfig(r),errStatus(400));});
test('períodos de missões excluem atividades anteriores e posteriores ao passe',()=>{const p=config(),d=new Date((start+60)*1000);for(const cadence of ['daily','weekly','monthly','pass']){const period=missionPeriod(p,{cadence},d);assert.equal(period.startEpoch,start);assert.ok(period.endEpoch<=p.ends);}const last=missionPeriod(p,{cadence:'weekly'},new Date((p.ends-1)*1000));assert.equal(last.endEpoch,p.ends);});
test('trilhas: sem premium, nível insuficiente, nível inválido e upgrade retroativo',()=>{const p=config();assert.throws(()=>rewardFor(p,{xp:100,premium:false},1,'premium'),errStatus(403));assert.throws(()=>rewardFor(p,{xp:99,premium:true},1,'free'),errStatus(409));assert.throws(()=>rewardFor(p,{xp:10000,premium:true},101,'free'),errStatus(400));assert.equal(rewardFor(p,{xp:100,premium:false},1,'free').coins,100);assert.equal(rewardFor(p,{xp:100,premium:true},1,'premium').diamonds,2);});
function fixture(){
 const s={player:null,user:{id:7,coins:100,diamonds:1000,tournament_chips:0},claims:[],missions:[],logs:[],events:[{action_type:'duel_reward',quantity:0,details:{ranked:true,outcome:'win'}}],pass:{id:1,revision:1,published:1,config_json:config()},draft:null,failAward:false};
 let backup;const c={async beginTransaction(){backup=structuredClone(s);},async commit(){backup=null;},async rollback(){Object.assign(s,backup);backup=null;},release(){},async execute(sql,params=[]){const q=sql.replace(/\s+/g,' ').toLowerCase();
 if(q.includes('from users where id=? for update'))return [[{...s.user}]];
 if(q.includes('from battle_passes where published=1 and starts_epoch<=?'))return [activeAt(s.pass.config_json,params[0])?[s.pass]:[]];
 if(q.startsWith('insert ignore into battle_pass_players')){s.player??={xp:0,premium:0};return [{affectedRows:1}];}
 if(q.includes('select xp,premium from battle_pass_players'))return [[{...s.player}]];
 if(q.startsWith('update users set diamonds=diamonds-')){s.user.diamonds-=params[0];return [{}];}
 if(q.startsWith('update battle_pass_players set premium')){s.player.premium=1;return [{}];}
 if(q.startsWith('select 1 from battle_pass_mission_claims'))return [s.missions.filter(m=>m[2]===params[2]&&m[3]===params[3])];
 if(q.startsWith('select level_number,track from battle_pass_reward_claims'))return [s.claims.map(m=>({level_number:m[2],track:m[3]}))];
 if(q.startsWith('select mission_id,period_key from battle_pass_mission_claims'))return [s.missions.map(m=>({mission_id:m[2],period_key:m[3]}))];
 if(q.startsWith('select 1 from battle_pass_reward_claims'))return [s.claims.filter(m=>m[2]===params[2]&&m[3]===params[3])];
 if(q.startsWith('select action_type'))return [s.events];
 if(q.startsWith('insert into battle_pass_mission_claims')){s.missions.push(params);return [{}];}
 if(q.startsWith('update battle_pass_players set xp')){s.player.xp+=params[0];return [{}];}
 if(q.startsWith('insert into battle_pass_reward_claims')){s.claims.push(params);return [{}];}
 if(q.startsWith('insert into user_economy_log')){s.logs.push(params);return [{}];}
 if(q.includes('from battle_pass_control'))return [[{id:1}]];
 if(q.includes('from battle_passes where id=?'))return [s.draft?[s.draft]:[]];
 if(q.includes('from battle_passes where published=1 and starts_epoch<?'))return [params[0]>start&&params[1]<start+DURATION?[s.pass]:[]];
 if(q.startsWith('insert into battle_passes')){s.draft={id:2,published:params[0],revision:1,config_json:params[3]};return [{insertId:2}];}
 if(q.startsWith('update battle_passes')){s.draft={id:2,published:params[0],revision:s.draft.revision+1,config_json:params[3]};return [{}];}
 throw new Error('SQL não simulado: '+q);
 }};
 const pool={getConnection:async()=>c,execute:c.execute.bind(c)};const now=()=>start+60;
 const mockReward={validateReferences:async()=>{},awardMissionBooster:async()=>[],awardRandomRarityCards:async()=>[],awardResources:async(_c,_id,r)=>{s.user.coins+=r.coins;s.user.diamonds+=r.diamonds;if(s.failAward)throw new Error('falha simulada');}};
 async function withRewards(fn){const old=Module._load;Module._load=function(request,...args){if(request==='./mission-rewards.service')return mockReward;return old.call(this,request,...args);};try{return await fn();}finally{Module._load=old;}}
 return {s,pool,now,withRewards};
}
test('XP verificado pelo servidor, resgate único por período e sem progresso antes da meta',async()=>{const {s,pool,now}=fixture();s.events=[];await assert.rejects(service.claimMission(7,1,1,pool,now),errStatus(409));assert.equal(s.player,null);s.events=[{action_type:'duel_reward',details:{ranked:true}}];assert.equal((await service.claimMission(7,1,1,pool,now)).xp,100);await assert.rejects(service.claimMission(7,1,1,pool,now),errStatus(409));assert.equal(s.player.xp,100);assert.equal(s.missions.length,1);});
test('compra única, insuficiência de saldo e prêmios premium retroativos',async()=>{const {s,pool,now,withRewards}=fixture();await service.claimMission(7,1,1,pool,now);await assert.rejects(service.claimReward(7,1,1,'premium',pool,now),errStatus(403));s.user.diamonds=599;await assert.rejects(service.buy(7,1,pool,now),errStatus(409));s.user.diamonds=1000;await service.buy(7,1,pool,now);assert.equal(s.user.diamonds,400);await assert.rejects(service.buy(7,1,pool,now),errStatus(409));await withRewards(()=>service.claimReward(7,1,1,'premium',pool,now));assert.equal(s.user.diamonds,402);await withRewards(()=>assert.rejects(service.claimReward(7,1,1,'premium',pool,now),errStatus(409)));assert.equal(s.user.diamonds,402);assert.equal(s.claims.length,1);});
test('falha no crédito reverte prêmio e recibo; resgate após expiração ou ID antigo bloqueado',async()=>{const {s,pool,now,withRewards}=fixture();await service.claimMission(7,1,1,pool,now);s.failAward=true;await withRewards(()=>assert.rejects(service.claimReward(7,1,1,'free',pool,now),/falha simulada/));assert.equal(s.user.coins,100);assert.equal(s.claims.length,0);s.failAward=false;await withRewards(()=>service.claimReward(7,1,1,'free',pool,now));assert.equal(s.user.coins,200);await assert.rejects(service.buy(7,1,pool,()=>start+DURATION),errStatus(409));await assert.rejects(service.buy(7,2,pool,now),errStatus(409));});
test('XP não ultrapassa nível 100',async()=>{const {s,pool,now}=fixture();s.player={xp:9999,premium:0};assert.equal((await service.claimMission(7,1,1,pool,now)).xp,1);assert.equal(s.player.xp,10000);});
test('Pegasus impede sobreposição, edição de publicado e revisão obsoleta',async()=>{const {s,pool,now,withRewards}=fixture();await withRewards(async()=>{await assert.rejects(service.saveAdmin({...raw(),starts:start+100,publish:true},pool,now),errStatus(409));const draft=await service.saveAdmin({...raw(),starts:start+DURATION,publish:false},pool,now);assert.equal(draft.published,false);await assert.rejects(service.saveAdmin({...draft,revision:0,publish:true},pool,now),errStatus(409));const published=await service.saveAdmin({...draft,publish:true},pool,now);assert.equal(published.published,true);assert.equal(s.draft.revision,2);await assert.rejects(service.saveAdmin({...published,publish:false},pool,now),errStatus(409));});});

const {normalizeAward,listClaimedAwards}=require('../src/services/battle-pass-awards.service');
const {normalizeReward}=require('../src/game/mission-rules');
const award={kind:'medal',title:'Discípulo do Obelisco',imageUrl:'/assets/trophies/trophy-gold.png'};
test('Pegasus aceita medalha como prêmio único e troféu combinado; missões comuns continuam exigindo prêmio',()=>{
 const r=raw();r.levels[0].free={award};r.levels[99].premium={coins:100,award:{...award,kind:'trophy'}};const p=validateConfig(r);
 assert.deepEqual(p.levels[0].free.award,award);assert.equal(p.levels[0].free.coins,0);assert.equal(p.levels[99].premium.coins,100);assert.equal(p.levels[99].premium.award.kind,'trophy');assert.throws(()=>normalizeReward({award}),errStatus(400));
 for(const bad of [{...award,title:''},{...award,title:'X'.repeat(101)},{...award,kind:'invalid'},{...award,imageUrl:'https://example.org/t.svg'},{...award,imageUrl:'/assets/trophies/../evil.svg'},{...award,imageUrl:'/uploads/pantheon/evil.svg'},{...award,imageUrl:'/uploads/pantheon/'+ 'a'.repeat(32)+'.html'}]){r.levels[0].free={award:bad};assert.throws(()=>validateConfig(r),errStatus(400));}
 r.levels[0].free={award,coins:-1};assert.throws(()=>validateConfig(r),errStatus(400));assert.equal(normalizeAward({...award,imageUrl:'/uploads/pantheon/'+ 'a'.repeat(32)+'.svg'}).kind,'medal');
});
test('Resgate e visual de conquista sem prêmio econômico; recibo único, premium e rollback preservados',async()=>{
 const {s,pool,now,withRewards}=fixture();const r=raw();r.levels[0].free={award};r.levels[0].premium={award:{...award,kind:'trophy'}};s.pass.config_json=validateConfig(r);s.player={xp:100,premium:0};
 const before=await service.status(7,pool,now);assert.deepEqual(before.claims,[]);assert.deepEqual(before.visuals.find(v=>v.level===1&&v.track==='free').rewardVisuals,[{type:'medal',label:award.title,imageUrl:award.imageUrl,quantity:1}]);
 await assert.rejects(service.claimReward(7,1,1,'premium',pool,now),errStatus(403));s.failAward=true;await withRewards(()=>assert.rejects(service.claimReward(7,1,1,'free',pool,now),/falha simulada/));assert.equal(s.claims.length,0);s.failAward=false;
 const result=await withRewards(()=>service.claimReward(7,1,1,'free',pool,now));assert.deepEqual(result.reward.award,award);assert.equal(s.user.coins,100);assert.equal(s.user.diamonds,1000);assert.equal(s.claims.length,1);
 await withRewards(()=>assert.rejects(service.claimReward(7,1,1,'free',pool,now),errStatus(409)));assert.deepEqual((await service.status(7,pool,now)).claims,['1:free']);
 await service.buy(7,1,pool,now);await withRewards(()=>service.claimReward(7,1,1,'premium',pool,now));assert.equal(s.claims.length,2);
});
test('Pegasus mantém conquista após salvar rascunho e publicar; passe publicado não pode ser alterado',async()=>{
 const {pool,now,withRewards}=fixture();const r=raw();r.starts=start+DURATION;r.levels[0].free={award};await withRewards(async()=>{const draft=await service.saveAdmin({...r,publish:false},pool,now);assert.deepEqual(draft.levels[0].free.award,award);const published=await service.saveAdmin({...draft,publish:true},pool,now);assert.deepEqual(published.levels[0].free.award,award);await assert.rejects(service.saveAdmin({...published,publish:false},pool,now),errStatus(409));});
});
test('Perfil lê apenas conquistas resgatadas em passes publicados e não retorna dados privados',async()=>{
 let called=0;const db={execute:async(sql,params)=>{called++;assert.deepEqual(params,[7]);assert.match(sql,/JOIN battle_pass_reward_claims/);assert.match(sql,/p.published=1/);assert.match(sql,/bp.user_id=\?/);assert.doesNotMatch(sql,/ends_epoch>|SELECT \*/);return [[{pass_id:1,level_number:1,track:'free',pass_title:'Ira do Obelisco',award:JSON.stringify(award),diamonds:1000},{pass_id:1,level_number:2,track:'premium',pass_title:'Ira do Obelisco',award:{...award,imageUrl:'javascript:alert(1)'}}]];}};
 assert.deepEqual(await listClaimedAwards(db,7),[{...award,id:'1:1:free',passTitle:'Ira do Obelisco',level:1,track:'free'}]);await assert.rejects(listClaimedAwards(db,-1),errStatus(400));assert.equal(called,1);
});
