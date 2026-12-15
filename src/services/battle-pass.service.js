'use strict';
const {fail,missionProgress}=require('../game/mission-rules');
const {validateConfig,levelFor,missionPeriod,rewardFor,activeAt,LEVELS}=require('../game/battle-pass-rules');
const db=()=>require('../config/database').pool;
const rewards=()=>require('./mission-rewards.service');
const epoch=()=>Math.floor(Date.now()/1000);
const parse=v=>typeof v==='string'?JSON.parse(v):v;
const decode=row=>row?{...parse(row.config_json),id:Number(row.id),revision:Number(row.revision),published:Boolean(row.published)}:null;
async function transaction(pool,fn){const c=await pool.getConnection();try{await c.beginTransaction();const out=await fn(c);await c.commit();return out;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function listAdmin(pool=db()){const [rows]=await pool.execute('SELECT * FROM battle_passes ORDER BY starts_epoch DESC,id DESC');return rows.map(decode);}
async function saveAdmin(raw,pool=db(),now=epoch){
 const config=validateConfig(raw),id=Number(raw.id||0),revision=Number(raw.revision||0),publish=raw.publish===true;
 if(!Number.isSafeInteger(id)||id<0)throw fail(400,'Passe inválido.');
 return transaction(pool,async c=>{
  await c.execute('SELECT id FROM battle_pass_control WHERE id=1 FOR UPDATE');
  if(id){const [[row]]=await c.execute('SELECT * FROM battle_passes WHERE id=? FOR UPDATE',[id]);if(!row||row.published||Number(row.revision)!==revision)throw fail(409,'Passe publicado ou rascunho alterado. Recarregue.');}
  if(publish){if(config.starts<now()-60)throw fail(400,'Agende um início futuro.');const [overlap]=await c.execute('SELECT id FROM battle_passes WHERE published=1 AND starts_epoch<? AND ends_epoch>? LIMIT 1',[config.ends,config.starts]);if(overlap.length)throw fail(409,'Já existe passe publicado neste intervalo.');}
  // Validate every referenced catalogue item before saving; aggregate to avoid 200 queries.
  const all=config.levels.flatMap(l=>[l.free,l.premium]).filter(Boolean);
  await rewards().validateReferences(c,{cosmetics:[...new Set(all.flatMap(r=>r.cosmetics))],cards:all.flatMap(r=>r.cards),packSlug:null});
  for(const packSlug of new Set(all.map(r=>r.packSlug).filter(Boolean)))await rewards().validateReferences(c,{cosmetics:[],cards:[],packSlug});
  const values=[publish?1:0,config.starts,config.ends,JSON.stringify(config)];
  if(id){await c.execute('UPDATE battle_passes SET published=?,starts_epoch=?,ends_epoch=?,config_json=?,revision=revision+1 WHERE id=?',[...values,id]);return {...config,id,revision:revision+1,published:publish};}
  const [r]=await c.execute('INSERT INTO battle_passes(published,starts_epoch,ends_epoch,config_json) VALUES(?,?,?,?)',values);return {...config,id:Number(r.insertId),revision:1,published:publish};
 });
}
async function active(c,at){const [[row]]=await c.execute('SELECT * FROM battle_passes WHERE published=1 AND starts_epoch<=? AND ends_epoch>? ORDER BY starts_epoch DESC LIMIT 1',[at,at]);return decode(row);}
async function progress(c,userId,period){const [rows]=await c.execute(`SELECT action_type,quantity,details FROM user_economy_log WHERE user_id=? AND created_at>=FROM_UNIXTIME(?) AND created_at<FROM_UNIXTIME(?) AND action_type IN ('duel_reward','pack_opening','single_card_purchase','structure_deck_purchase','daily_login')`,[userId,period.startEpoch,period.endEpoch]);return missionProgress(rows);}
async function status(userId,pool=db(),now=epoch){const at=now(),pass=await active(pool,at);if(!pass){const [[next]]=await pool.execute('SELECT starts_epoch FROM battle_passes WHERE published=1 AND starts_epoch>? ORDER BY starts_epoch LIMIT 1',[at]);return {pass:null,serverNow:at,nextStart:next?Number(next.starts_epoch):null};}
 const [[player]]=await pool.execute('SELECT xp,premium FROM battle_pass_players WHERE pass_id=? AND user_id=?',[pass.id,userId]);
 const [claims]=await pool.execute('SELECT level_number,track FROM battle_pass_reward_claims WHERE pass_id=? AND user_id=?',[pass.id,userId]);
 const [missionClaims]=await pool.execute('SELECT mission_id,period_key FROM battle_pass_mission_claims WHERE pass_id=? AND user_id=?',[pass.id,userId]);
 const xp=Number(player?.xp||0),premium=Boolean(player?.premium),totals=new Map();
 const missions=[];for(const m of pass.missions){const p=missionPeriod(pass,m,new Date(at*1000));if(!totals.has(m.cadence))totals.set(m.cadence,await progress(pool,userId,p));const value=Number(totals.get(m.cadence)[m.metric]||0);const claimed=missionClaims.some(x=>Number(x.mission_id)===m.id&&x.period_key===p.key);missions.push({...m,progress:value,claimed,ready:!claimed&&value>=m.target&&xp<pass.xpPerLevel*LEVELS,periodEnds:p.endEpoch});}
 const items=pass.levels.flatMap(l=>['free','premium'].filter(t=>l[t]).map(t=>({level:l.level,track:t,reward:l[t]})));
 const visuals=(await require('./mission-reward-visuals.service').addRewardVisuals(pool,items)).map(item=>({...item,rewardVisuals:[...item.rewardVisuals,...(item.reward.award?[{type:item.reward.award.kind,label:item.reward.award.title,imageUrl:item.reward.award.imageUrl,quantity:1}]:[])]}));
 return {pass:{...pass,missions},xp,premium,level:levelFor(xp,pass.xpPerLevel),claims:claims.map(r=>`${r.level_number}:${r.track}`),visuals,serverNow:at};
}
async function withPlayer(userId,passId,pool,now,fn){return transaction(pool,async c=>{
 const [[user]]=await c.execute('SELECT id,coins,diamonds,tournament_chips FROM users WHERE id=? FOR UPDATE',[userId]);if(!user)throw fail(404,'Conta não encontrada.');
 const at=now(),pass=await active(c,at);if(!pass||pass.id!==Number(passId)||!activeAt(pass,at))throw fail(409,'Passe expirado ou alterado. Atualize a página.');
 await c.execute('INSERT IGNORE INTO battle_pass_players(pass_id,user_id) VALUES(?,?)',[pass.id,userId]);
 const [[player]]=await c.execute('SELECT xp,premium FROM battle_pass_players WHERE pass_id=? AND user_id=? FOR UPDATE',[pass.id,userId]);
 return fn(c,pass,player,user,at);
 });}
async function buy(userId,passId,pool=db(),now=epoch){return withPlayer(userId,passId,pool,now,async(c,p,pv,u)=>{
 if(pv.premium)throw fail(409,'Passe premium já adquirido.');if(Number(u.diamonds)<p.price)throw fail(409,'Diamantes insuficientes.');
 await c.execute('UPDATE users SET diamonds=diamonds-? WHERE id=?',[p.price,userId]);await c.execute('UPDATE battle_pass_players SET premium=1 WHERE pass_id=? AND user_id=?',[p.id,userId]);
 await c.execute("INSERT INTO user_economy_log(user_id,action_type,diamond_delta,quantity,details) VALUES(?,'battle_pass_purchase',?,1,?)",[userId,-p.price,JSON.stringify({passId:p.id})]);return {ok:true};
 });}
async function claimMission(userId,passId,missionId,pool=db(),now=epoch){return withPlayer(userId,passId,pool,now,async(c,p,pv,u,at)=>{
 const m=p.missions.find(m=>m.id===Number(missionId));if(!m)throw fail(404,'Missão inválida.');const period=missionPeriod(p,m,new Date(at*1000));
 const [[old]]=await c.execute('SELECT 1 FROM battle_pass_mission_claims WHERE pass_id=? AND user_id=? AND mission_id=? AND period_key=?',[p.id,userId,m.id,period.key]);if(old)throw fail(409,'Missão já resgatada.');
 const totals=await progress(c,userId,period);if(Number(totals[m.metric]||0)<m.target)throw fail(409,'Missão ainda não concluída.');
 const xp=Math.min(m.xp,p.xpPerLevel*LEVELS-Number(pv.xp));if(xp<=0)throw fail(409,'Nível máximo alcançado.');
 await c.execute('INSERT INTO battle_pass_mission_claims(pass_id,user_id,mission_id,period_key,xp) VALUES(?,?,?,?,?)',[p.id,userId,m.id,period.key,xp]);await c.execute('UPDATE battle_pass_players SET xp=xp+? WHERE pass_id=? AND user_id=?',[xp,p.id,userId]);return {ok:true,xp};
 });}
async function claimReward(userId,passId,level,track,pool=db(),now=epoch){return withPlayer(userId,passId,pool,now,async(c,p,pv)=>{
 const reward=rewardFor(p,pv,Number(level),track);const [[old]]=await c.execute('SELECT 1 FROM battle_pass_reward_claims WHERE pass_id=? AND user_id=? AND level_number=? AND track=?',[p.id,userId,Number(level),track]);if(old)throw fail(409,'Recompensa já resgatada.');
 await c.execute('INSERT INTO battle_pass_reward_claims(pass_id,user_id,level_number,track) VALUES(?,?,?,?)',[p.id,userId,Number(level),track]);
 const packPresentation=reward.packSlug?{}:null;const packCards=await rewards().awardMissionBooster(c,userId,reward.packSlug,reward.packQuantity||1,packPresentation);const randomCardResults=await rewards().awardRandomRarityCards(c,userId,reward.randomCards);await rewards().awardResources(c,userId,reward);
 await c.execute("INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details) VALUES(?,'battle_pass_reward',?,?,?,1,?)",[userId,reward.coins,reward.diamonds,reward.chips,JSON.stringify({passId:p.id,level:Number(level),track,reward,packCards,randomCardResults})]);return {ok:true,reward,packCards,randomCardResults,packPresentation};
 });}
module.exports={listAdmin,saveAdmin,status,buy,claimMission,claimReward};
