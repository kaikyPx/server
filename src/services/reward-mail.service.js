'use strict';
const {pool}=require('../config/database');
const {createHash}=require('node:crypto');
const {fail,normalizeReward,parseJsonReward}=require('../game/mission-rules');
const rewards=require('./mission-rewards.service');
const {addRewardVisuals,safeArt}=require('./mission-reward-visuals.service');
const {getStructureForPurchase,structureRewards}=require('./shop-structures.service');
const economy=require('./economy-security-016132.service');
const validId=v=>(typeof v==='number'||(typeof v==='string'&&/^\d+$/.test(v)))&&Number.isSafeInteger(Number(v))&&Number(v)>0;
function text(value,max,label,required=false){
 if(typeof value!=='string')throw fail(400,`${label} inválido.`);
 const s=value.trim();if(s.length>max||(required&&!s)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s))throw fail(400,`${label} inválido.`);return s;
}
function normalizeMail(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw fail(400,'Envio inválido.');
 const title=text(raw.title,110,'Título',true),message=text(raw.message??'',2000,'Mensagem');
 const requestKey=String(raw.requestKey||'');if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestKey))throw fail(400,'Identificador de envio inválido.');
 const all=raw.all===true;const ids=raw.userIds??[];
 if(!Array.isArray(ids)||ids.length>100||ids.some(id=>!validId(id))||(all&&ids.length)||(!all&&!ids.length))throw fail(400,'Selecione até 100 jogadores ou todos.');
 const userIds=[...new Set(ids.map(Number))].sort((a,b)=>a-b);
 if(!Array.isArray(raw.rewards??[])||(raw.rewards??[]).length>5)throw fail(400,'Limite de cinco conjuntos de recompensas por envio.');
 const items=(raw.rewards??[]).map(r=>normalizeReward(r,{allowPack:true}));
 const structures=raw.structures??[];
 if(!Array.isArray(structures)||structures.length>5||structures.some(s=>typeof s!=='string'||!/^[a-z0-9-]{3,100}$/.test(s)))throw fail(400,'Deck estrutural inválido (até cinco).');
 if(!message&&!items.length&&!structures.length)throw fail(400,'Escreva uma mensagem ou adicione uma recompensa.');
 const totals=items.reduce((a,r)=>[a[0]+r.coins,a[1]+r.diamonds,a[2]+r.chips],[0,0,0]);
 if(totals[0]>5000000||totals[1]>50000||totals[2]>20000)throw fail(400,'Limite por destinatário: 5 milhões de ouro, 50 mil diamantes e 20 mil fichas.');
 return {title,message,requestKey,all,userIds,items,structures:[...new Set(structures)]};
}
async function transaction(db,fn){const c=await db.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
async function options(db=pool){
 // Um catálogo indisponível não deve ocultar os outros nem os recursos monetários.
 const queries={
  cosmetics:'SELECT item_key,name,type FROM game_cosmetic_catalog ORDER BY type,name',
  cards:'SELECT id,name FROM cards WHERE is_in_game=1 ORDER BY name,id',
  packs:'SELECT slug,name FROM card_packs WHERE is_active=1 ORDER BY name',
  structures:'SELECT slug,name FROM shop_structure_decks WHERE is_active=1 ORDER BY name'
 };
 const keys=Object.keys(queries),results=await Promise.allSettled(keys.map(async key=>{
  const [rows]=await db.execute(queries[key]);
  return rows.map(row=>key==='cosmetics'?{key:row.item_key,name:row.name,type:row.type}:key==='cards'?{id:Number(row.id),name:row.name}:row);
 }));
 const data={cosmetics:[],cards:[],packs:[],structures:[],unavailable:[]};
 results.forEach((result,i)=>{const key=keys[i];if(result.status==='fulfilled')data[key]=result.value;else{
  data.unavailable.push(key);
  console.warn('[MAIL] Catálogo indisponível:',key,result.reason?.code||'ERROR');
 }});
 return data;
}
async function players(search,db=pool){const q=String(search||'').trim().slice(0,80);const [rows]=await db.execute('SELECT id,username FROM users WHERE CAST(id AS CHAR)=? OR LOCATE(?,username)>0 ORDER BY username,id LIMIT 50',[q,q]);return {players:rows.map(r=>({id:Number(r.id),username:r.username}))};}
async function makePayload(c,d){
 for(const r of d.items)await rewards.validateReferences(c,r);
 const visuals=await addRewardVisuals(c,d.items.map(reward=>({reward})));
 const structures=[];
 for(const slug of d.structures){const {deck,cards}=await getStructureForPurchase(c,slug);
  structures.push({slug,name:deck.name,cover:safeArt(deck.cover_image_url),cards:cards.map(r=>({cardId:Number(r.card_id),quantity:Number(r.quantity),section:r.deck_section,rarity:r.rarity||'common'})),cosmetics:structureRewards(deck)});
 }
 return {items:visuals,structures};
}
async function send(actor,raw,db=pool){
 const d=normalizeMail(raw),hash=createHash('sha256').update(JSON.stringify(d)).digest('hex');
 return transaction(db,async c=>{
  // Reservar a chave antes de consultar o catálogo; uma repetição não cria novas entregas.
  let id;
  try{const [r]=await c.execute('INSERT INTO reward_mail(actor_user_id,request_key,request_hash,title,message,payload,audience) VALUES(?,?,?,?,?,?,?)',[actor,d.requestKey,hash,d.title,d.message,'{}',d.all?'all':'selected']);id=Number(r.insertId);}
  catch(e){if(e.code!=='ER_DUP_ENTRY')throw e;const [[old]]=await c.execute('SELECT id,request_hash,recipient_count FROM reward_mail WHERE actor_user_id=? AND request_key=? FOR UPDATE',[actor,d.requestKey]);if(!old||old.request_hash!==hash)throw fail(409,'Identificador já utilizado em outro envio.');return {id:Number(old.id),count:Number(old.recipient_count),replayed:true};}
  const payload=await makePayload(c,d);
  const [result]=d.all?await c.execute('INSERT INTO reward_mail_recipients(mail_id,user_id) SELECT ?,id FROM users',[id]):await c.execute(`INSERT INTO reward_mail_recipients(mail_id,user_id) SELECT ?,id FROM users WHERE id IN (${d.userIds.map(()=>'?').join(',')})`,[id,...d.userIds]);
  const count=Number(result.affectedRows);if(!count||(!d.all&&count!==d.userIds.length))throw fail(404,'Um ou mais destinatários não existem.');
  await c.execute('UPDATE reward_mail SET payload=?,recipient_count=? WHERE id=?',[JSON.stringify(payload),count,id]);
  return {id,count,replayed:false};
 });
}
async function pending(userId,db=pool){const [[r]]=await db.execute('SELECT COUNT(*) AS total,COALESCE(MAX(mail_id),0) AS latest FROM reward_mail_recipients WHERE user_id=? AND claimed_at IS NULL',[userId]);return {pending:Number(r.total),latest:Number(r.latest)};}
function pageNumber(n){const value=Number(n||1);return Number.isSafeInteger(value)&&value>=1&&value<=100000?value:1;}
async function list(userId,rawPage,history,db=pool){const page=pageNumber(rawPage);const [rows]=await db.execute(`SELECT m.id,m.title,m.message,m.payload,m.created_at,r.claimed_at FROM reward_mail_recipients r JOIN reward_mail m ON m.id=r.mail_id WHERE r.user_id=? AND r.claimed_at IS ${history?'NOT ':''}NULL ORDER BY r.mail_id DESC LIMIT 21 OFFSET ?`,[userId,(page-1)*20]);
 return {page,hasMore:rows.length>20,messages:rows.slice(0,20).map(r=>{const p=parseJsonReward(r.payload);return {id:Number(r.id),title:r.title,message:r.message,createdAt:r.created_at,claimedAt:r.claimed_at,items:p.items,...(p.pantheonTrophy?{pantheonTrophy:p.pantheonTrophy}:{}),structures:p.structures.map(s=>({name:s.name,cover:s.cover}))};})};}
async function sent(rawPage,db=pool){const page=pageNumber(rawPage);const [rows]=await db.execute(`SELECT m.id,m.title,m.audience,m.recipient_count,m.created_at,m.actor_user_id,(SELECT COUNT(*) FROM reward_mail_recipients r WHERE r.mail_id=m.id AND r.claimed_at IS NOT NULL) AS claimed FROM reward_mail m ORDER BY m.id DESC LIMIT 21 OFFSET ?`,[(page-1)*20]);return {page,hasMore:rows.length>20,messages:rows.slice(0,20)};}
async function awardStructure(c,userId,s){
 const ids=s.cards.map(r=>r.cardId);const [available]=await c.query(`SELECT id FROM cards WHERE is_in_game=1 AND id IN (${ids.map(()=>'?').join(',')}) FOR UPDATE`,ids);
 if(available.length!==new Set(ids).size)throw fail(409,'O deck estrutural contém cartas que não estão mais liberadas.');
 const [created]=await c.execute('INSERT INTO decks(user_id,name,is_active) VALUES(?,?,FALSE)',[userId,s.name]);
 for(const card of s.cards){await c.execute('INSERT INTO user_cards(user_id,card_id,rarity,quantity) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE quantity=quantity+VALUES(quantity)',[userId,card.cardId,card.rarity,card.quantity]);await c.execute('INSERT INTO deck_cards(deck_id,card_id,quantity,deck_section) VALUES(?,?,?,?)',[created.insertId,card.cardId,card.quantity,card.section]);}
 for(const item of s.cosmetics){await c.execute("INSERT IGNORE INTO game_cosmetic_catalog(item_key,type,name,price_coins,price_diamonds,preview,image_url,is_active,sort_order) VALUES(?,?,?,0,0,'✦',?,0,1000)",[item.key,item.type,item.name,item.imageUrl]);await c.execute('INSERT IGNORE INTO game_cosmetic_inventory(user_id,item_key) VALUES(?,?)',[userId,item.key]);}
 const box=s.cosmetics.find(r=>r.type==='deckbox');if(box)await c.execute('INSERT INTO game_deck_cosmetic_equipment(deck_id,user_id,deckbox_key) VALUES(?,?,?)',[created.insertId,userId,box.key]);return {id:Number(created.insertId),name:s.name};
}
const balances=u=>({coins:Number(u.coins),diamonds:Number(u.diamonds),chips:Number(u.tournament_chips)});
async function claim(userId,mailId,db=pool){
 if(!validId(mailId))throw fail(400,'Correio inválido.');mailId=Number(mailId);
 return transaction(db,async c=>{
  const [[u]]=await c.execute('SELECT coins,diamonds,tournament_chips FROM users WHERE id=? FOR UPDATE',[userId]);if(!u)throw fail(404,'Conta não encontrada.');
  const [[r]]=await c.execute('SELECT claimed_at FROM reward_mail_recipients WHERE user_id=? AND mail_id=? FOR UPDATE',[userId,mailId]);if(!r)throw fail(404,'Correio não encontrado.');if(r.claimed_at)throw fail(409,'Correio já resgatado.');
  const [[m]]=await c.execute('SELECT payload,title FROM reward_mail WHERE id=?',[mailId]);const p=parseJsonReward(m.payload),results=[],decks=[];const delta={coins:0,diamonds:0,chips:0};
  for(const item of p.items){const reward=normalizeReward(item.reward,{allowPack:true}),packPresentation=reward.packSlug?{}:null;
   await rewards.awardResources(c,userId,reward);
   const packCards=await rewards.awardMissionBooster(c,userId,reward.packSlug,reward.packQuantity||1,packPresentation);
   const randomCardResults=await rewards.awardRandomRarityCards(c,userId,reward.randomCards);
   results.push({reward,rewardVisuals:item.rewardVisuals,packCards,randomCardResults,packPresentation});for(const k of Object.keys(delta))delta[k]+=reward[k];
  }
  for(const s of p.structures)decks.push(await awardStructure(c,userId,s));
  const before=balances(u);const [[updated]]=await c.execute('SELECT coins,diamonds,tournament_chips FROM users WHERE id=?',[userId]);const after=balances(updated);
  if(results.length||decks.length){const details={mailId,results,decks};const [log]=await c.execute("INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details) VALUES(?,'reward_mail_claim',?,?,?,0,?)",[userId,delta.coins,delta.diamonds,delta.chips,JSON.stringify(details)]);
   await economy.appendAudit(c,{userId,eventKey:economy.eventKey('MAIL',log.insertId),eventType:'reward_mail_claim',sourceLogId:log.insertId,delta,before,after,details:{mailId}});
  }
  await c.execute('UPDATE reward_mail_recipients SET claimed_at=CURRENT_TIMESTAMP WHERE user_id=? AND mail_id=?',[userId,mailId]);
  return {ok:true,title:m.title,results,decks,...(p.pantheonTrophy?{pantheonTrophy:p.pantheonTrophy}:{}),wallet:{coins:after.coins,diamonds:after.diamonds,tournamentChips:after.chips}};
 });
}
module.exports={normalizeMail,makePayload,send,claim,list,pending,sent,players,options};
