'use strict';
const {pool}=require('../config/database');
const {createHash}=require('node:crypto');
const {METRICS,fail,parseJsonReward}=require('../game/mission-rules');
const mail=require('./reward-mail.service');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const ranked="JSON_UNQUOTE(JSON_EXTRACT(l.details,'$.ranked')) IN ('true','1')";
const win="JSON_UNQUOTE(JSON_EXTRACT(l.details,'$.outcome'))='win'";
const filters={duels:"l.action_type='duel_reward'",wins:`l.action_type='duel_reward' AND ${win}`,ranked_duels:`l.action_type='duel_reward' AND ${ranked}`,ranked_wins:`l.action_type='duel_reward' AND ${ranked} AND ${win}`,boosters:"l.action_type='pack_opening'",cards_bought:"l.action_type='single_card_purchase'",logins:"l.action_type='daily_login'",shop_orders:"l.action_type IN ('pack_opening','single_card_purchase','structure_deck_purchase')"};
function candidateQuery(metric){
 if(!METRICS.includes(metric)||!Object.hasOwn(filters,metric))throw fail(400,'Tipo de missão inválido.');
 const amount=['boosters','cards_bought'].includes(metric)?'GREATEST(1,l.quantity)':'1';
 // Each log is authoritative and committed; the first crossing is ordered by ledger ID, not by current total.
 return `WITH progress AS (SELECT l.id AS log_id,l.user_id,SUM(${amount}) OVER (PARTITION BY l.user_id ORDER BY l.id ROWS UNBOUNDED PRECEDING) AS total FROM user_economy_log l WHERE l.id>? AND ${filters[metric]}) SELECT p.log_id,p.user_id,p.total FROM progress p JOIN users u ON u.id=p.user_id WHERE p.total>=? ORDER BY p.log_id LIMIT 1`;
}
function normalize(raw,actor){
 if(!raw||!METRICS.includes(raw.metric)||!['lifetime','future'].includes(raw.scope))throw fail(400,'Tipo ou período inválido.');
 const target=Number(raw.target);if(!Number.isSafeInteger(target)||target<1||target>10000000)throw fail(400,'Meta inválida.');
 const d=mail.normalizeMail({...raw,all:false,userIds:[actor]});
 if(!d.items.length&&!d.structures.length)throw fail(400,'Defina uma recompensa.');
 return {...d,metric:raw.metric,scope:raw.scope,target};
}
async function transaction(db,fn){const c=await db.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function create(actor,raw,db=pool){
 const d=normalize(raw,actor),digest=hash(d);
 return transaction(db,async c=>{
  const [[existing]]=await c.execute('SELECT id,request_hash FROM secret_missions WHERE actor_user_id=? AND request_key=?',[actor,d.requestKey]);
  if(existing){if(existing.request_hash!==digest)throw fail(409,'Identificador de criação já utilizado.');return {id:Number(existing.id),replayed:true};}
  const payload=await mail.makePayload(c,d);
  const [[watermark]]=d.scope==='future'?await c.execute('SELECT COALESCE(MAX(id),0) AS last_id FROM user_economy_log'):[[{last_id:0}]];
  const [r]=await c.execute('INSERT INTO secret_missions(actor_user_id,request_key,request_hash,title,message,metric,target,start_after_log_id,scope,payload) VALUES(?,?,?,?,?,?,?,?,?,?)',[actor,d.requestKey,digest,d.title,d.message,d.metric,d.target,watermark.last_id,d.scope,JSON.stringify(payload)]);
  return {id:Number(r.insertId),replayed:false};
 });
}
async function list(db=pool){const [rows]=await db.execute("SELECT s.id,s.title,s.message,s.metric,s.target,s.scope,s.status,s.winner_user_id,s.winning_log_id,s.mail_id,s.created_at,s.completed_at,s.payload,u.username AS winner_name FROM secret_missions s LEFT JOIN users u ON u.id=s.winner_user_id ORDER BY (s.status='active') DESC,s.id DESC LIMIT 200");return {missions:rows.map(({payload,...m})=>{const p=parseJsonReward(payload);return {...m,rewards:p.items.map(i=>i.reward),structures:p.structures.map(s=>s.name)};})};}
async function cancel(id,db=pool){const [r]=await db.execute("UPDATE secret_missions SET status='cancelled',completed_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'",[id]);if(!r.affectedRows)throw fail(409,'Missão não está ativa.');return {ok:true};}
async function award(id,db=pool){return transaction(db,async c=>{
 const [[m]]=await c.execute('SELECT * FROM secret_missions WHERE id=? FOR UPDATE',[id]);
 if(!m||m.status!=='active')return null;
 const [[winner]]=await c.execute(candidateQuery(m.metric),[m.start_after_log_id,m.target]);if(!winner)return null;
 // Mail and winner share the same transaction. No coins/items credited here.
 const key=`secret-mission-${m.id}`;const payload=JSON.stringify(parseJsonReward(m.payload));
 const [sent]=await c.execute('INSERT INTO reward_mail(actor_user_id,request_key,request_hash,title,message,payload,audience,recipient_count) VALUES(?,?,?,?,?,?,?,1)',[m.actor_user_id,key,hash({mission:m.id,user:winner.user_id}),m.title,m.message,payload,'selected']);
 await c.execute('INSERT INTO reward_mail_recipients(mail_id,user_id) VALUES(?,?)',[sent.insertId,winner.user_id]);
 await c.execute("UPDATE secret_missions SET status='awarded',winner_user_id=?,winning_log_id=?,mail_id=?,completed_at=CURRENT_TIMESTAMP WHERE id=?",[winner.user_id,winner.log_id,sent.insertId,id]);
 return {missionId:Number(id),userId:Number(winner.user_id),mailId:Number(sent.insertId)};
 });}
async function runOnce({db=pool,notify=()=>{},onError=e=>console.error('[SECRET MISSIONS]',e.message)}={}){
 const [rows]=await db.execute("SELECT id FROM secret_missions WHERE status='active' ORDER BY id");
 for(const row of rows){try{const result=await award(row.id,db);if(result)await notify(result);}catch(e){onError(e);}}
}
function start({db=pool,notify=()=>{},onError=e=>console.error('[SECRET MISSIONS]',e.message),interval=60000}={}){
 let running=false;const tick=async()=>{if(running)return;running=true;try{await runOnce({db,notify,onError});}catch(e){onError(e);}finally{running=false;}};
 void tick();const timer=setInterval(tick,interval);timer.unref?.();return ()=>clearInterval(timer);
}
module.exports={candidateQuery,normalize,create,list,cancel,award,runOnce,start};
