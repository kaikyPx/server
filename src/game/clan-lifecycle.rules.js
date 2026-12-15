'use strict';
// Taxas em consonância com a equivalência 100 Ouro = 1 Diamante.
const {createHash, createHmac, randomBytes, timingSafeEqual} = require('node:crypto');
const CLAN_CREATION_FEES = Object.freeze({coins:30000, diamonds:300});
const MIN_DISBAND_REASON = 15;
const MAX_DISBAND_REASON = 500;
const CONFIRM_TTL_MS = 5 * 60 * 1000;
function normalizeDisbandReason(value) {
  if (typeof value !== 'string') return null;
  const reason = value.trim().replace(/\s+/g, ' ');
  return reason.length >= MIN_DISBAND_REASON && reason.length <= MAX_DISBAND_REASON && !/[\u0000-\u001f\u007f]/.test(reason) ? reason : null;
}
function validCurrency(currency) {
  return typeof currency === 'string' && Object.hasOwn(CLAN_CREATION_FEES, currency);
}
function confirmationText(tag) { return `DESFAZER ${tag}`; }
function getSigningKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET inválido para confirmação de exclusão de clã.');
  return secret;
}
function reasonHash(reason) {return createHash('sha256').update(reason, 'utf8').digest('hex');}
function makeDisbandToken({clanId, userId, tag, reason}, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({c:Number(clanId),u:Number(userId),t:tag,r:reasonHash(reason),e:now+CONFIRM_TTL_MS,n:randomBytes(12).toString('hex')})).toString('base64url');
  const mac = createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return `${payload}.${mac}`;
}
function verifyDisbandToken(token, {clanId, userId, tag, reason}, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 900 || !/^[\w-]+\.[\w-]+$/.test(token)) return false;
  const [payload, signature] = token.split('.');
  const expected = createHmac('sha256', getSigningKey()).update(payload).digest();
  let provided;
  try { provided = Buffer.from(signature, 'base64url'); } catch (_error) { return false; }
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return false;
  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return body.c === Number(clanId) && body.u === Number(userId) && body.t === tag && body.r === reasonHash(reason)
      && Number.isSafeInteger(body.e) && body.e > now && body.e <= now + CONFIRM_TTL_MS && /^[a-f0-9]{24}$/.test(body.n);
  } catch (_error) { return false; }
}
module.exports = {CLAN_CREATION_FEES, MIN_DISBAND_REASON, MAX_DISBAND_REASON, CONFIRM_TTL_MS,
  normalizeDisbandReason, validCurrency, confirmationText, makeDisbandToken, verifyDisbandToken};
