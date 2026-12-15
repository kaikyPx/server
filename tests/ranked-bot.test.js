'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const policy=require('../src/game/ranked-bot-policy'),config=require('../src/game/bot-config'),service=require('../src/services/ranked-bot.service');
test('ranked policy is opt-in, 30 seconds exactly and legacy config disabled',()=>{
 const old=config.defaults({METADUEL_CASUAL_AI:'1'}),entry={ranked:true,queuedAt:1000};assert.equal(config.validate({...old,rankedEnabled:undefined}).rankedEnabled,false);
 const on={...old,rankedEnabled:true};assert(!policy.canOffer(entry,old,31000));assert(!policy.canOffer(entry,on,30999));assert(policy.canOffer(entry,on,31000));assert(!policy.canOffer(entry,{...on,enabled:false},31000));assert(!policy.canOffer({...entry,ranked:false},on,31000));assert.throws(()=>config.validate({...on,rankedEnabled:'true'}));
});
function dbFixture({fail=false,active=7,referred=false,rating=1000}={}){
 let user={rating,coins:500,tournament_chips:3},row={user_id:11,season_id:7,status:'active'},logs=0,bonus=0,referrals=0,backup;const c={
 beginTransaction:async()=>{backup=structuredClone({user,row,logs,bonus,referrals});},commit:async()=>{},rollback:async()=>{({user,row,logs,bonus,referrals}=backup);},release(){},execute:async(sql,args)=>{
 if(sql.startsWith('SELECT referrer_id FROM referral_attributions'))return [referred?[{referrer_id:9}]:[]];
 if(sql.startsWith('INSERT INTO referral_rewards')){referrals++;return [{affectedRows:1}];}
 if(sql.startsWith('UPDATE users SET coins=coins+')){assert.equal(args[1],9);bonus+=args[0];return [{affectedRows:1}];}
 if(sql.startsWith('SELECT active_season'))return [[{active_season_id:active}]];
 if(sql.startsWith('SELECT * FROM ranked_bot'))return [[row]];
 if(sql.startsWith('SELECT rating,coins'))return [[user]];
 if(sql.startsWith('UPDATE users')){user.rating=args[0];user.coins+=args[1];return [{}];}
 if(sql.includes("SET status='abandoned'")){row.status='abandoned';return [{}];}
 if(sql.includes("SET status='finished'")){Object.assign(row,{status:'finished',won:args[0],rating_before:args[1],rating_change:args[2],coins_earned:args[3],coins_balance:args[4],chips_balance:args[5]});return [{}];}
 if(sql.startsWith('INSERT INTO user_economy_log')){if(fail)throw Error('simulated failure');logs++;return [{}];}
 throw Error(sql);
 }};return {db:{getConnection:async()=>c},state:()=>({user,row,logs,bonus,referrals})};
}
for(const won of [true,false])test(`reward ${won?'win':'loss'} is atomic and idempotent`,async()=>{const f=dbFixture();const a=await service.finish('id',11,won,123,f.db),b=await service.finish('id',11,won,123,f.db);assert.deepEqual(a,b);assert.equal(a.ratingChange,won?10:-20);assert.equal(a.coinsEarned,won?200:100);assert.equal(f.state().user.rating,won?1010:980);assert.equal(f.state().user.coins,won?700:600);assert.equal(f.state().logs,1);});
test('draw/abort no reward; wrong user or season denied',async()=>{const f=dbFixture();assert.equal(await service.finish('id',11,null,123,f.db),null);assert.equal(f.state().row.status,'abandoned');assert.equal(f.state().logs,0);const g=dbFixture({active:8});await assert.rejects(service.finish('id',11,true,123,g.db),/Temporada/);await assert.rejects(service.finish('id',22,true,123,g.db),/inválido/);assert.equal(g.state().user.rating,1000);});
test('log failure rolls back rating, coins and receipt',async()=>{const f=dbFixture({fail:true});await assert.rejects(service.finish('id',11,true,123,f.db),/simulated/);assert.equal(f.state().user.rating,1000);assert.equal(f.state().user.coins,500);assert.equal(f.state().row.status,'active');});

test('ranked bot pays referred player normally and credits referrer once for either outcome',async()=>{for(const won of [true,false]){const f=dbFixture({referred:true});await service.finish('id',11,won,123,f.db);await service.finish('id',11,won,123,f.db);assert.equal(f.state().bonus,won?2:1);assert.equal(f.state().user.coins,won?700:600);assert.equal(f.state().referrals,1);}});

test('bot loss at floor records only the effective loss; next win starts at zero',async()=>{for(const rating of [0,5,20,21]){const f=dbFixture({rating});const r=await service.finish('id',11,false,123,f.db);assert.equal(r.ratingAfter,Math.max(0,rating-20));assert.equal(r.ratingChange,-Math.min(rating,20)||0);assert.equal(f.state().row.rating_change,r.ratingChange);assert.equal(f.state().user.coins,600);assert.deepEqual(await service.finish('id',11,false,123,f.db),r);}const f=dbFixture({rating:0});assert.equal((await service.finish('id',11,true,123,f.db)).ratingAfter,10);});
