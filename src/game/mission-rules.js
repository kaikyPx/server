'use strict';
const { dayKey } = require('./daily-login-rewards');
const CADENCES = Object.freeze(['daily','weekly','monthly']);
const METRICS = Object.freeze(['duels','wins','ranked_duels','ranked_wins','boosters','cards_bought','logins','shop_orders']);
const RARITIES = Object.freeze(['common','rare','super rare','ultra rare','secret rare']);
const fail = (status,message) => Object.assign(new Error(message),{status});
function numeric(value,name,max=10000000) {
 const n=Number(value??0);
 if (!Number.isSafeInteger(n)||n<0||n>max) throw fail(400,`Quantidade inválida para ${name}.`);
 return n;
}
function normalizeReward(raw, {allowPack=false,allowEmpty=false}={}) {
 if (!raw || typeof raw!=='object'||Array.isArray(raw))throw fail(400,'Informe uma recompensa válida.');
 const reward={coins:numeric(raw.coins,'Ouro',5000000),diamonds:numeric(raw.diamonds,'Diamantes',50000),chips:numeric(raw.chips,'Chips',20000),cosmetics:[],cards:[],packSlug:null,packQuantity:0,randomCards:[]};
 if (!Array.isArray(raw.cosmetics||[])|| (raw.cosmetics||[]).length>10)throw fail(400,'Limite de 10 cosméticos por recompensa.');
 reward.cosmetics=[...new Set((raw.cosmetics||[]).map(key=>String(key||'').trim()))];
 if (reward.cosmetics.some(key=>!/^[a-z][a-z0-9_]{2,63}$/.test(key)))throw fail(400,'Chave de cosmético inválida.');
 if (!Array.isArray(raw.cards||[])||(raw.cards||[]).length>10)throw fail(400,'Limite de 10 cartas por recompensa.');
 reward.cards=(raw.cards||[]).map(card=>({cardId:numeric(card.cardId,'ID da carta',999999999999),quantity:numeric(card.quantity,'cópias da carta',10),rarity:String(card.rarity||'common').toLowerCase().trim()}));
 if(reward.cards.some(card=>!card.cardId||!card.quantity||!RARITIES.includes(card.rarity)))throw fail(400,'Carta/raridade/quantidade inválida.');
 const pack=String(raw.packSlug||'').trim();
 if(pack){
  if(!allowPack||!/^[a-z0-9-]{3,90}$/.test(pack))throw fail(400,'Booster inválido para essa recompensa.');
  reward.packSlug=pack;
  reward.packQuantity=numeric(raw.packQuantity??1,'quantidade de boosters',10);
  if(reward.packQuantity<1)throw fail(400,'O prêmio precisa ter pelo menos 1 booster.');
 }else if(raw.packQuantity!=null && Number(raw.packQuantity)!==0){throw fail(400,'Selecione um pack para definir a quantidade de boosters.');}
 if(!Array.isArray(raw.randomCards||[])||(raw.randomCards||[]).length>5)throw fail(400,'Limite de cinco raridades aleatórias por recompensa.');
 const seen=new Set();let total=0;
 for(const item of raw.randomCards||[]){
  const rarity=String(item?.rarity||'').toLowerCase().trim();
  const quantity=numeric(item?.quantity,'cartas aleatórias',10);
  if(!RARITIES.includes(rarity)||quantity<1||seen.has(rarity))throw fail(400,'Cada raridade aleatória deve ser válida e informada uma única vez.');
  seen.add(rarity);total+=quantity;reward.randomCards.push({rarity,quantity});
 }
 if(total>30)throw fail(400,'Limite de 30 cartas aleatórias no total por resgate.');
 if (!allowEmpty&&!reward.coins&&!reward.diamonds&&!reward.chips&&!reward.cosmetics.length&&!reward.cards.length&&!reward.packSlug&&!reward.randomCards.length)throw fail(400,'Defina pelo menos um prêmio.');
 return reward;
}
function parseJsonReward(value) {return typeof value==='string'?JSON.parse(value):value;}
function brazilPeriod(cadence, now=new Date()) {
 if(!CADENCES.includes(cadence))throw fail(400,'Período inválido.');
 const today=dayKey(now);
 const base=new Date(today+'T12:00:00Z');
 if(cadence==='weekly')base.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
 if(cadence==='monthly')base.setUTCDate(1);
 const startDate=base.toISOString().slice(0,10);
 let end=new Date(startDate+'T12:00:00Z');
 if(cadence==='daily')end.setUTCDate(end.getUTCDate()+1);
 else if(cadence==='weekly')end.setUTCDate(end.getUTCDate()+7);
 else end.setUTCMonth(end.getUTCMonth()+1);
 const endDate=end.toISOString().slice(0,10);
 const startEpoch=Date.parse(startDate+'T00:00:00-03:00')/1000;
 const endEpoch=Date.parse(endDate+'T00:00:00-03:00')/1000;
 return {key:cadence==='monthly'?startDate.slice(0,7):startDate,startDate,endDate,startEpoch,endEpoch};
}
function missionProgress(rows) {
 const totals=Object.fromEntries(METRICS.map(metric=>[metric,0]));
 for(const row of rows) {
  const type=row.action_type;const quantity=Math.max(1,Number(row.quantity||0));
  if(type==='duel_reward') {
   totals.duels++;
   let details=row.details;try{if(typeof details==='string')details=JSON.parse(details);}catch(_){details={};}
   if(details?.outcome==='win')totals.wins++;
   if(details?.ranked===true||details?.ranked===1){totals.ranked_duels++;if(details?.outcome==='win')totals.ranked_wins++;}
  }
  if(type==='pack_opening')totals.boosters+=quantity;
  if(type==='single_card_purchase')totals.cards_bought+=quantity;
  if(type==='daily_login')totals.logins++;
  if(['pack_opening','single_card_purchase','structure_deck_purchase'].includes(type))totals.shop_orders++;
 }
 return totals;
}
module.exports={CADENCES,METRICS,RARITIES,fail,numeric,normalizeReward,parseJsonReward,brazilPeriod,missionProgress};
