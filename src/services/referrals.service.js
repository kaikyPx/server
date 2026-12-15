'use strict';
const crypto=require('node:crypto');
const CODE=/^[a-f0-9]{32}$/;
const RATES=Object.freeze({diamond_purchase:10,ranked_pvp:100,ranked_bot:100});
function amountFor(type,base){
 if(!Object.hasOwn(RATES,type)||!Number.isSafeInteger(base)||base<0)throw Error('Origem ou valor de comissão inválido.');
 return Math.floor(base/RATES[type]);
}
async function getOrCreateCode(db,userId){
 const [[existing]]=await db.execute('SELECT code FROM referral_codes WHERE user_id=?',[userId]);
 if(existing)return existing.code;
 const code=crypto.randomBytes(16).toString('hex');
 try{await db.execute('INSERT INTO referral_codes(user_id,code) VALUES (?,?)',[userId,code]);return code;}
 catch(e){if(e.code!=='ER_DUP_ENTRY')throw e;const [[row]]=await db.execute('SELECT code FROM referral_codes WHERE user_id=?',[userId]);if(row)return row.code;throw e;}
}
// Called only inside the new account transaction. No public endpoint may change attribution.
async function attribute(c,referredId,code){
 if(typeof code!=='string'||!CODE.test(code))throw Object.assign(Error('Link de indicação inválido.'),{status:400});
 const [[row]]=await c.execute('SELECT user_id FROM referral_codes WHERE code=?',[code]);
 if(!row||Number(row.user_id)===Number(referredId))throw Object.assign(Error('Link de indicação inválido ou indisponível.'),{status:400});
 await c.execute('INSERT INTO referral_attributions(referred_id,referrer_id) VALUES (?,?)',[referredId,row.user_id]);
}
// Caller owns the transaction and has validated the source (payment or authoritative duel).
// An immutable unique receipt makes replay harmless; a wallet failure rolls back the entire event.
async function credit(c,{referredId,type,sourceId,base}){
 const reward=amountFor(type,base);
 if(!reward)return 0;
 const key=String(sourceId);
 if(!/^[a-zA-Z0-9_-]{1,64}$/.test(key))throw Error('Identificador de comissão inválido.');
 const [[row]]=await c.execute('SELECT referrer_id FROM referral_attributions WHERE referred_id=?',[referredId]);
 if(!row||Number(row.referrer_id)===Number(referredId))return 0;
 const referrer=row.referrer_id;
 try{await c.execute('INSERT INTO referral_rewards(referred_id,referrer_id,source_type,source_id,base_amount,reward_amount) VALUES (?,?,?,?,?,?)',[referredId,referrer,type,key,base,reward]);}
 catch(e){if(e.code==='ER_DUP_ENTRY')return 0;throw e;}
 const currency=type==='diamond_purchase'?'diamonds':'coins';
 const [updated]=await c.execute(`UPDATE users SET ${currency}=${currency}+? WHERE id=?`,[reward,referrer]);
 if(updated.affectedRows!==1)throw Error('Carteira do indicador indisponível.');
 await c.execute("INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,quantity,details) VALUES (?,'referral_reward',?,?,0,?)",[referrer,currency==='coins'?reward:0,currency==='diamonds'?reward:0,JSON.stringify({sourceType:type,sourceId:key,referredId,baseAmount:base,reward})]);
 return reward;
}
async function flagRefund(c,orderId){
 await c.execute("UPDATE referral_rewards SET review_required=TRUE WHERE source_type='diamond_purchase' AND source_id=?",[String(orderId)]);
}
async function summary(db,userId){
 const [[code]]=await db.execute('SELECT code FROM referral_codes WHERE user_id=?',[userId]);
 const [[count]]=await db.execute('SELECT COUNT(*) AS total FROM referral_attributions WHERE referrer_id=?',[userId]);
 const [[totals]]=await db.execute("SELECT COALESCE(SUM(CASE WHEN source_type='diamond_purchase' THEN reward_amount ELSE 0 END),0) AS diamonds,COALESCE(SUM(CASE WHEN source_type<>'diamond_purchase' THEN reward_amount ELSE 0 END),0) AS coins FROM referral_rewards WHERE referrer_id=?",[userId]);
 const [recent]=await db.execute('SELECT id,source_type,reward_amount,review_required,created_at FROM referral_rewards WHERE referrer_id=? ORDER BY id DESC LIMIT 30',[userId]);
 return {code:code?.code??null,totalReferred:Number(count.total),diamonds:Number(totals.diamonds),coins:Number(totals.coins),recent:recent.map(r=>({id:String(r.id),type:r.source_type,amount:Number(r.reward_amount),reviewRequired:Boolean(r.review_required),createdAt:r.created_at}))};
}
module.exports={amountFor,getOrCreateCode,attribute,credit,flagRefund,summary};
