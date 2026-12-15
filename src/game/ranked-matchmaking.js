'use strict';
// Pontuação da temporada, não MMR. Uma única fila por modo; limites simétricos.
const {RANK_TIERS,tierForRating}=require('./rank-tiers');
const SAME_TIER_WAIT_MS=15_000;
const FULL_NEIGHBOR_WAIT_MS=30_000;
const ADVANCED_GROUP_WAIT_MS=60_000;
const INITIAL_NEIGHBOR_POINT_GAP=600;
const RANK_TIER_RESTRICTION_ENABLED=true;
function tierIndex(rating){
 const name=tierForRating(rating).name;
 return RANK_TIERS.findIndex(t=>t.name===name);
}
function waitFor(entry,now){
 return Number.isFinite(entry.queuedAt)&&Number.isFinite(now)?Math.max(0,now-entry.queuedAt):0;
}
function validRating(entry){
 return entry.rating!=null&&entry.rating!==''&&Number.isFinite(Number(entry.rating))&&Number(entry.rating)>=0;
}
function allowedGap(waitMs){
 if(waitMs<SAME_TIER_WAIT_MS)return 0;
 // Dois degraus apenas dentro do grupo Mestre/Lenda/Faraó, nunca para novatos.
 return waitMs>=ADVANCED_GROUP_WAIT_MS?2:1;
}
function canPair(a,b,now=Date.now()){
 if(!a||!b||Number(a.userId)===Number(b.userId)||Boolean(a.ranked)!==Boolean(b.ranked))return false;
 if(!a.ranked)return true;
 if(!validRating(a)||!validRating(b))return false;
 const ta=tierIndex(a.rating),tb=tierIndex(b.rating),gap=Math.abs(ta-tb);
 if(gap===0)return true;
 // O jogador que entrou há menos tempo também precisa autorizar a expansão.
 const waited=Math.min(waitFor(a,now),waitFor(b,now));
 if(gap>allowedGap(waited))return false;
 if(gap===1)return waited>=FULL_NEIGHBOR_WAIT_MS||Math.abs(Number(a.rating)-Number(b.rating))<=INITIAL_NEIGHBOR_POINT_GAP;
 return waited>=ADVANCED_GROUP_WAIT_MS&&ta>=3&&tb>=3&&gap===2;
}
function pairScore(a,b,now){
 if(!a.ranked)return 0;
 const gap=Math.abs(Number(a.rating?? 0)-Number(b.rating?? 0));
 const tierGap=Math.abs(tierIndex(a.rating)-tierIndex(b.rating));
 const waited=Math.max(waitFor(a,now),waitFor(b,now));
 // Antiguidade só desempata/prioriza pares JÁ permitidos; nunca libera patentes proibidas.
 if(waited>=180_000)return -1_000_000-Math.floor(waited/1000)+Math.min(gap,100_000)/100_000;
 return tierGap*10_000+Math.min(gap,9_000)-Math.min(900,Math.floor(waited/1000)*12);
}
function pickOpponent(queue,entry,now=Date.now()){
 let best=-1,score=Infinity,oldest=Infinity;
 for(let i=0;i<queue.length;i++){
  const candidate=queue[i];
  if(!canPair(candidate,entry,now))continue;
  const candidateScore=pairScore(entry,candidate,now);
  const arrival=Number(candidate.queuedAt??now);
  if(candidateScore<score||(candidateScore===score&&arrival<oldest)){
   best=i;score=candidateScore;oldest=arrival;
  }
 }
 return best;
}
function pickWaitingPair(queue,now=Date.now()){
 let chosen=null;
 for(let i=0;i<queue.length;i++)for(let j=i+1;j<queue.length;j++){
  if(!canPair(queue[i],queue[j],now))continue;
  const score=pairScore(queue[i],queue[j],now);
  const waited=Math.min(Number(queue[i].queuedAt),Number(queue[j].queuedAt));
  if(!chosen||score<chosen.score||(score===chosen.score&&waited<chosen.waited))chosen={i,j,gap:queue[i].ranked?Math.abs(Number(queue[i].rating)-Number(queue[j].rating)):0,waited,score};
 }
 return chosen;
}
module.exports={SAME_TIER_WAIT_MS,FULL_NEIGHBOR_WAIT_MS,ADVANCED_GROUP_WAIT_MS,INITIAL_NEIGHBOR_POINT_GAP,RANK_TIER_RESTRICTION_ENABLED,tierIndex,allowedGap,canPair,pairScore,pickOpponent,pickWaitingPair};
