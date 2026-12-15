'use strict';
const {CADENCES,METRICS,numeric,fail,normalizeReward,brazilPeriod}=require('./mission-rules');
const {normalizeAward}=require('../services/battle-pass-awards.service');
function normalizePassReward(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw fail(400,'Informe uma recompensa válida.');
 const award=normalizeAward(raw.award);
 const reward=normalizeReward(raw,{allowPack:true,allowEmpty:!!award});
 return award?{...reward,award}:reward;
}
const LEVELS=100, DURATION=30*86400;
function positive(value,name,max){const n=numeric(value,name,max);if(!n)throw fail(400,`${name} deve ser maior que zero.`);return n;}
function text(value,name,max,optional=false){const s=String(value??'').trim();if((!optional&&!s)||s.length>max)throw fail(400,`${name} inválido.`);return s;}
function validateConfig(raw){
 if(!raw||typeof raw!=='object')throw fail(400,'Passe inválido.');
 const title=text(raw.title,'Nome',100),description=text(raw.description,'Descrição',500,true);
 const starts=positive(raw.starts,'Início',4102444800),ends=starts+DURATION;
 const xpPerLevel=positive(raw.xpPerLevel,'XP por nível',100000),price=positive(raw.price,'Preço em diamantes',50000);
 const image=text(raw.image,'Imagem',500,true);
 if(image&&(!/^\/(assets|uploads)\/[a-zA-Z0-9_./%-]+$/.test(image)||image.includes('..')))throw fail(400,'Use uma imagem local do catálogo ou upload.');
 if(!Array.isArray(raw.levels)||raw.levels.length!==LEVELS)throw fail(400,'O passe precisa de 100 níveis.');
 const levels=raw.levels.map((l,i)=>({level:i+1,free:l?.free==null?null:normalizePassReward(l.free),premium:l?.premium==null?null:normalizePassReward(l.premium)}));
 if(!levels.some(l=>l.free)||!levels.some(l=>l.premium))throw fail(400,'Configure recompensas nas duas trilhas.');
 if(!Array.isArray(raw.missions)||raw.missions.length<1||raw.missions.length>50)throw fail(400,'Configure entre 1 e 50 missões do passe.');
 const missions=raw.missions.map((m,i)=>{if(!CADENCES.includes(m?.cadence)&&m?.cadence!=='pass')throw fail(400,'Periodicidade inválida.');if(!METRICS.includes(m.metric))throw fail(400,'Objetivo inválido.');return {id:i+1,title:text(m.title,'Missão',110),cadence:m.cadence,metric:m.metric,target:positive(m.target,'Meta',100000),xp:positive(m.xp,'XP',10000000)};});
 return {title,description,starts,ends,xpPerLevel,price,image,levels,missions};
}
function activeAt(pass,epoch){return !!pass&&epoch>=pass.starts&&epoch<pass.ends;}
function levelFor(xp,step){return Math.max(0,Math.min(LEVELS,Math.floor(xp/step)));}
function missionPeriod(pass,mission,now){if(mission.cadence==='pass')return {key:'pass',startEpoch:pass.starts,endEpoch:pass.ends};const p=brazilPeriod(mission.cadence,now);return {...p,startEpoch:Math.max(p.startEpoch,pass.starts),endEpoch:Math.min(p.endEpoch,pass.ends)};}
function rewardFor(pass,player,level,track){if(!Number.isInteger(level)||level<1||level>LEVELS||!['free','premium'].includes(track))throw fail(400,'Nível ou trilha inválida.');if(levelFor(player.xp,pass.xpPerLevel)<level)throw fail(409,'Nível ainda não alcançado.');if(track==='premium'&&!player.premium)throw fail(403,'Adquira o passe premium.');const reward=pass.levels[level-1][track];if(!reward)throw fail(404,'Sem recompensa neste nível.');return reward;}
module.exports={LEVELS,DURATION,validateConfig,activeAt,levelFor,missionPeriod,rewardFor};
