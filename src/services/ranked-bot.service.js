'use strict';
const {applyScoreDelta}=require('../game/competitive-score-floor');
const {rewards}=require('../game/ranked-bot-policy');
const {patentForRating}=require('../game/match-rewards');
const dbDefault=()=>require('../config/database').pool;
let ready=false;
// Only one PM2 process owns the in-memory engine. Abandon interrupted games on restart.
async function initialize(db=dbDefault()){
 await db.execute("UPDATE ranked_bot_matches SET status='abandoned',finished_at=UTC_TIMESTAMP() WHERE status='active'");
 ready=true;
}
async function transaction(db,fn){const c=await db.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function start({id,userId,botName},db=dbDefault()){
 if(!ready)throw Error('Ranqueada contra IA indisponível: inicialização pendente.');
 return transaction(db,async c=>{
  const seasonId=await require('./competitive-seasons-016141.service').lockActiveSeasonForDuel(c);
  await c.execute('INSERT INTO ranked_bot_matches(id,user_id,season_id,bot_name,started_at) VALUES (?,?,?,?,UTC_TIMESTAMP())',[id,userId,seasonId,botName]);
  return {id,seasonId};
 });
}
async function abandon(id,db=dbDefault()){await db.execute("UPDATE ranked_bot_matches SET status='abandoned',finished_at=UTC_TIMESTAMP() WHERE id=? AND status='active'",[id]);}
function receipt(row,duelId,receiptId){const before=Number(row.rating_before),change=Number(row.rating_change),after=before+change;return {duelId,receiptId,applied:true,ranked:true,outcome:Number(row.won)?'win':'loss',coinsEarned:Number(row.coins_earned),coinsBalance:Number(row.coins_balance),tournamentChipsEarned:0,tournamentChipsBalance:Number(row.chips_balance),ratingBefore:before,ratingAfter:after,ratingChange:change,patentBefore:patentForRating(before),patentAfter:patentForRating(after)};}
async function finish(id,userId,won,duelId,db=dbDefault()){
 return transaction(db,async c=>{
  const [[season]]=await c.execute('SELECT active_season_id FROM competitive_season_control WHERE id=1 FOR UPDATE');
  const [[row]]=await c.execute('SELECT * FROM ranked_bot_matches WHERE id=? FOR UPDATE',[id]);
  if(!row||Number(row.user_id)!==Number(userId))throw Error('Recibo da ranqueada IA inválido.');
  if(row.status==='finished')return row.won==null?null:receipt(row,duelId,id);
  if(row.status!=='active')return null;
  if(won==null){await c.execute("UPDATE ranked_bot_matches SET status='abandoned',finished_at=UTC_TIMESTAMP() WHERE id=?",[id]);return null;}
  if(Number(season?.active_season_id)!==Number(row.season_id))throw Error('Temporada do duelo IA não está ativa.');
  const [[user]]=await c.execute('SELECT rating,coins,tournament_chips FROM users WHERE id=? FOR UPDATE',[userId]);
  if(!user)throw Error('Duelista não encontrado.');
  const {ratingChange:nominalChange,coinsEarned}=rewards(won),before=Number(user.rating),after=applyScoreDelta(before,nominalChange),ratingChange=after-before;
  await c.execute('UPDATE users SET rating=?,coins=coins+? WHERE id=?',[after,coinsEarned,userId]);
  await require('./referrals.service').credit(c,{referredId:userId,type:'ranked_bot',sourceId:id,base:coinsEarned});
  const [[updated]]=await c.execute('SELECT rating,coins,tournament_chips FROM users WHERE id=?',[userId]);
  if(Number(updated.rating)!==after)throw Error('Pontuação divergente.');
  const saved={won:won?1:0,rating_before:before,rating_change:ratingChange,coins_earned:coinsEarned,coins_balance:updated.coins,chips_balance:updated.tournament_chips||0};
  await c.execute("UPDATE ranked_bot_matches SET status='finished',won=?,rating_before=?,rating_change=?,coins_earned=?,coins_balance=?,chips_balance=?,finished_at=UTC_TIMESTAMP() WHERE id=?",[...Object.values(saved),id]);
  await c.execute("INSERT INTO user_economy_log (user_id,action_type,coin_delta,tournament_chip_delta,quantity,details) VALUES (?,'duel_reward',?,0,0,?)",[userId,coinsEarned,JSON.stringify({ranked:true,ai:true,receiptId:id,outcome:won?'win':'loss',ratingBefore:before,ratingAfter:after,ratingChange,coinsEarned})]);
  return receipt(saved,duelId,id);
 });
}
module.exports={initialize,start,abandon,finish};
