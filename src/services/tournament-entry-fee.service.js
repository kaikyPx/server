'use strict';
const CURRENCIES = Object.freeze({coins:'Ouro',diamonds:'Diamantes',chips:'Chips'});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function normalizeEntryFee(raw){
 if(raw==null)return {currency:null,amount:0};
 if(typeof raw!=='object'||Array.isArray(raw))throw fail('Taxa de inscrição inválida.');
 const {currency,amount}=raw;
 if(currency==null||currency===''){
  if(amount==null||amount===0)return {currency:null,amount:0};
  throw fail('Selecione o recurso da taxa de inscrição.');
 }
 if(typeof currency!=='string'||!Object.hasOwn(CURRENCIES,currency)||!Number.isSafeInteger(amount)||amount<=0||amount>1000000000)throw fail('Informe uma taxa inteira positiva de até 1.000.000.000 no recurso escolhido.');
 return {currency,amount};
}
function readEntryFee(row){return normalizeEntryFee({currency:row.entry_fee_currency??null,amount:Number(row.entry_fee_amount??0)});}
function assertFeeQuote(fee,quote){
 const expected=normalizeEntryFee(quote);
 if(expected.currency!==fee.currency||expected.amount!==fee.amount)throw fail('A taxa de inscrição mudou. Atualize o torneio e confirme novamente.',409);
}
async function move(cn,userId,tournamentId,fee,direction){
 if(!fee.amount)return;
 const [[row]]=await cn.execute('SELECT coins,diamonds,tournament_chips FROM users WHERE id=? FOR UPDATE',[userId]);
 if(!row)throw fail('Conta não encontrada.',404);
 const before={coins:Number(row.coins),diamonds:Number(row.diamonds),chips:Number(row.tournament_chips)};
 const delta={coins:0,diamonds:0,chips:0};delta[fee.currency]=direction*fee.amount;
 const after={...before,[fee.currency]:before[fee.currency]+delta[fee.currency]};
 if(!Object.values(after).every(Number.isSafeInteger))throw fail('Saldo inválido.',409);
 if(after[fee.currency]<0)throw fail(`Saldo de ${CURRENCIES[fee.currency]} insuficiente para a inscrição.`,409);
 const [result]=await cn.execute('UPDATE users SET coins=?,diamonds=?,tournament_chips=? WHERE id=?',[after.coins,after.diamonds,after.chips,userId]);
 if(result.affectedRows!==1)throw Error('Não foi possível atualizar o saldo.');
 const action=direction<0?'tournament_entry_fee':'tournament_entry_refund';
 const details={tournamentId:Number(tournamentId),currency:fee.currency,amount:fee.amount};
 const [log]=await cn.execute('INSERT INTO user_economy_log(user_id,action_type,coin_delta,diamond_delta,tournament_chip_delta,quantity,details) VALUES(?,?,?,?,?,0,?)',[userId,action,delta.coins,delta.diamonds,delta.chips,JSON.stringify(details)]);
 const economy=require('./economy-security-016132.service');
 await economy.appendAudit(cn,{userId,eventKey:economy.eventKey('TOURFEE',log.insertId),eventType:action,sourceLogId:log.insertId,delta,before,after,details});
}
async function chargeEntryFee(cn,userId,tournamentId,fee){await move(cn,userId,tournamentId,normalizeEntryFee(fee),-1);}
// Caller must hold the tournament row lock and commit or roll back the whole operation.
async function refundEntryFees(cn,tournamentId,userId=null){
 const [rows]=await cn.execute('SELECT user_id,paid_fee_currency,paid_fee_amount FROM tournament_participants WHERE tournament_id=? AND paid_fee_amount>0 AND fee_refunded_at IS NULL'+(userId==null?'':' AND user_id=?')+' ORDER BY user_id FOR UPDATE',userId==null?[tournamentId]:[tournamentId,userId]);
 for(const row of rows){
  const fee=normalizeEntryFee({currency:row.paid_fee_currency,amount:Number(row.paid_fee_amount)});
  await move(cn,Number(row.user_id),tournamentId,fee,1);
  const [result]=await cn.execute('UPDATE tournament_participants SET fee_refunded_at=UTC_TIMESTAMP() WHERE tournament_id=? AND user_id=? AND fee_refunded_at IS NULL',[tournamentId,row.user_id]);
  if(result.affectedRows!==1)throw Error('Não foi possível registrar o reembolso.');
 }
 return rows.length;
}
module.exports={normalizeEntryFee,readEntryFee,assertFeeQuote,chargeEntryFee,refundEntryFees};
