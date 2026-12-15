import type { DuelState } from '../types/duel.types';
import type { Prompt } from './model';

// Essenciais é o padrão; Todas é uma escolha limitada ao duelo atual.
export function essentialResponsesEnabled(duelId: number | null | undefined, allResponsesDuelId: number | null): boolean {
  return duelId != null && allResponsesDuelId !== duelId;
}

export function toggleAllResponsesDuel(duelId: number | null | undefined, allResponsesDuelId: number | null): number | null {
  if (duelId == null) return allResponsesDuelId;
  return allResponsesDuelId === duelId ? null : duelId;
}

// Only optional free-chain windows, never a forced or engine-recommended effect.
// Native timing flags: routine phase transitions, set, position change, draw and
// completed chain. Summons, attacks, damage, destruction and other events remain.
const ROUTINE=0x1|0x2|0x4|0x8|0x10|0x200|0x400|0x800|0x8000|0x10000|0x200000|0x1000000|0x4000000;
export function mayAutoPassFreeResponse(p: Prompt|null, view: DuelState): boolean {
  // Repeat evidence is generated only by the authenticated native session.
  // Keep the declaration, new options, chains, recommended and forced effects.
  if(p?.kind==='chainPrompt'&&p.forced===false&&p.specialCount===0&&
     view.status==='active'&&view.phase==='BATTLE'&&view.ocgWaitingPlayerId===view.viewerId&&Number.isInteger(view.ocgRevision)&&
     view.ocgVisual?.attack&&!view.chain?.links?.length&&!view.ocgVisual?.chains?.length&&
     Array.isArray(p.options)&&p.options.length>0&&p.options.every(o=>o.mode===0)&&
     typeof p.timing==='number'&&typeof p.opponentTiming==='number'&&[0,0x1000000].includes(p.timing|p.opponentTiming)){
    const info=p.attackResponse as {stage?:string;repeat?:boolean}|undefined;
    if(info?.repeat===true&&['declaration','beforeDamage','damage'].includes(info.stage??''))return true;
  }
  if(!p || p.kind!=='chainPrompt' || p.forced!==false || p.specialCount!==0 ||
     !Array.isArray(p.options) || !p.options.length || !p.options.every(o=>o.mode===0) || view.chain || view.ocgVisual?.attack || view.ocgVisual?.chains?.length ||
     view.status!=='active' || view.ocgWaitingPlayerId!==view.viewerId || !Number.isInteger(view.ocgRevision))return false;
  if(typeof p.timing!=='number'||typeof p.opponentTiming!=='number'||!Number.isInteger(p.timing)||!Number.isInteger(p.opponentTiming)||p.timing<0||p.timing>0xffffffff||p.opponentTiming<0||p.opponentTiming>0xffffffff)return false;
  if(!['DRAW','STANDBY','MAIN1','BATTLE','MAIN2'].includes(view.phase))return false;
  // End Phase always offers every valid response, even free-chain cards.
  const timing=p.timing|p.opponentTiming;
  // TO_HAND alone may be a search, not a routine draw.
  return (timing & ~ROUTINE)===0 && (!(timing&0x200000)||Boolean(timing&0x10000));
}
