'use strict';
// Cópias fungíveis por usuário, ID de arte e raridade. O log econômico é a
// fonte de origem e de preço efetivamente pago. Não há conversão Ouro -> Diamantes.
const { normalizeCardRarity } = require('../game/shop.rules');
const variantKey = (id, rarity) => `${id}:${rarity}`;
function detailsOf(raw) {
  try { return typeof raw === 'string' || Buffer.isBuffer(raw) ? JSON.parse(String(raw)) : raw || {}; }
  catch { return {}; }
}
function validRarity(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return normalizeCardRarity(raw); } catch { return null; }
}
function positive(n) { return Number.isSafeInteger(n) && n > 0; }
function consume(lots, count, historical = false) {
  // Vendas antigas não registravam a origem: remove primeiro os lotes mais caros,
  // de modo a não atribuir um crédito maior que o justificável pelo histórico.
  const order = historical ? [...lots].sort((a,b)=>b.paid-a.paid) : lots;
  for (const lot of order) {
    const take = Math.min(count, lot.quantity);
    lot.quantity -= take; count -= take;
    if (!count) break;
  }
  return lots.filter(lot => lot.quantity > 0);
}
function replayDiamondLots(rows) {
  const map = new Map();
  // A consulta entrega em ordem de recibo (ID crescente).
  for (const row of rows) {
    const id = Number(row.card_id), qty = Number(row.quantity), d = detailsOf(row.details) || {};
    if (!positive(id)) continue;
    const rarity = validRarity(d.rarity), key = variantKey(id, rarity);
    if (row.action_type === 'single_card_purchase') {
      const debit = -Number(row.diamond_delta), paid = debit / qty;
      if (!rarity || !positive(qty) || !positive(debit) || !positive(paid) || Number(row.coin_delta)!==0 || (d.currency != null && d.currency !== 'diamonds')) continue;
      if (d.unitPrice != null && Number(d.unitPrice) !== paid) continue;
      const lots = map.get(key) || [];
      lots.push({quantity:qty, paid}); map.set(key,lots);
    } else if (row.action_type === 'single_card_sale') {
      // Registro antigo ambíguo: não atribuir origem a nenhuma variante daquele ID.
      if (!rarity || !positive(qty)) {
        for (const k of map.keys()) if (k.startsWith(`${id}:`)) map.delete(k);
        continue;
      }
      let lots = map.get(key) || [];
      const recorded = d.resaleOriginVersion === 1 && ['gold','diamonds'].includes(d.currency) && Number.isSafeInteger(d.diamondCopiesConsumed) && d.diamondCopiesConsumed >= 0 && d.diamondCopiesConsumed <= qty && (d.currency !== 'diamonds' || d.diamondCopiesConsumed === qty);
      if(recorded && Number.isSafeInteger(d.diamondCopiesDiscarded) && d.diamondCopiesDiscarded>0) lots=consume(lots,d.diamondCopiesDiscarded,true);
      map.set(key,consume(lots,recorded ? d.diamondCopiesConsumed : qty,!recorded));
    }
  }
  return map;
}
async function loadDiamondLots(db,userId,cardId=null) {
  const [rows] = await db.execute(`SELECT card_id, action_type, quantity, coin_delta, diamond_delta, details
    FROM user_economy_log WHERE user_id=? ${cardId==null?'':'AND card_id=?'} AND card_id IS NOT NULL
      AND (action_type='single_card_sale' OR (action_type='single_card_purchase' AND diamond_delta<0)) ORDER BY id ASC`,cardId==null?[userId]:[userId,cardId]);
  return replayDiamondLots(rows);
}
function eligibleState(map,id,rarity,owned) {
  const lots = (map.get(variantKey(id,rarity)) || []).map(l=>({...l}));
  const total = lots.reduce((n,l)=>n+l.quantity,0);
  const discarded=Math.max(0,total-Math.max(0,owned));
  return {lots:consume(lots,discarded,true),discarded};
}
function eligibleLots(map,id,rarity,owned) { return eligibleState(map,id,rarity,owned).lots; }
function resaleQuote(lots) {
  return lots.map(l=>({quantity:l.quantity,unitPrice:Math.floor(l.paid/2)}));
}
function planSale(lots,owned,quantity,currency) {
  const diamondOwned = lots.reduce((n,l)=>n+l.quantity,0);
  if (!positive(quantity)||quantity>owned||!['gold','diamonds'].includes(currency)) throw Object.assign(Error('Quantidade ou moeda inválida para venda.'),{status:400});
  if (currency==='diamonds' && quantity>diamondOwned) throw Object.assign(Error('Somente cópias compradas com Diamantes e ainda disponíveis podem ser vendidas por Diamantes.'),{status:400});
  const diamondCopiesConsumed = currency==='diamonds'?quantity:Math.max(0,quantity-(owned-diamondOwned));
  let left=diamondCopiesConsumed, payout=0;
  for (const lot of resaleQuote(lots)) {
    const take=Math.min(left,lot.quantity); payout+=take*lot.unitPrice; left-=take;
    if (!left) break;
  }
  if(currency==='diamonds' && payout<=0) throw Object.assign(Error('O valor de revenda em Diamantes é inferior a 1.'),{status:400});
  return {diamondCopiesConsumed,priceDiamonds:currency==='diamonds'?payout:0};
}
module.exports={replayDiamondLots,loadDiamondLots,eligibleState,eligibleLots,resaleQuote,planSale};
