'use strict';
// 0.16.147: Progressão usa apenas XP efetivamente registrado após a migração.
// Não transforma pontos de temporadas anteriores em experiência retroativa.
const WAR_DURATION_HOURS = 72;
const WAR_INVITE_HOURS = 48;
const RANKED_WIN_XP = 35;
const RANKED_LOSS_XP = 15;
const CLAN_MISSIONS = Object.freeze([
  Object.freeze({key:'ranked_five',title:'Duelistas em ação',description:'Concluam 5 duelos ranqueados nesta semana',event:'ranked_win,ranked_loss',target:5,rewardCoins:500}),
  Object.freeze({key:'wins_three',title:'Glória da aliança',description:'Conquistem 3 vitórias ranqueadas nesta semana',event:'ranked_win',target:3,rewardCoins:1000}),
  Object.freeze({key:'wins_ten',title:'Dominando a arena',description:'Conquistem 10 vitórias ranqueadas nesta semana',event:'ranked_win',target:10,rewardCoins:2500})
]);
function levelForXP(value){
  const xp=Math.max(0,Math.floor(Number(value)||0));
  const level=Math.floor(Math.sqrt(xp/500))+1;
  const start=500*(level-1)**2;
  const next=500*level**2;
  return {level,totalXP:xp,levelStart:start,nextLevelXP:next,progressXP:xp-start,requiredXP:next-start,percentage:Math.max(0,Math.min(100,Math.round(100*(xp-start)/(next-start))))};
}
function weekStartUtc(now=new Date()){
  // Semana de missões: segunda-feira 00:00 em Brasília/Fortaleza (UTC-3, sem DST).
  const br=new Date(now.getTime()-3*3600000);
  const dow=(br.getUTCDay()+6)%7;
  br.setUTCHours(0,0,0,0);
  br.setUTCDate(br.getUTCDate()-dow);
  return new Date(br.getTime()+3*3600000);
}
function clanText(value,max){
  if(typeof value!=='string')return null;
  const content=value.trim().replace(/\r\n?/g,'\n');
  return content.length>=1 && [...content].length<=max && !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(content)?content:null;
}
function clanId(value){const id=Number(value);return Number.isSafeInteger(id)&&id>0?id:0;}
module.exports={WAR_DURATION_HOURS,WAR_INVITE_HOURS,RANKED_WIN_XP,RANKED_LOSS_XP,CLAN_MISSIONS,levelForXP,weekStartUtc,clanText,clanId};
