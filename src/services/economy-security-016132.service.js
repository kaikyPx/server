'use strict';
// MetaDuel 0.16.132 — operações idempotentes e auditoria de saldos no mesmo COMMIT.
const crypto = require('node:crypto');
const {pool} = require('../config/database');
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,100}$/;
const CREATE_PURCHASES = `CREATE TABLE IF NOT EXISTS shop_purchase_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation VARCHAR(100) NOT NULL,
 request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 response_json JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_shop_purchase_user_request (user_id,request_key),
 INDEX idx_shop_purchase_history (user_id,created_at),
 CONSTRAINT fk_shop_request_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
const CREATE_AUDIT = `CREATE TABLE IF NOT EXISTS economy_audit_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 event_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 event_type VARCHAR(48) NOT NULL,
 source_log_id BIGINT UNSIGNED NULL,
 coin_delta BIGINT NOT NULL DEFAULT 0,
 diamond_delta BIGINT NOT NULL DEFAULT 0,
 chip_delta BIGINT NOT NULL DEFAULT 0,
 coins_before BIGINT NULL, coins_after BIGINT NULL,
 diamonds_before BIGINT NULL, diamonds_after BIGINT NULL,
 chips_before BIGINT NULL, chips_after BIGINT NULL,
 amount_cents INT UNSIGNED NULL,
 details JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_economy_audit_event (event_key),
 INDEX idx_economy_audit_user (user_id,id),
 INDEX idx_economy_audit_type (event_type,created_at),
 CONSTRAINT fk_economy_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
const CREATE_MP_CHECKS = `CREATE TABLE IF NOT EXISTS diamond_payment_checks (
 order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 last_checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 last_result VARCHAR(48) NOT NULL,
 CONSTRAINT fk_diamond_check_order FOREIGN KEY (order_id) REFERENCES diamond_payment_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
let ensured = null;
function ensureEconomySecurity(db=pool) {
 if(db!==pool) return Promise.all([db.query(CREATE_PURCHASES), db.query(CREATE_AUDIT), db.query(CREATE_MP_CHECKS)]);
 if(!ensured) ensured = (async()=>{
   await pool.query(CREATE_PURCHASES);await pool.query(CREATE_AUDIT);await pool.query(CREATE_MP_CHECKS);
 })().catch(err=>{ensured=null;throw err;});
 return ensured;
}
function requestKey(req) {
 const value = req?.get?.('X-Idempotency-Key') ?? req?.headers?.['x-idempotency-key'];
 if(value==null || value==='') return null; // compatibilidade com clientes antigos.
 if(typeof value!=='string' || !KEY_PATTERN.test(value)) {
   const e = new Error('Identificador da compra inválido. Atualize a página e tente novamente.');e.status=400;throw e;
 }
 return value;
}
function fingerprint(operation,payload) {
 return crypto.createHash('sha256').update(JSON.stringify([operation,payload])).digest('hex');
}
function parseStoredResponse(raw) {
 if(raw && typeof raw==='object' && !Buffer.isBuffer(raw)) return raw;
 try {return JSON.parse(String(raw||''));}catch{return null;}
}
async function reservePurchase(cn,req,operation,payload) {
 const key=requestKey(req);
 if(!key) return {key:null,replay:null};
 const hash=fingerprint(operation,payload);
 try {
   await cn.execute(`INSERT INTO shop_purchase_requests (user_id,request_key,operation,request_hash)
    VALUES (?,?,?,?)`,[req.user.id,key,operation,hash]);
   return {key,replay:null};
 } catch(err) {
   if(err.code!=='ER_DUP_ENTRY' && err.errno!==1062) throw err;
   const [rows]=await cn.execute(`SELECT operation,request_hash,response_json
      FROM shop_purchase_requests WHERE user_id=? AND request_key=? FOR UPDATE`,[req.user.id,key]);
   const previous=rows[0];
   if(!previous || String(previous.operation)!==operation || String(previous.request_hash)!==hash) {
     const e=new Error('Este identificador já foi utilizado em outra operação.');e.status=409;throw e;
   }
   const replay=parseStoredResponse(previous.response_json);
   if(!replay || replay.ok!==true) {
     const e=new Error('A compra anterior ainda está sendo concluída. Consulte seu histórico.');e.status=409;throw e;
   }
   return {key,replay};
 }
}
async function completePurchase(cn,req,reservation,response) {
 if(!reservation?.key) return;
 const [result]=await cn.execute(`UPDATE shop_purchase_requests SET response_json=?
   WHERE user_id=? AND request_key=? AND response_json IS NULL`,
   [JSON.stringify(response),req.user.id,reservation.key]);
 if(result.affectedRows!==1) throw new Error('Não foi possível confirmar a identificação única da compra.');
}
function safeInteger(n,name) {
 if(n==null) return null;
 const val=Number(n);
 if(!Number.isSafeInteger(val)) throw new Error(`Valor de auditoria inválido: ${name}.`);
 return val;
}
async function appendAudit(cn,entry) {
 const delta=entry.delta||{}, before=entry.before||{}, after=entry.after||{};
 const values=[entry.userId,entry.eventKey,entry.eventType,entry.sourceLogId||null,
  safeInteger(delta.coins??0,'coins'),safeInteger(delta.diamonds??0,'diamonds'),safeInteger(delta.chips??0,'chips'),
  safeInteger(before.coins,'coinsBefore'),safeInteger(after.coins,'coinsAfter'),
  safeInteger(before.diamonds,'diamondsBefore'),safeInteger(after.diamonds,'diamondsAfter'),
  safeInteger(before.chips,'chipsBefore'),safeInteger(after.chips,'chipsAfter'),
  safeInteger(entry.amountCents,'amountCents'),JSON.stringify(entry.details||{})];
 if(!/^[A-Za-z0-9:_-]{5,120}$/.test(String(entry.eventKey||''))) throw Error('Referência de auditoria inválida.');
 if(String(entry.eventType||'').length>48)throw Error('Categoria de auditoria inválida.');
 for(const k of ['coins','diamonds','chips']) {
  if(before[k]!=null && after[k]!=null && Number(after[k])-Number(before[k])!==Number(delta[k]??0))
   throw Error('Auditoria recusada: divergência de saldo em '+k+'.');
 }
 try {
   await cn.execute(`INSERT INTO economy_audit_entries
     (user_id,event_key,event_type,source_log_id,coin_delta,diamond_delta,chip_delta,
     coins_before,coins_after,diamonds_before,diamonds_after,chips_before,chips_after,amount_cents,details)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,values);
 }catch(error){
   if(entry.allowExisting && (error.code==='ER_DUP_ENTRY'||error.errno===1062))return;
   throw error; // Falhas de auditoria nunca podem ser ocultadas.
 }
}
function eventKey(prefix,logId) {
 return `${prefix}:${String(logId)}`;
}
function extractHistoryItemName(row, details) {
 const raw =
  row.card_name ||
  details?.cardName ||
  details?.cosmeticName ||
  details?.itemName ||
  row.pack_name ||
  details?.packName ||
  details?.deckName ||
  details?.structureName ||
  details?.name ||
  details?.title ||
  details?.missionTitle ||
  null;
 return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}
function historyRow(row) {
 const details = parseStoredResponse(row.details);
 return {id:Number(row.id),action:String(row.action_type),coins:Number(row.coin_delta||0),
  diamonds:Number(row.diamond_delta||0),chips:Number(row.tournament_chip_delta||0),
  cardId:row.card_id==null?null:Number(row.card_id),packId:row.pack_id==null?null:Number(row.pack_id),
  quantity:Number(row.quantity||0),itemName:extractHistoryItemName(row, details),
  rarity:typeof details?.rarity==='string'?details.rarity:null,
  packQuantity:details?.packQuantity!=null?Number(details.packQuantity):null,
  createdAt:row.created_at};
}
async function playerHistory(userId,{db=pool,before,limit=25}={}) {
 const max=Math.max(1,Math.min(50,Number(limit)||25));
 const cursor=Number(before);
 if(before!=null && (!Number.isSafeInteger(cursor)||cursor<=0)) {const e=new Error('Cursor de histórico inválido.');e.status=400;throw e;}
 const [rows]=await db.execute(`SELECT l.id,l.action_type,l.coin_delta,l.diamond_delta,l.tournament_chip_delta,
   l.card_id,l.pack_id,l.quantity,l.details,l.created_at,
   c.name AS card_name,p.name AS pack_name
  FROM user_economy_log l
  LEFT JOIN cards c ON c.id=l.card_id
  LEFT JOIN card_packs p ON p.id=l.pack_id
  WHERE l.user_id=? ${before!=null?'AND l.id<?':''} ORDER BY l.id DESC LIMIT ?`,
  before!=null?[userId,cursor,max]:[userId,max]);
 return {items:rows.map(historyRow),nextCursor:rows.length===max?Number(rows.at(-1).id):null};
}
async function adminFinance({db=pool,limit=50,userId=null,before=null,status=null}={}) {
 const max=Math.min(Math.max(Number(limit)||50,1),100);
 const uid=userId==null?null:Number(userId);
 if(uid!=null && (!Number.isSafeInteger(uid)||uid<=0))throw Object.assign(Error('Jogador inválido.'),{status:400});
 const cursor=before==null?null:Number(before);
 if(cursor!=null&&(!Number.isSafeInteger(cursor)||cursor<=0))throw Object.assign(Error('Cursor inválido.'),{status:400});
 const allowed=['all','pending','approved','refunded','charged_back','review'];
 const filter=status||'all';if(!allowed.includes(filter))throw Object.assign(Error('Filtro de status inválido.'),{status:400});
 const params=[];const clauses=[];
 if(uid!=null){clauses.push('o.user_id=?');params.push(uid);}
 if(cursor!=null){clauses.push('o.id<?');params.push(cursor);}
 if(filter==='review') clauses.push('o.review_required=1');
 else if(filter!=='all') {clauses.push('o.status=?');params.push(filter);}
 const [orders]=await db.execute(`SELECT o.id,o.user_id,o.diamonds,o.amount_cents,o.status,o.credited_at,o.review_required,o.created_at,o.updated_at,
    c.last_result AS provider_check, c.last_checked_at AS provider_checked_at
  FROM diamond_payment_orders o LEFT JOIN diamond_payment_checks c ON c.order_id=o.id ${clauses.length?'WHERE '+clauses.join(' AND '):''}
  ORDER BY o.id DESC LIMIT ?`,[...params,max]);
 const [audits]=await db.execute(`SELECT id,user_id,event_type,coin_delta,diamond_delta,chip_delta,
   coins_before,coins_after,diamonds_before,diamonds_after,chips_before,chips_after,amount_cents,created_at
  FROM economy_audit_entries ${uid!=null?'WHERE user_id=?':''} ORDER BY id DESC LIMIT ?`,uid!=null?[uid,max]:[max]);
 const [[providerSummary]]=await db.execute(`SELECT COUNT(*) AS not_found
  FROM diamond_payment_checks c JOIN diamond_payment_orders o ON o.id=c.order_id
  WHERE c.last_result='not_found' ${uid!=null?'AND o.user_id=?':''}`,uid!=null?[uid]:[]);
 const [[summary]]=await db.execute(`SELECT COUNT(*) AS orders,
  COALESCE(SUM(status='approved' AND credited_at IS NOT NULL),0) AS credited_orders,
  COALESCE(SUM(CASE WHEN status='approved' AND credited_at IS NOT NULL THEN amount_cents ELSE 0 END),0) AS approved_cents,
  COALESCE(SUM(review_required=1),0) AS reviews,
  COALESCE(SUM(credited_at IS NULL AND status IN ('created','pending')),0) AS pending
  FROM diamond_payment_orders ${uid!=null?'WHERE user_id=?':''}`,uid!=null?[uid]:[]);
 return {orders:orders.map(o=>({id:Number(o.id),userId:Number(o.user_id),diamonds:Number(o.diamonds),amountCents:Number(o.amount_cents),status:o.status,credited:!!o.credited_at,review:!!o.review_required,providerCheck:o.provider_check||null,providerCheckedAt:o.provider_checked_at||null,createdAt:o.created_at,updatedAt:o.updated_at})),
  audits:audits.map(a=>({id:Number(a.id),userId:Number(a.user_id),type:a.event_type,coins:Number(a.coin_delta),diamonds:Number(a.diamond_delta),chips:Number(a.chip_delta),coinsBefore:a.coins_before,coinsAfter:a.coins_after,diamondsBefore:a.diamonds_before,diamondsAfter:a.diamonds_after,chipsBefore:a.chips_before,chipsAfter:a.chips_after,amountCents:a.amount_cents,createdAt:a.created_at})),
  summary:{orders:Number(summary.orders),credited:Number(summary.credited_orders),approvedCents:Number(summary.approved_cents),review:Number(summary.reviews),pending:Number(summary.pending),providerNotFound:Number(providerSummary?.not_found||0)},
  nextCursor:orders.length===max?Number(orders.at(-1).id):null};
}
module.exports={CREATE_PURCHASES,CREATE_AUDIT,CREATE_MP_CHECKS,ensureEconomySecurity,requestKey,fingerprint,
 reservePurchase,completePurchase,appendAudit,eventKey,playerHistory,adminFinance};
