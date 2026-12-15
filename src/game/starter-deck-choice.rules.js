'use strict';
const {getCardBanlistInfo,validateDeckCardLimits} = require('./banlist');
const {isExtraDeckMonster,selectStarterCards} = require('../services/ygoprodeck.service');
const SLOTS = Object.freeze([1,2,3]);
const DEFAULTS = Object.freeze([
  {slot:1,name:'Legado dos Magos',description:'Magias e monstros sombrios para quem prefere estratégia.',race:'spellcaster',attribute:'dark',signature:'dark magician'},
  {slot:2,name:'Fúria dos Dragões',description:'Dragões e monstros luminosos para duelos ofensivos.',race:'dragon',attribute:'light',signature:'blue-eyes white dragon'},
  {slot:3,name:'Honra dos Guerreiros',description:'Guerreiros e monstros terrestres para um campo resistente.',race:'warrior',attribute:'earth',signature:'gaia the fierce knight'}
]);
const error=(message,status=400)=>Object.assign(new Error(message),{status});
function buildDefaultCards(rows,choice){
 const rank=card=>{
  const monster=/monster/i.test(String(card.card_type||''));
  if(!monster)return 0;
  if(String(card.name||'').trim().toLowerCase()===choice.signature)return 100;
  return (String(card.race||'').toLowerCase().includes(choice.race)?4:0)+(String(card.attribute_value||'').toLowerCase()===choice.attribute?2:0);
 };
 const ordered=rows.filter(c=>!/ritual/i.test(String(c.card_type||'')))
  .sort((a,b)=>rank(b)-rank(a)||Number(a.id)-Number(b.id));
 const chosen=selectStarterCards(ordered,40);
 return chosen.map(c=>({cardId:c.id,quantity:1,section:'main'}));
}
function validateStarterPayload(body,rows){
 const name=String(body?.name||'').trim();
 const description=String(body?.description||'').trim();
 if(name.length<3||name.length>80)throw error('O título deve ter entre 3 e 80 caracteres.');
 if(description.length>255)throw error('A descrição pode ter até 255 caracteres.');
 if(!Array.isArray(body?.cards))throw error('Informe uma lista de cartas do deck.');
 const map=new Map(),counts={main:0,extra:0,side:0};
 for(const item of body.cards){
  const cardId=Number(item.cardId),quantity=Number(item.quantity),section=String(item.section||'main');
  if(!Number.isSafeInteger(cardId)||cardId<=0||!Number.isInteger(quantity)||quantity<1||quantity>3||!counts.hasOwnProperty(section))throw error('Carta, quantidade ou seção inválida.');
  const key=`${cardId}:${section}`;
  map.set(key,{cardId,section,quantity:(map.get(key)?.quantity||0)+quantity});
 }
 const cards=[...map.values()];
 const lookup=new Map(rows.map(r=>[Number(r.id),r]));
 const totals=new Map(),names=new Map();
 for(const item of cards){
  const row=lookup.get(item.cardId);
  if(!row||!row.is_in_game)throw error(`A carta #${item.cardId} não existe ou não está habilitada.`);
  const isExtra=isExtraDeckMonster(row);
  if((item.section==='extra')!==isExtra && (item.section!=='side'))throw error(`${row.name}: escolha a seção correta (Main ou Extra).`);
  if(item.quantity>3)throw error(`${row.name}: máximo de 3 cópias.`);
  const ban=getCardBanlistInfo(row.id,row.name);
  if(ban.status==='forbidden')throw error(`${row.name} está proibida e não pode fazer parte do deck inicial.`);
  counts[item.section]+=item.quantity;
  totals.set(item.cardId,(totals.get(item.cardId)||0)+item.quantity);
  names.set(item.cardId,row.name);
 }
 if(counts.main<40||counts.main>60)throw error('O Main Deck precisa conter de 40 a 60 cartas.');
 if(counts.extra>15||counts.side>15)throw error('Extra e Side Deck podem conter no máximo 15 cartas cada.');
 const check=validateDeckCardLimits(totals,names);
 if(!check.ok)throw error(check.error||'O deck excede o limite de cópias da banlist.');
 const coverCardId=body.coverCardId==null||body.coverCardId===''?null:Number(body.coverCardId);
 if(coverCardId!==null&&(!Number.isSafeInteger(coverCardId)||!totals.has(coverCardId)))throw error('A carta de capa deve estar incluída no deck.');
 return {name,description,coverCardId,cards,counts};
}
module.exports={SLOTS,DEFAULTS,buildDefaultCards,validateStarterPayload};
