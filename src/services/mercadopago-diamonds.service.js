'use strict';
// MetaDuel 0.16.126 — recarga real de Diamantes. A UI e o redirect nunca são
// prova de pagamento: somente uma consulta autenticada à API do Mercado Pago.
const crypto = require('node:crypto');
const { pool } = require('../config/database');
const { DIAMOND_PACKAGES } = require('../game/diamond-tiers');

const MP_API = 'https://api.mercadopago.com';
const MAX_ORDERS_30_MIN = 8;
const PIX_MAX_DURATION_HOURS = 24;
let ensured = null;
const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS diamond_payment_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  external_reference VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  diamonds INT UNSIGNED NOT NULL,
  amount_cents INT UNSIGNED NOT NULL,
  preference_id VARCHAR(130) NULL,
  payment_id VARCHAR(80) NULL,
  status ENUM('created','pending','approved','rejected','cancelled','error','refunded','charged_back') NOT NULL DEFAULT 'created',
  credited_at DATETIME(3) NULL,
  review_required TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_diamond_pay_reference (external_reference),
  UNIQUE KEY uq_diamond_pay_payment (payment_id),
  INDEX idx_diamond_pay_user (user_id, created_at),
  CONSTRAINT fk_diamond_pay_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

function publicBaseUrl() {
  try {
    const base = new URL(String(process.env.PUBLIC_BASE_URL || '').trim());
    if (base.protocol !== 'https:' || !base.hostname || base.username || base.password || base.port || base.search || base.hash || base.pathname !== '/') return '';
    return base.origin;
  } catch (_err) { return ''; }
}
function configured() {
  // Nunca permitir que um token TEST credite uma carteira de produção.
  if (process.env.MERCADOPAGO_TEST_MODE==='1' && process.env.NODE_ENV==='production') return false;
  const token = String(process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
  const secret = String(process.env.MERCADOPAGO_WEBHOOK_SECRET || '').trim();
  const validToken = process.env.MERCADOPAGO_TEST_MODE==='1' ? /^TEST-[a-zA-Z0-9_-]{12,}$/.test(token) : /^APP_USR-[a-zA-Z0-9_-]{12,}$/.test(token);
  const collector=String(process.env.MERCADOPAGO_COLLECTOR_ID||'').trim();
  return Boolean(publicBaseUrl() && validToken && secret.length>=24 && (!collector || /^[1-9][0-9]{0,18}$/.test(collector)));
}
function assertConfigured() {
  if (!configured()) { const e = new Error('Recarga indisponível. Configure as credenciais do Mercado Pago e HTTPS.'); e.status=503; throw e; }
}
async function ensurePaymentsTable(db=pool) {
  if (db !== pool) return db.query(CREATE_TABLE_SQL);
  if (!ensured) ensured = pool.query(CREATE_TABLE_SQL).catch(err => { ensured=null; throw err; });
  return ensured;
}
function packageByDiamonds(diamonds) {
  if (!Number.isSafeInteger(diamonds)) return null;
  return DIAMOND_PACKAGES.find(p => p.diamonds === diamonds) || null;
}
function makeRef() { return `MD-${crypto.randomBytes(18).toString('hex')}`; }
function paymentIdValid(id) { return /^[1-9][0-9]{0,19}$/.test(String(id || '')); }
function centsFromPayment(amount) {
  if (typeof amount !== 'number' && typeof amount !== 'string') return NaN;
  const n=Number(amount);
  const cents=Math.round(n*100);
  return Number.isFinite(n) && cents>0 && Number.isSafeInteger(cents) && Math.abs(n*100-cents)<1e-6 ? cents : NaN;
}
function isSafeCheckoutUrl(url) {
  try {
    const u=new URL(url);
    return u.protocol==='https:' && ['mercadopago.com.br','mercadopago.com'].some(host => u.hostname===host || u.hostname.endsWith('.'+host)) && !u.username && !u.password;
  } catch { return false; }
}
async function mercadoRequest(method,path,body,{ transport=fetch, token=process.env.MERCADOPAGO_ACCESS_TOKEN, idempotencyKey }={}) {
  assertConfigured();
  // Nunca permitir URLs fornecidas por notificação ou pelo cliente.
  if (!/^\/(?:checkout\/preferences|v1\/payments|v1\/payments\/[1-9][0-9]{0,19}|v1\/payments\/search\?external_reference=MD-[a-f0-9]{36}&limit=10)$/.test(path)) throw new Error('Endpoint de pagamento não permitido.');
  const response=await transport(`${MP_API}${path}`,{
    method,
    headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json',...(body?{'X-Idempotency-Key':idempotencyKey || crypto.randomUUID()}:{})},
    ...(body?{body:JSON.stringify(body)}:{}),
    signal:AbortSignal.timeout(12000)
  });
  // Mesmo respostas 404 sem corpo JSON precisam ser classificáveis; não são
  // evidência de estorno nem autorização para modificar a carteira do jogador.
  if (!response.ok) {
    const error = new Error(`Falha na consulta ao provedor de pagamentos (HTTP ${response.status}).`);
    error.httpStatus = Number(response.status);
    error.code = 'MERCADOPAGO_HTTP_ERROR';
    throw error;
  }
  try { return await response.json(); }
  catch { throw new Error('Resposta indisponível do provedor de pagamentos.'); }
}
function signatureFields(header) {
  const parts={};
  for(const part of String(header||'').split(',')) {
    const [key,...vals]=part.trim().split('=');
    if ((key==='ts'||key==='v1') && vals.length===1 && !parts[key]) parts[key]=vals[0];
  }
  return parts;
}
function validateSignature({ id, requestId, signature, secret=process.env.MERCADOPAGO_WEBHOOK_SECRET, now=Date.now() }) {
  if (!paymentIdValid(id) || typeof requestId!=='string' || requestId.length<6 || requestId.length>150 || !/^[\w-]+$/.test(requestId)) return false;
  if (!secret || secret.length<24) return false;
  const {ts,v1}=signatureFields(signature);
  // O Mercado Pago envia ts em segundos Unix (10 digitos) e, em algumas
  // integracoes, em milissegundos (13). O formato anterior rejeitava TODOS
  // os Webhooks autenticos com timestamp em segundos.
  if (!/^(?:\d{10}|\d{13})$/.test(String(ts||'')) || !/^[a-f0-9]{64}$/i.test(String(v1||''))) return false;
  const timestampMs = String(ts).length === 10 ? Number(ts)*1000 : Number(ts);
  if (!Number.isSafeInteger(timestampMs) || Math.abs(now-timestampMs)>15*60*1000) return false;
  const message=`id:${String(id).toLowerCase()};request-id:${requestId};ts:${ts};`;
  const expected=crypto.createHmac('sha256',secret).update(message).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(v1,'hex'));
}
function paymentMatchesOrder(payment,order) {
  if (!payment || !paymentIdValid(payment.id)) return false;
  if (String(payment.external_reference||'')!==String(order.external_reference)) return false;
  if (payment.currency_id!=='BRL' || centsFromPayment(payment.transaction_amount)!==Number(order.amount_cents)) return false;
  if (Number(order.diamonds)!==Number(packageByDiamonds(Number(order.diamonds))?.diamonds)) return false;
  if (Number(order.amount_cents)!==Number(packageByDiamonds(Number(order.diamonds))?.priceBrl)*100) return false;
  if (process.env.MERCADOPAGO_TEST_MODE==='1') {
    // Em sandbox aceitamos operações de teste somente com credencial TEST.
    if (!String(process.env.MERCADOPAGO_ACCESS_TOKEN||'').startsWith('TEST-')) return false;
  } else if (payment.live_mode!==true) return false;
  const collector=String(process.env.MERCADOPAGO_COLLECTOR_ID||'').trim();
  if (collector && String(payment.collector_id)!==collector) return false;
  // Na Payments API, preference_id pode estar ausente. Quando presente,
  // nunca aceitamos divergencia. Quando omitido, a referencia aleatoria
  // unica (144 bits), valor, moeda, modo e collector (se configurado)
  // continuam obrigatorios e a operacao permanece idempotente no MySQL.
  if (order.preference_id && payment.preference_id!=null && String(payment.preference_id)!=='' && String(payment.preference_id)!==String(order.preference_id)) return false;
  // Ordens Pix não possuem preferência de Checkout Pro: não permitir crédito
  // com pagamento de outro meio para a mesma referência.
  if (!order.preference_id && String(payment.payment_method_id||'')!=='pix') return false;
  return true;
}
function safeOrder(row) {
  return {id:Number(row.id),diamonds:Number(row.diamonds),priceBrl:Number(row.amount_cents)/100,status:String(row.status),credited:!!row.credited_at,needsReview:!!row.review_required,method:row.payment_id&&!row.preference_id?'pix':'checkout',createdAt:row.created_at};
}

async function createCheckout(userId, diamonds,{db=pool,request=mercadoRequest}={}) {
  assertConfigured();
  const tier=packageByDiamonds(diamonds);
  if (!tier) { const err=new Error('Pacote de Diamantes inválido.'); err.status=400; throw err; }
  await ensurePaymentsTable(db);
  const [counts]=await db.execute(`SELECT COUNT(*) AS count FROM diamond_payment_orders
    WHERE user_id=? AND created_at > NOW() - INTERVAL 30 MINUTE AND status IN ('created','pending')`,[userId]);
  if (Number(counts[0]?.count||0)>=MAX_ORDERS_30_MIN) { const e=new Error('Muitas tentativas de pagamento. Aguarde antes de tentar novamente.');e.status=429;throw e; }
  const reference=makeRef();
  const [result]=await db.execute(`INSERT INTO diamond_payment_orders (user_id,external_reference,diamonds,amount_cents,status) VALUES (?,?,?,?,'created')`,[userId,reference,tier.diamonds,tier.priceBrl*100]);
  const id=Number(result.insertId);
  const base=publicBaseUrl();
  try {
    const preference=await request('POST','/checkout/preferences',{
      items:[{id:`md-diamonds-${tier.diamonds}`,title:`MetaDuel — ${tier.diamonds} Diamantes`,description:'Crédito digital na conta MetaDuel',quantity:1,currency_id:'BRL',unit_price:tier.priceBrl}],
      external_reference:reference,
      notification_url:`${base}/api/diamond-topups/webhook`,
      back_urls:{success:`${base}/?shop=diamonds&result=approved`,pending:`${base}/?shop=diamonds&result=pending`,failure:`${base}/?shop=diamonds&result=failure`},
      auto_return:'approved',
      metadata:{platform:'metaduel',topup_reference:reference}
    });
    if (!String(preference.id||'').trim() || !isSafeCheckoutUrl(process.env.MERCADOPAGO_TEST_MODE==='1' ? preference.sandbox_init_point : preference.init_point)) throw new Error('O provedor não retornou um endereço de checkout válido.');
    const checkoutUrl=process.env.MERCADOPAGO_TEST_MODE==='1' ? preference.sandbox_init_point : preference.init_point;
    await db.execute(`UPDATE diamond_payment_orders SET preference_id=?,status=IF(status='created','pending',status) WHERE id=?`,[String(preference.id),id]);
    return {checkoutUrl,orderId:id,diamonds:tier.diamonds,priceBrl:tier.priceBrl};
  } catch(err) {
    await db.execute(`UPDATE diamond_payment_orders SET status='error' WHERE id=? AND status='created'`,[id]).catch(()=>{});
    throw err;
  }
}


// Pix direto: QR Code e copia/cola são gerados pela Payments API. Não há
// armazenamento de CPF nem de QR Code no MetaDuel; apenas ID de pagamento e
// pedido, já cobertos por unicidade e confirmação transacional existente.
function validPayerCpf(cpf) {
  if(typeof cpf!=='string' || !/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit=n=>{let sum=0;for(let i=0;i<n;i++)sum+=(Number(cpf[i])*(n+1-i));return (sum*10)%11%10;};
  return digit(9)===Number(cpf[9]) && digit(10)===Number(cpf[10]);
}
function safePixData(payment) {
  const data=payment?.point_of_interaction?.transaction_data || {};
  const qr=String(data.qr_code||'');
  const b64=String(data.qr_code_base64||'');
  let qrImage=null;
  if(b64.length>30 && b64.length<=220000 && /^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    const bytes=Buffer.from(b64,'base64');
    const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const jpg=bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff;
    if(png || jpg)qrImage=`data:image/${png?'png':'jpeg'};base64,${b64}`;
  }
  const ticketUrl=isSafeCheckoutUrl(data.ticket_url)?data.ticket_url:null;
  return {qrCode:qr.length>=25 && qr.length<=2048 && !/[<>]/.test(qr)?qr:null,qrImage,ticketUrl};
}
async function createPix(userId,diamonds,cpf,{db=pool,request=mercadoRequest}={}) {
  assertConfigured();
  const tier=packageByDiamonds(diamonds);
  if(!tier){const e=new Error('Pacote de Diamantes inválido.');e.status=400;throw e;}
  const cleanCpf=String(cpf||'').replace(/[.\-\s]/g,'');
  if(!validPayerCpf(cleanCpf)){const e=new Error('Informe um CPF válido para gerar o Pix.');e.status=400;throw e;}
  await ensurePaymentsTable(db);
  const [[account]]=await db.execute('SELECT email FROM users WHERE id=? LIMIT 1',[Number(userId)]);
  if(!account || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(account.email||''))){const e=new Error('Atualize o e-mail da sua conta antes de pagar com Pix.');e.status=422;throw e;}
  const [counts]=await db.execute(`SELECT COUNT(*) AS count FROM diamond_payment_orders
    WHERE user_id=? AND created_at > NOW() - INTERVAL 30 MINUTE AND status IN ('created','pending')`,[userId]);
  if(Number(counts[0]?.count||0)>=MAX_ORDERS_30_MIN){const e=new Error('Muitas recargas pendentes. Aguarde antes de gerar outro Pix.');e.status=429;throw e;}
  const reference=makeRef();
  const [result]=await db.execute(`INSERT INTO diamond_payment_orders (user_id,external_reference,diamonds,amount_cents,status) VALUES (?,?,?,?,'created')`,[userId,reference,tier.diamonds,tier.priceBrl*100]);
  const id=Number(result.insertId);
  try {
    // A referência é aleatória, exclusiva e reutilizada como chave estável
    // de idempotência em eventuais tentativas de criação no provedor.
    const payment=await request('POST','/v1/payments',{
      transaction_amount:tier.priceBrl,
      description:`MetaDuel — ${tier.diamonds} Diamantes`,payment_method_id:'pix',
      external_reference:reference,
      date_of_expiration:new Date(Date.now()+PIX_MAX_DURATION_HOURS*60*60*1000).toISOString(),
      notification_url:`${publicBaseUrl()}/api/diamond-topups/webhook`,
      payer:{email:String(account.email).trim(),identification:{type:'CPF',number:cleanCpf}},
      metadata:{platform:'metaduel',topup_reference:reference}
    },{idempotencyKey:crypto.createHash('sha256').update(reference).digest('hex')});
    if(!paymentMatchesOrder(payment,{external_reference:reference,diamonds:tier.diamonds,amount_cents:tier.priceBrl*100,preference_id:null}))throw new Error('O Mercado Pago retornou dados diferentes do pedido. Não foi gerado um Pix válido.');
    const status=String(payment.status||'');
    if(!['pending','in_process','authorized','approved'].includes(status))throw new Error('O Mercado Pago não autorizou a emissão do Pix.');
    const pix=safePixData(payment);
    if(status!=='approved' && !pix.qrCode && !pix.ticketUrl)throw new Error('O Mercado Pago não retornou o QR Code nem o link do Pix.');
    const [update]=await db.execute(`UPDATE diamond_payment_orders
      SET payment_id=?,status=IF(status='created','pending',status)
      WHERE id=? AND (payment_id IS NULL OR payment_id=?)`,[String(payment.id),id,String(payment.id)]);
    if(Number(update.affectedRows)!==1)throw new Error('O pedido Pix não pôde ser vinculado com segurança.');
    if(status==='approved')await settleVerifiedPayment(payment,{db});
    return {orderId:id,diamonds:tier.diamonds,priceBrl:tier.priceBrl,expiresAt:payment.date_of_expiration||null,
      status:status==='approved'?'approved':'pending',...pix};
  }catch(err){
    // Falha de rede após criação no provedor não autoriza novo crédito. A
    // reconciliação por external_reference ainda pode recuperar o pedido.
    await db.execute("UPDATE diamond_payment_orders SET status='error' WHERE id=? AND status='created'",[id]).catch(()=>{});
    throw err;
  }
}
async function pixForUser(userId,orderId,{db=pool,request=mercadoRequest}={}) {
  assertConfigured();
  if(!Number.isSafeInteger(Number(orderId))||Number(orderId)<1){const e=new Error('Recarga inválida.');e.status=400;throw e;}
  await ensurePaymentsTable(db);
  const [[order]]=await db.execute('SELECT * FROM diamond_payment_orders WHERE id=? AND user_id=? LIMIT 1',[Number(orderId),Number(userId)]);
  if(!order){const e=new Error('Recarga não encontrada.');e.status=404;throw e;}
  if(order.preference_id || !paymentIdValid(order.payment_id)){const e=new Error('Esta recarga não é um Pix disponível.');e.status=409;throw e;}
  const payment=await request('GET',`/v1/payments/${order.payment_id}`);
  if(String(payment.id)!==String(order.payment_id)||!paymentMatchesOrder(payment,order)){
    const e=new Error('O comprovante do Pix não corresponde a esta recarga.');e.status=409;throw e;
  }
  const outcome=await settleVerifiedPayment(payment,{db});
  if(['mismatch','duplicate_other_payment'].includes(outcome.status)){const e=new Error('Pix divergente. Verifique a transação com o suporte.');e.status=409;throw e;}
  const [[current]]=await db.execute('SELECT * FROM diamond_payment_orders WHERE id=? AND user_id=? LIMIT 1',[Number(orderId),Number(userId)]);
  return {order:safeOrder(current),expiresAt:payment.date_of_expiration||null,
    ...(current.credited_at?{qrCode:null,qrImage:null,ticketUrl:null}:safePixData(payment))};
}

async function settleVerifiedPayment(payment,{db=pool}={}) {
  if (!payment || !paymentIdValid(payment.id)) return {status:'invalid'};
  await ensurePaymentsTable(db);
  const ref=String(payment.external_reference||'');
  if (!/^MD-[a-f0-9]{36}$/.test(ref)) return {status:'ignored'};
  const cn=await db.getConnection();
  try {
    await cn.beginTransaction();
    const [rows]=await cn.execute('SELECT * FROM diamond_payment_orders WHERE external_reference=? FOR UPDATE',[ref]);
    const order=rows[0];
    if (!order) { await cn.rollback(); return {status:'unknown'}; }
    if (!paymentMatchesOrder(payment,order)) { await cn.rollback(); return {status:'mismatch'}; }
    const id=String(payment.id);
    const state=String(payment.status||'');
    if (order.credited_at) {
      if (String(order.payment_id)!==id) { await cn.rollback();return {status:'duplicate_other_payment'}; }
      const partialRefund=state==='approved' &&
        (String(payment.status_detail||'')==='partially_refunded' || Number(payment.transaction_amount_refunded||0)>0);
      if (['refunded','charged_back'].includes(state) || partialRefund) {
        if (String(order.status)!==state || !order.review_required) {
          await cn.execute('UPDATE diamond_payment_orders SET status=?,review_required=1 WHERE id=?',[state,order.id]);
          if(db===pool){
            const [[balance]]=await cn.execute('SELECT coins,diamonds FROM users WHERE id=?',[order.user_id]);
            const finance=require('./economy-security-016132.service');
            await finance.appendAudit(cn,{userId:order.user_id,eventKey:`MP_REVIEW_${order.id}_${partialRefund?'partially_refunded':state}`,
              eventType:'mercadopago_payment_review',delta:{},
              before:{coins:Number(balance.coins),diamonds:Number(balance.diamonds)},
              after:{coins:Number(balance.coins),diamonds:Number(balance.diamonds)},
              amountCents:Number(order.amount_cents),allowExisting:true,details:{orderId:Number(order.id),status:partialRefund?'partially_refunded':state,reviewRequired:true}});
          }
        }
        await require('./referrals.service').flagRefund(cn,order.id);
        await cn.commit(); return {status:'review_required'};
      }
      await cn.commit();return {status:'already_credited'};
    }
    if (state==='approved') {
      // Não concede o pacote integral se o provedor já informa devolução
      // parcial ou integral antes do primeiro crédito. Exige revisão humana.
      if (String(payment.status_detail||'')==='partially_refunded' || Number(payment.transaction_amount_refunded||0)>0) {
        await cn.execute("UPDATE diamond_payment_orders SET status='refunded',review_required=1 WHERE id=?",[order.id]);
        await cn.commit();return {status:'review_required'};
      }
      // A linha bloqueada + índice UNIQUE do payment_id impedem crédito duplo
      // em callbacks simultâneos, repetidos ou após reinício do servidor.
      await cn.execute(`UPDATE diamond_payment_orders SET payment_id=?,status='approved',credited_at=NOW(3),review_required=0 WHERE id=? AND credited_at IS NULL`,[id,order.id]);
      const [credit]=await cn.execute('UPDATE users SET diamonds=diamonds+? WHERE id=?',[Number(order.diamonds),Number(order.user_id)]);
      if(credit.affectedRows!==1)throw new Error('A carteira do jogador não foi encontrada.');
      const [logResult]=await cn.execute(`INSERT INTO user_economy_log (user_id,action_type,diamond_delta,quantity,details)
        VALUES (?,'mercadopago_diamond_topup',?,?,?)`,[order.user_id,order.diamonds,order.diamonds,JSON.stringify({orderId:Number(order.id),paymentId:id,reference:ref,amountCents:Number(order.amount_cents),currency:'BRL'})]);
      if(db===pool){
        const finance=require('./economy-security-016132.service');
        const [[balance]]=await cn.execute('SELECT coins,diamonds FROM users WHERE id=?',[order.user_id]);
        await finance.appendAudit(cn,{userId:order.user_id,eventKey:`MP_CREDIT_${order.id}`,eventType:'mercadopago_diamond_topup',
          sourceLogId:logResult.insertId,delta:{diamonds:Number(order.diamonds)},
          before:{coins:Number(balance.coins),diamonds:Number(balance.diamonds)-Number(order.diamonds)},
          after:{coins:Number(balance.coins),diamonds:Number(balance.diamonds)},
          amountCents:Number(order.amount_cents),details:{orderId:Number(order.id),reference:ref,verifiedViaApi:true}});
      }
      await require('./referrals.service').credit(cn,{referredId:Number(order.user_id),type:'diamond_purchase',sourceId:order.id,base:Number(order.diamonds)});
      await cn.commit();return {status:'credited',userId:Number(order.user_id),diamonds:Number(order.diamonds)};
    }
    if (['pending','in_process','authorized'].includes(state)) {
      await cn.execute(`UPDATE diamond_payment_orders SET status='pending' WHERE id=? AND status NOT IN ('approved','refunded','charged_back')`,[order.id]);
    } else if (['cancelled','rejected'].includes(state)) {
      await cn.execute('UPDATE diamond_payment_orders SET status=? WHERE id=?',[state,order.id]);
    } else if (['refunded','charged_back'].includes(state)) {
      await cn.execute('UPDATE diamond_payment_orders SET status=?,review_required=1 WHERE id=?',[state,order.id]);
    }
    await cn.commit();return {status:'not_approved'};
  } catch(error) { try {await cn.rollback();}catch{} throw error; }
  finally {cn.release();}
}
async function queryPaymentAndSettle(paymentId,{db=pool,request=mercadoRequest}={}) {
  if(!paymentIdValid(paymentId)) return {status:'ignored'};
  const payment=await request('GET',`/v1/payments/${paymentId}`);
  if (String(payment.id)!==String(paymentId)) return {status:'mismatch'};
  return settleVerifiedPayment(payment,{db});
}
const lastReconciliation = new Map();
async function reconcilePendingOrders({db=pool,request=mercadoRequest,now=Date.now()}={}) {
  if (!configured()) return {checked:0,credited:0};
  await ensurePaymentsTable(db);
  if(db===pool)await require('./economy-security-016132.service').ensureEconomySecurity();
  // Produção: consulta justa entre pedidos antigos e novos usando o horário
  // persistido da ultima consulta; não deixa os pedidos mais antigos presos
  // fora do LIMIT e recupera Webhooks perdidos após reinicialização.
  const [orders]=await db.execute(db===pool ? `SELECT o.id,o.external_reference FROM diamond_payment_orders o
    LEFT JOIN diamond_payment_checks c ON c.order_id=o.id
    WHERE o.status IN ('created','pending','error') AND o.credited_at IS NULL
      AND o.created_at >= UTC_TIMESTAMP() - INTERVAL 180 DAY
      AND (c.order_id IS NULL OR c.last_checked_at < UTC_TIMESTAMP() - INTERVAL 3 MINUTE)
    ORDER BY COALESCE(c.last_checked_at,'1970-01-01') ASC,o.id DESC LIMIT 10` : `SELECT id,external_reference FROM diamond_payment_orders
    WHERE status='pending' AND credited_at IS NULL AND created_at >= NOW() - INTERVAL 7 DAY
    ORDER BY id DESC LIMIT 10`);
  let checked=0,credited=0;
  for(const order of orders){
    const ref=String(order.external_reference||'');
    if(!/^MD-[a-f0-9]{36}$/.test(ref))continue;
    if(now-Number(lastReconciliation.get(ref)||0)<3*60*1000)continue;
    lastReconciliation.set(ref,now);checked++;
    let checkResult='pending';
    try {
      // Busca exclusivamente cobranças criadas para uma referência local
      // e consulta o pagamento original no provedor antes de creditar.
      const search=await request('GET',`/v1/payments/search?external_reference=${ref}&limit=10`);
      for(const result of (Array.isArray(search.results)?search.results:[])){
        if(String(result.status)!=='approved' || !paymentIdValid(result.id))continue;
        const outcome=await queryPaymentAndSettle(String(result.id),{db,request});
        checkResult=outcome.status;
        if(outcome.status==='credited'){credited++;break;}
        if(outcome.status==='already_credited')break;
      }
      if(checkResult==='mismatch')console.warn('[DIAMANTES] Pagamento aprovado localizado, mas dados da recarga divergentes; crédito bloqueado para revisão.');
    }catch(err){checkResult='error';console.error('[DIAMANTES] Reconciliação pendente falhou:',err.message);}
    if(db===pool)await db.execute(`INSERT INTO diamond_payment_checks(order_id,last_checked_at,last_result)
      VALUES (?,UTC_TIMESTAMP(3),?) ON DUPLICATE KEY UPDATE last_checked_at=UTC_TIMESTAMP(3),last_result=VALUES(last_result)`,[order.id,checkResult]);
  }
  if(lastReconciliation.size>1000){for(const [ref,ts] of lastReconciliation)if(now-ts>20*60*1000)lastReconciliation.delete(ref);}
  return {checked,credited};
}

// Rechecagem solicitada pela própria conta autenticada após retornar do
// Checkout Pro. Nenhum ID de pagamento é aceito do navegador; todos os IDs
// são descobertos pela referência gerada no servidor e confirmados por GET.
// Rate-limit por usuário e por pedido, com reentrada protegida.
const userReconciliationAt=new Map();
const userReconciliationBusy=new Set();
async function reconcileUserOrders(userId,{db=pool,request=mercadoRequest,now=Date.now()}={}) {
  if(!Number.isSafeInteger(Number(userId)) || Number(userId)<1 || !configured())return {checked:0,credited:0};
  const key=String(userId);
  if(userReconciliationBusy.has(key) || now-Number(userReconciliationAt.get(key)||0)<60*1000)return {checked:0,credited:0,throttled:true};
  userReconciliationBusy.add(key);
  userReconciliationAt.set(key,now);
  try{
    await ensurePaymentsTable(db);
    const [orders]=await db.execute(`SELECT id,external_reference FROM diamond_payment_orders
      WHERE user_id=? AND credited_at IS NULL AND status IN ('created','pending','error')
        AND created_at >= UTC_TIMESTAMP() - INTERVAL 180 DAY
      ORDER BY id DESC LIMIT 8`,[Number(userId)]);
    let checked=0,credited=0;
    for(const order of orders){
      const ref=String(order.external_reference||'');
      if(!/^MD-[a-f0-9]{36}$/.test(ref))continue;
      checked++;
      try{
        const search=await request('GET',`/v1/payments/search?external_reference=${ref}&limit=10`);
        for(const result of (Array.isArray(search.results)?search.results:[])){
          if(String(result.status)!=='approved'||!paymentIdValid(result.id))continue;
          const outcome=await queryPaymentAndSettle(String(result.id),{db,request});
          if(outcome.status==='credited'){credited++;break;}
          if(outcome.status==='already_credited')break;
        }
      }catch(error){console.error('[DIAMANTES] Consulta da recarga pendente:',error.message);}
    }
    if(userReconciliationAt.size>5000){for(const [id,ts] of userReconciliationAt)if(now-ts>120000)userReconciliationAt.delete(id);}
    return {checked,credited};
  }finally{userReconciliationBusy.delete(key);}
}

// Verifica também pagamentos JÁ creditados: estornos/chargebacks precisam
// ser detectados após o webhook inicial. Varredura justa pelo último check persistido.
// A API pode retornar 404 para um ID antigo, não disponível à credencial atual,
// inclusive quando a carteira já foi creditada. Isso NÃO prova estorno.
// Guardamos 'not_found' e só repetimos a consulta após 24h; os demais pedidos
// seguem sendo auditados a cada 20 minutos normalmente.
const MP_NOT_FOUND_RETRY_HOURS = 24;
const MP_NOT_FOUND_WARN_INTERVAL_MS = 6 * 60 * 60 * 1000;
let lastMpNotFoundWarningAt = 0;
function isProviderPaymentNotFound(error) {
  return Number(error?.httpStatus) === 404 && error?.code === 'MERCADOPAGO_HTTP_ERROR';
}
async function reconcileApprovedOrders({db=pool,request=mercadoRequest}={}) {
  if(!configured())return {checked:0,reviewed:0};
  if(db===pool)await require('./economy-security-016132.service').ensureEconomySecurity();
  const [orders]=await db.execute(`SELECT o.id,o.payment_id FROM diamond_payment_orders o
    LEFT JOIN diamond_payment_checks c ON c.order_id=o.id
    WHERE o.credited_at IS NOT NULL AND o.status='approved'
      AND o.created_at >= UTC_TIMESTAMP() - INTERVAL 90 DAY AND o.review_required=0
      AND (c.order_id IS NULL
        OR (c.last_result='not_found' AND c.last_checked_at < UTC_TIMESTAMP() - INTERVAL 24 HOUR)
        OR (c.last_result<>'not_found' AND c.last_checked_at < UTC_TIMESTAMP() - INTERVAL 20 MINUTE))
    ORDER BY COALESCE(c.last_checked_at,'1970-01-01') ASC,o.id ASC LIMIT 8`);
  let checked=0,reviewed=0,notFound=0;
  for(const order of orders){
    if(!paymentIdValid(order.payment_id))continue;
    let result='error';
    try{
      const outcome=await queryPaymentAndSettle(String(order.payment_id),{db,request});
      result=outcome.status;
      if(result==='review_required')reviewed++;
    }catch(err){
      if (isProviderPaymentNotFound(err)) {
        result='not_found';
        notFound++;
      } else {
        console.error('[DIAMANTES] Falha na revisão de pagamentos:',err.message);
      }
    }
    checked++;
    await db.execute(`INSERT INTO diamond_payment_checks(order_id,last_checked_at,last_result)
      VALUES (?,UTC_TIMESTAMP(3),?) ON DUPLICATE KEY UPDATE last_checked_at=UTC_TIMESTAMP(3),last_result=VALUES(last_result)`,[order.id,result]);
  }
  if (notFound && Date.now() - lastMpNotFoundWarningAt >= MP_NOT_FOUND_WARN_INTERVAL_MS) {
    lastMpNotFoundWarningAt = Date.now();
    console.warn(`[DIAMANTES] ${notFound} pagamento(s) creditado(s) não localizado(s) na API do Mercado Pago (HTTP 404). Verifique credencial/ambiente e ID no painel do provedor. Nova revisão após ${MP_NOT_FOUND_RETRY_HOURS}h; saldo e status preservados.`);
  }
  return notFound ? {checked,reviewed,notFound} : {checked,reviewed};
}
let reconciliationBusy=false;
async function reconcileAllOrders(options={}) {
  if(reconciliationBusy)return {busy:true,checked:0,credited:0,reviewed:0};
  reconciliationBusy=true;
  try{
    const pending=await reconcilePendingOrders(options);
    const approved=await reconcileApprovedOrders(options);
    return {checked:pending.checked,credited:pending.credited,approvedChecked:approved.checked,reviewed:approved.reviewed,notFound:approved.notFound||0};
  }finally{reconciliationBusy=false;}
}
async function ordersForUser(userId,db=pool) {
  await ensurePaymentsTable(db);
  const [rows]=await db.execute('SELECT id,diamonds,amount_cents,status,credited_at,review_required,preference_id,payment_id,created_at FROM diamond_payment_orders WHERE user_id=? ORDER BY id DESC LIMIT 12',[userId]);
  return rows.map(safeOrder);
}
module.exports={validPayerCpf,safePixData,createPix,pixForUser,CREATE_TABLE_SQL,configured,publicBaseUrl,packageByDiamonds,validateSignature,paymentMatchesOrder,isSafeCheckoutUrl,centsFromPayment,mercadoRequest,createCheckout,settleVerifiedPayment,queryPaymentAndSettle,ordersForUser,reconcilePendingOrders,reconcileUserOrders,reconcileApprovedOrders,reconcileAllOrders,ensurePaymentsTable,isProviderPaymentNotFound};
