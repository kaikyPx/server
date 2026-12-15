'use strict';
const {pool}=require('../config/database');
const {rewardCalendar}=require('../game/daily-login-rewards');
const {CADENCES,METRICS,fail,numeric,normalizeReward,parseJsonReward,brazilPeriod,missionProgress}=require('../game/mission-rules');
const {addRewardVisuals}=require('./mission-reward-visuals.service');
const {weightedPick}=require('../game/shop.rules');
const {randomInt}=require('node:crypto');
const {SALE_ENABLED_SQL,SALE_ENABLED_LOCKED_SQL}=require('./shop-single-sale.service');
const {filterBoosterEligibleCards}=require('../game/booster-banlist-policy');

function defaultLoginReward(old) {
 return {coins:old.coins||0,diamonds:old.diamonds||0,chips:0,cosmetics:[],cards:[],packSlug:old.packSlug||null,packQuantity:old.packSlug?1:0,randomCards:[]};
}
async function validateReferences(connection,reward) {
 if(reward.cosmetics.length) {
  const [rows]=await connection.query(`SELECT item_key FROM game_cosmetic_catalog WHERE item_key IN (${reward.cosmetics.map(()=>'?').join(',')})`,reward.cosmetics);
  if(rows.length!==reward.cosmetics.length)throw fail(400,'Uma ou mais chaves de cosméticos não foram encontradas no catálogo.');
 }
 if(reward.cards.length) {
  const ids=[...new Set(reward.cards.map(item=>item.cardId))];
  const [rows]=await connection.query(`SELECT id FROM cards WHERE is_in_game=1 AND id IN (${ids.map(()=>'?').join(',')})`,ids);
  if(rows.length!==ids.length)throw fail(400,'Uma ou mais cartas não estão habilitadas no jogo.');
 }
 if(reward.packSlug) {
  const [rows]=await connection.execute('SELECT id FROM card_packs WHERE slug=? AND is_active=1 LIMIT 1',[reward.packSlug]);
  if(!rows.length)throw fail(400,'O booster selecionado está indisponível.');
 }
}
async function awardResources(connection,userId,reward) {
 await validateReferences(connection,reward);
 await connection.execute('UPDATE users SET coins=coins+?,diamonds=diamonds+?,tournament_chips=tournament_chips+? WHERE id=?',
  [reward.coins,reward.diamonds,reward.chips,userId]);
 for(const key of reward.cosmetics)await connection.execute('INSERT IGNORE INTO game_cosmetic_inventory(user_id,item_key) VALUES (?,?)',[userId,key]);
 for(const card of reward.cards)await connection.execute(`INSERT INTO user_cards(user_id,card_id,rarity,quantity) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)`,
  [userId,card.cardId,card.rarity,card.quantity]);
}
async function configuredLoginCalendar(connection=pool) {
 const calendar=rewardCalendar().map(old=>({...old,...defaultLoginReward(old)}));
 const [rows]=await connection.execute('SELECT day_number,reward_json FROM game_daily_login_reward_settings ORDER BY day_number');
 for(const row of rows) {
  const day=Number(row.day_number),reward=normalizeReward(parseJsonReward(row.reward_json),{allowPack:true});
  if(day>=1&&day<=30) {
   const old=calendar[day-1];
   calendar[day-1]={...old,...reward,day,packName:reward.packSlug?(reward.packSlug===old.packSlug?old.packName:reward.packSlug):null};
  }
 }
 return calendar;
}
async function listMissions(connection=pool,{includeInactive=false}={}) {
 const [rows]=await connection.execute(`SELECT id,title,description,cadence,metric,target,reward_json,is_active,sort_order FROM game_missions ${includeInactive?'':'WHERE is_active=1'} ORDER BY FIELD(cadence,'daily','weekly','monthly'),sort_order,id`);
 return rows.map(row=>({id:Number(row.id),title:row.title,description:row.description,cadence:row.cadence,metric:row.metric,target:Number(row.target),reward:normalizeReward(parseJsonReward(row.reward_json),{allowPack:true}),active:Boolean(row.is_active),sortOrder:Number(row.sort_order)}));
}
async function progressForPeriod(connection,userId,cadence,now=new Date()) {
 const period=brazilPeriod(cadence,now);
 // FROM_UNIXTIME converte segundo o fuso da sessão MySQL; TIMESTAMP também,
 // preservando a comparação em UTC até em hosts com fuso de sistema diferente.
 const [rows]=await connection.execute(`SELECT action_type,quantity,details FROM user_economy_log
  WHERE user_id=? AND created_at>=FROM_UNIXTIME(?) AND created_at<FROM_UNIXTIME(?)
  AND action_type IN ('duel_reward','pack_opening','single_card_purchase','structure_deck_purchase','daily_login')`,
  [userId,period.startEpoch,period.endEpoch]);
 return {period,totals:missionProgress(rows)};
}
async function missionStatus(connection,userId,now=new Date()) {
 const missions=await listMissions(connection);
 const periods={};
 for(const cadence of CADENCES)periods[cadence]=await progressForPeriod(connection,userId,cadence,now);
 const [claims]=await connection.execute('SELECT mission_id,period_key FROM game_mission_claims WHERE user_id=?',[userId]);
 const claimed=new Set(claims.map(row=>`${row.mission_id}:${row.period_key}`));
 const statuses=missions.map(item=>{
  const {period,totals}=periods[item.cadence];
  const progress=Number(totals[item.metric]||0);
  const isClaimed=claimed.has(`${item.id}:${period.key}`);
  return {...item,periodKey:period.key,periodEnds:period.endDate,progress,ready:!isClaimed&&progress>=item.target,claimed:isClaimed};
 });
 return addRewardVisuals(connection,statuses);
}
async function awardMissionBooster(connection,userId,packSlug,packQuantity=1,presentation=null) {
 if (!packSlug) return [];
 if(!Number.isInteger(packQuantity)||packQuantity<1||packQuantity>10)throw fail(400,'Quantidade de boosters inválida.');
 const [packs]=await connection.execute('SELECT id,cards_per_pack,name,cover_image_url FROM card_packs WHERE slug=? AND is_active=1 LIMIT 1',[packSlug]);
 const pack=packs[0],count=Number(pack?.cards_per_pack);
 if (!pack || !Number.isInteger(count) || count<1 || count>50) throw fail(409,'O booster desta missão não está disponível para resgate.');
 if(presentation) Object.assign(presentation,{id:Number(pack.id),name:pack.name||packSlug,coverImage:pack.cover_image_url||null,cardsPerPack:count});
 const [items]=await connection.execute(`SELECT pc.card_id,pc.rarity,pc.weight,c.name,c.image_url FROM card_pack_cards pc
   JOIN cards c ON c.id=pc.card_id AND c.is_in_game=TRUE WHERE pc.pack_id=? AND pc.weight>0 AND ${SALE_ENABLED_LOCKED_SQL} FOR UPDATE`,[pack.id]);
 const eligible=filterBoosterEligibleCards(items);
 if(!eligible.length)throw fail(409,'O booster desta missão não possui cartas elegíveis.');
 const dealt=[];
 for(let n=0;n<count*packQuantity;n++){
  const chosen=weightedPick(eligible);
  await connection.execute(`INSERT INTO user_cards(user_id,card_id,rarity,quantity) VALUES(?,?,?,1)
   ON DUPLICATE KEY UPDATE quantity=quantity+1`,[userId,chosen.card_id,chosen.rarity]);
  dealt.push({cardId:Number(chosen.card_id),rarity:chosen.rarity,name:chosen.name||null,imageUrl:chosen.image_url||null});
 }
 return dealt;
}
// Sorteio uniforme entre cartas elegíveis dos packs ativos, por raridade efetiva.
// Nunca confia em IDs enviados pelo jogador e respeita cartas proibidas no booster.
async function awardRandomRarityCards(connection,userId,specs=[]) {
 const awarded=[];
 for(const spec of specs){
  const [rows]=await connection.execute(`SELECT DISTINCT pc.card_id, COALESCE(o.rarity,pc.rarity) AS rarity,c.name,c.image_url
   FROM card_pack_cards pc JOIN card_packs p ON p.id=pc.pack_id AND p.is_active=1
   JOIN cards c ON c.id=pc.card_id AND c.is_in_game=1
   LEFT JOIN card_rarity_overrides o ON o.card_id=pc.card_id
   WHERE pc.weight>0 AND ${SALE_ENABLED_SQL} AND LOWER(COALESCE(o.rarity,pc.rarity))=?`,[spec.rarity]);
  const eligible=filterBoosterEligibleCards(rows).filter(card=>String(card.rarity).toLowerCase().trim()===spec.rarity);
  if(!eligible.length)throw fail(409,`Não há cartas elegíveis de raridade ${spec.rarity} para esta recompensa.`);
  for(let i=0;i<spec.quantity;i++){
   const card=eligible[randomInt(eligible.length)];
   await connection.execute(`INSERT INTO user_cards(user_id,card_id,rarity,quantity) VALUES(?,?,?,1)
    ON DUPLICATE KEY UPDATE quantity=quantity+1`,[userId,card.card_id,spec.rarity]);
   awarded.push({cardId:Number(card.card_id),rarity:spec.rarity,name:card.name,imageUrl:card.image_url});
  }
 }
 return awarded;
}
async function claimMission(userId,missionId,now=new Date()) {
 if(!Number.isSafeInteger(Number(missionId))||Number(missionId)<1)throw fail(400,'Missão inválida.');
 const connection=await pool.getConnection();
 try {
  await connection.beginTransaction();
  const [users]=await connection.execute('SELECT id FROM users WHERE id=? FOR UPDATE',[userId]);
  if(!users.length)throw fail(404,'Conta não encontrada.');
  const [rows]=await connection.execute('SELECT id,title,cadence,metric,target,reward_json FROM game_missions WHERE id=? AND is_active=1 LIMIT 1',[Number(missionId)]);
  if(!rows.length)throw fail(404,'Missão indisponível.');
  const mission=rows[0],{period,totals}=await progressForPeriod(connection,userId,mission.cadence,now);
  const progress=Number(totals[mission.metric]||0);
  if(progress<Number(mission.target))throw fail(409,`Missão em andamento: ${progress}/${mission.target}.`);
  const [old]=await connection.execute('SELECT 1 FROM game_mission_claims WHERE user_id=? AND mission_id=? AND period_key=? LIMIT 1',
   [userId,missionId,period.key]);
  if(old.length)throw fail(409,'Esta missão já foi resgatada neste período.');
  const reward=normalizeReward(parseJsonReward(mission.reward_json),{allowPack:true});
  const packPresentation=reward.packSlug?{}:null;
  const packCards=await awardMissionBooster(connection,userId,reward.packSlug,reward.packQuantity||1,packPresentation);
  const randomCardResults=await awardRandomRarityCards(connection,userId,reward.randomCards);
  await awardResources(connection,userId,reward);
  await connection.execute(`INSERT INTO game_mission_claims(user_id,mission_id,period_key,progress_value,reward_snapshot) VALUES(?,?,?,?,?)`,
   [userId,missionId,period.key,progress,JSON.stringify(reward)]);
  await connection.execute(`INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details)
   VALUES(?,'mission_claim',?,?,?,0,?)`,[userId,reward.coins,reward.diamonds,reward.chips,JSON.stringify({missionId:Number(missionId),periodKey:period.key,reward,packCards,randomCardResults})]);
  const [[wallet]]=await connection.execute('SELECT coins,diamonds,tournament_chips FROM users WHERE id=?',[userId]);
  await connection.commit();
  return {ok:true,missionId:Number(missionId),title:mission.title,reward,packCards,randomCardResults,packPresentation,wallet:{coins:Number(wallet.coins),diamonds:Number(wallet.diamonds),tournamentChips:Number(wallet.tournament_chips)}};
 }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
function validateMission(raw) {
 const title=String(raw?.title||'').trim(),description=String(raw?.description||'').trim();
 const cadence=String(raw?.cadence||''),metric=String(raw?.metric||'');
 if(title.length<4||title.length>110||description.length>255)throw fail(400,'Título deve ter 4 a 110 caracteres; descrição até 255.');
 if(!CADENCES.includes(cadence)||!METRICS.includes(metric))throw fail(400,'Periodicidade ou objetivo inválido.');
 const target=numeric(raw.target,'meta',100000);if(target<1)throw fail(400,'Meta deve ser maior que zero.');
 const sortOrder=Number(raw.sortOrder??100);if(!Number.isSafeInteger(sortOrder)||sortOrder< -10000||sortOrder>10000)throw fail(400,'Ordem inválida.');
 return {title,description,cadence,metric,target,reward:normalizeReward(raw.reward,{allowPack:true}),sortOrder,active:raw.active!==false};
}
async function saveMission(raw,id=null) {
 const d=validateMission(raw);
 const connection=await pool.getConnection();
 try {
  await connection.beginTransaction();
  await validateReferences(connection,d.reward);
  if(id!==null){
   const [result]=await connection.execute(`UPDATE game_missions SET title=?,description=?,cadence=?,metric=?,target=?,reward_json=?,is_active=?,sort_order=? WHERE id=?`,
    [d.title,d.description,d.cadence,d.metric,d.target,JSON.stringify(d.reward),d.active?1:0,d.sortOrder,Number(id)]);
   if(!result.affectedRows)throw fail(404,'Missão não encontrada.');
  }else{
   const [result]=await connection.execute(`INSERT INTO game_missions(title,description,cadence,metric,target,reward_json,is_active,sort_order) VALUES(?,?,?,?,?,?,?,?)`,
    [d.title,d.description,d.cadence,d.metric,d.target,JSON.stringify(d.reward),d.active?1:0,d.sortOrder]);
   id=Number(result.insertId);
  }
  await connection.commit();return {id:Number(id),...d};
 }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
async function saveLoginDay(dayNumber,raw) {
 const day=Number(dayNumber);
 if(!Number.isInteger(day)||day<1||day>30)throw fail(400,'Dia de login inválido (1 a 30).');
 const reward=normalizeReward(raw,{allowPack:true});
 const connection=await pool.getConnection();
 try{await connection.beginTransaction();await validateReferences(connection,reward);
  await connection.execute(`INSERT INTO game_daily_login_reward_settings(day_number,reward_json) VALUES(?,?) ON DUPLICATE KEY UPDATE reward_json=VALUES(reward_json)`,[day,JSON.stringify(reward)]);
  await connection.commit();return {day,reward};
 }catch(error){await connection.rollback();throw error;}finally{connection.release();}
}
async function resetLoginDay(dayNumber) {
 const day=Number(dayNumber);if(!Number.isInteger(day)||day<1||day>30)throw fail(400,'Dia inválido.');
 await pool.execute('DELETE FROM game_daily_login_reward_settings WHERE day_number=?',[day]);return {day,restored:true};
}
module.exports={validateReferences,awardMissionBooster,awardRandomRarityCards,awardResources,configuredLoginCalendar,listMissions,missionStatus,claimMission,validateMission,saveMission,saveLoginDay,resetLoginDay,progressForPeriod};
