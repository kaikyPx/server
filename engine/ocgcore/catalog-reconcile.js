'use strict';
const {readIndex,playable}=require('./catalog');
const {createHash}=require('node:crypto');
function eligibleIdsHash(ids){return createHash('sha256').update([...ids].map(Number).sort((a,b)=>a-b).join(',')).digest('hex');}
// Verified earliest English TCG printings in Konami's card database. IDs are BabelCDB codes.
// Sources: https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&request_locale=en&cid=<cid>
const dates=Object.freeze([
 [81480460,'Barrel Dragon','2002-06-26',4749,'Effect Monster','effect','Machine','DARK'],
 [97077563,'Call of the Haunted','2002-10-20',4989,'Trap Card','trap','Continuous'],
 [4031928,'Change of Heart','2002-06-26',4860,'Spell Card','spell','Normal'],
 [6368038,'Gaia The Fierce Knight','2002-03-08',4044,'Normal Monster','normal','Warrior','EARTH'],
 [85742772,'Gravity Bind','2002-10-20',5134,'Trap Card','trap','Continuous'],
 [29155212,'Pumpking the King of Ghosts','2002-06-26',4105,'Effect Monster','effect','Zombie','DARK'],
 [31786629,'Thunder Dragon','2002-06-26',4431,'Effect Monster','effect','Thunder','LIGHT'],
 [71625222,'Time Wizard','2002-06-26',4022,'Effect Monster','effect','Spellcaster','LIGHT'],
 [53582587,'Torrential Tribute','2003-03-01',5114,'Trap Card','trap','Normal'],
]);
// Only observed legacy IDs, never infer equivalence from adjacent numbers or fuzzy names.
const variants=Object.freeze([[36996508,46986414],[84257639,84257640],[73134081,73134082],[45231178,45231177],[18144506,18144507],[83764718,83764719],[83011277,83011278],[19230407,19230408],[74677427,74677422],[18807108,18807109],[84080938,84080939],[80604091,80604092]]);
function reconcileRelease(plan,existing=[],lookup=id=>readIndex().get(id),allowed=playable){
 const accepted=new Map(plan.accepted.map(x=>[Number(x.card.id),x]));
 const retained=[],corrected=[];
 for(const [id,name,date,cid,type,frameType,race,attribute] of dates){
  if(date>`${plan.year}-12-31`)continue;
  const raw=lookup(id);if(!raw||raw.name!==name||!allowed(raw))throw Error(`Correção oficial ${id} não reconhecida na base do motor.`);
  const old=accepted.get(id);const sourceUrl=`https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&request_locale=en&cid=${cid}`;
  const card=old?old.card:{id,name,type,frameType,race,attribute,desc:raw.description, ...(raw.type&1?{atk:raw.atk,def:raw.def,level:raw.level&255}:{}),card_images:[{id,image_url:`https://images.ygoprodeck.com/images/cards/${id}.jpg`}],ygoprodeck_url:sourceUrl};
  accepted.set(id,{card,raw,date}); if(!old||old.date!==date)corrected.push({id,name,date,sourceUrl});
 }
 const known=new Set(existing.map(c=>Number(c.id)));
 for(const [id,sourceId] of variants){
  if(!known.has(id)||accepted.has(id))continue;
  const entry=accepted.get(sourceId);if(!entry)continue;
  const raw=lookup(id);const sourceRaw=lookup(sourceId);
  if(!raw||!sourceRaw||raw.name!==sourceRaw.name||!allowed(raw)||!(raw.alias===sourceId||sourceRaw.alias===id)||!entry.card.card_images?.some(img=>Number(img.id)===id))throw Error(`Equivalência ${id}/${sourceId} não confirmada.`);
  const image=entry.card.card_images.find(img=>Number(img.id)===id);
  accepted.set(id,{card:{...entry.card,id,card_images:[image]},raw,date:entry.date});retained.push({id,sourceId,name:raw.name,date:entry.date});
 }
 const excluded=plan.excluded.filter(x=>!accepted.has(Number(x.id))&&!(Number(x.id)===81480461&&accepted.has(81480460)));
 return {...plan,accepted:[...accepted.values()],excluded,corrected,retained};
}
module.exports={reconcileRelease,dates,variants,eligibleIdsHash};
