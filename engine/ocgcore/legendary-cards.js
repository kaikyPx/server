'use strict';
// Explicit exception to the annual catalogue. Dates refer to the playable TCG
// editions (magazine issue date where the official database gives only a month).
const {readIndex,playable}=require('./catalog');
const MARKER='catalog_legendary_cards_v1';
const definitions=Object.freeze([
 Object.freeze({id:10000000,name:'Obelisk the Tormentor',namePt:'Obelisco, o Atormentador',date:'2010-01-01',cid:4998,type:'Effect Monster',frameType:'effect',race:'Divine-Beast',attribute:'DIVINE',atk:4000,def:4000,level:10,rawType:33,rawAttribute:64,rawRace:2097152}),
 Object.freeze({id:10000010,name:'The Winged Dragon of Ra',namePt:'O Dragão Alado de Rá',date:'2010-11-01',cid:5000,type:'Effect Monster',frameType:'effect',race:'Divine-Beast',attribute:'DIVINE',atk:-1,def:-1,level:10,rawType:33,rawAttribute:64,rawRace:2097152}),
 Object.freeze({id:10000020,name:'Slifer the Sky Dragon',namePt:'Slifer, o Dragão Celeste',date:'2012-08-27',cid:4999,type:'Effect Monster',frameType:'effect',race:'Divine-Beast',attribute:'DIVINE',atk:-1,def:-1,level:10,rawType:33,rawAttribute:64,rawRace:2097152}),
 Object.freeze({id:23995346,name:'Blue-Eyes Ultimate Dragon',namePt:'Dragão Definitivo de Olhos Azuis',date:'2006-01-01',cid:4386,type:'Fusion Monster',frameType:'fusion',race:'Dragon',attribute:'LIGHT',atk:4500,def:3800,level:12,rawType:65,rawAttribute:16,rawRace:8192})
]);
function legendaryEntries(lookup=id=>readIndex().get(id),allowed=playable){
 return definitions.map(d=>{
  const raw=lookup(d.id);
  if(!raw||raw.alias!==0||raw.name!==d.name||raw.type!==d.rawType||raw.attribute!==d.rawAttribute||Number(raw.race)!==d.rawRace||raw.level!==d.level||raw.atk!==(d.atk===-1?-2:d.atk)||raw.def!==(d.def===-1?-2:d.def)||!allowed(raw))throw Error(`Carta lendária ${d.id}: identidade ou script do OCGCore inválido.`);
  return {raw,date:d.date,card:{id:d.id,name:d.name,type:d.type,frameType:d.frameType,race:d.race,attribute:d.attribute,atk:d.atk,def:d.def,level:d.level,archetype:d.rawType===65?'Blue-Eyes':'Egyptian God',desc:raw.description,card_images:[{id:d.id,image_url:`https://images.ygoprodeck.com/images/cards/${d.id}.jpg`}],ygoprodeck_url:`https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&request_locale=en&cid=${d.cid}`}};
 });
}
function assertIdentities(existing){
 for(const row of existing){const d=definitions.find(x=>x.id===Number(row.id));if(d&&row.name&&row.name.trim().toLowerCase()!==d.name.toLowerCase())throw Error(`Conflito de identidade em #${d.id}: banco contém '${row.name}', esperado '${d.name}'. Nenhuma alteração; revise antes de liberar.`);}
}
function withLegends(plan,existing){
 assertIdentities(existing);
 const accepted=new Map(plan.accepted.map(x=>[Number(x.card.id),x]));
 for(const entry of legendaryEntries())accepted.set(entry.card.id,entry);
 return {...plan,accepted:[...accepted.values()],excluded:plan.excluded.filter(x=>!accepted.has(Number(x.id)))};
}
module.exports={MARKER,definitions,legendaryEntries,assertIdentities,withLegends};
