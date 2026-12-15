'use strict';
const {normalizeReward,fail}=require('../game/mission-rules');
const {addRewardVisuals}=require('./mission-reward-visuals.service');
// Only presentation data is returned; no player state or config writes.
async function previewVisuals(pool,levels){
 if(!Array.isArray(levels)||levels.length!==100)throw fail(400,'A prévia precisa de 100 níveis.');
 const items=[];
 for(let i=0;i<100;i++){
  const level=levels[i];
  if(!level||level.level!==i+1)throw fail(400,'Nível inválido na prévia.');
  for(const track of ['free','premium']){
   if(level[track]==null)continue;
   const reward=normalizeReward(level[track],{allowPack:true,allowEmpty:true});
   items.push({level:i+1,track,reward});
  }
 }
 const visuals=await addRewardVisuals(pool,items);
 return {visuals:visuals.map(({level,track,rewardVisuals})=>({level,track,rewardVisuals}))};
}
module.exports={previewVisuals};
