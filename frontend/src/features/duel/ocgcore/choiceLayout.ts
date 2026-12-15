import type {DuelState,DuelChoiceCandidate} from '@/features/duel/types/duel.types';
import {buildChoiceLayout} from '../utils/choiceFieldLayout';
import type {Option} from './model';

/** Adapt only legal private prompt indices to the board mirror. Do not infer targets or disclose hidden cards. */
export function buildPromptChoiceLayout(view:DuelState,list:Option[]) {
 const refs=list.map(o=>o.card??o);
 const key=(r:typeof refs[number])=>`${r.controller}:${r.location}:${r.sequence}`;
 const counts=new Map<string,number>();
 for(const r of refs)counts.set(key(r),(counts.get(key(r))??0)+1);
 const mirrored=new Set<number>();
 const candidates:DuelChoiceCandidate[]=[];
 refs.forEach((r,i)=>{
  if((r.controller!==0&&r.controller!==1)||r.sequence===undefined||!Number.isInteger(r.sequence)||r.sequence<0||counts.get(key(r))!==1)return;
  const zone=r.location===4&&r.sequence<5?'monster':r.location===8&&r.sequence<5?'spell':r.location===8&&r.sequence===5?'fieldSpell':null;
  if(!zone)return;
  const ownerId=Number(view.playerOrder[r.controller]);const player=view.players[String(ownerId)];
  if(!player)return;
  const card=zone==='monster'?player.field.monsters[r.sequence]:zone==='spell'?player.field.spells[r.sequence]:player.field.fieldSpell;
  // If a slot is absent or identity differs, the original image list is the safe fallback.
  if(!card|| (list[i]?.code>0 && Number(card.id)!==list[i].code))return;
  const hidden=Boolean(card.hidden||(card.faceDown&&ownerId!==Number(view.viewerId))||!list[i]?.code);
  candidates.push({choiceId:String(i),ownerId,ref:{ownerId,zone,slot:r.sequence},hidden});mirrored.add(i);
 });
 return {...buildChoiceLayout(view,candidates),mirrored};
}
