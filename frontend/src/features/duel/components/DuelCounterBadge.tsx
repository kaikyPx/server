import {useEffect,useRef,useState} from 'react';
import {useDuelStore} from '@/features/duel/store/duel.store';
import type {DuelCard} from '@/features/duel/types/duel.types';
import type {FieldRef} from '../ocgcore/visual';

// Counts come from the authoritative snapshot, deltas from explicit public events.
export function DuelCounterBadge({card,slot}:{card:DuelCard|null|undefined;slot:FieldRef}){
  const duelId=useDuelStore(s=>s.duelState?.duelId);
  const revision=useDuelStore(s=>s.duelState?.ocgRevision);
  const events=useDuelStore(s=>s.duelState?.ocgVisual?.events);
  const lowFx=useDuelStore(s=>s.lowFx);
  const visible=!!card&&!card.hidden&&!card.faceDown;
  const turns=visible?card?.turnCounter:undefined;
  const limit=card?.turnCounterLimit;
  const turnsLabel=turns===undefined?null:limit?`${Math.max(0,limit-turns)}/${limit} turnos restantes`:`Turnos: ${turns}`;
  const counters=visible?(card.counters??[]):[];
  const total=counters.reduce((sum,c)=>sum+c.count,0);
  const details=counters.map(c=>`${c.count} ${c.type===1?'contador(es) de Magia':'contador(es)'}`).join(', ');
  const prev=useRef<{duelId:number|undefined;revision:number|undefined;cardId:string|undefined}|null>(null);
  const [delta,setDelta]=useState<{id:number;label:string}|null>(null);
  const timer=useRef<number|undefined>(undefined);
  useEffect(()=>{
    const old=prev.current;const cardId=visible?card?.instanceId:undefined;
    prev.current={duelId,revision,cardId};
    if(!visible||!old||old.duelId!==duelId||old.cardId!==cardId||old.revision!==revision){window.clearTimeout(timer.current);setDelta(null);}
    if(!visible||!old||old.duelId!==duelId||revision===undefined||old.revision===undefined||revision!==old.revision+1)return;
    const matches=(events??[]).filter(e=>e.kind==='counter'&&e.card&&e.card.controller===slot.controller&&e.card.location===slot.location&&e.card.sequence===slot.sequence);
    let adds=0,removes=0;for(const e of matches){if(e.kind==='counter'){if(e.action==='add')adds+=e.count;else removes+=e.count;}}
    if(!adds&&!removes)return;
    window.clearTimeout(timer.current);
    setDelta({id:revision,label:[adds?`+${adds}`:'',removes?`−${removes}`:''].filter(Boolean).join(' / ')});
    timer.current=window.setTimeout(()=>setDelta(null),1200);
  },[duelId,revision,events,visible,card?.instanceId,slot.controller,slot.location,slot.sequence]);
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  if(!visible||(!total&&!delta&&turns===undefined))return null;
  return <span className={`md-counter-mark${lowFx?' md-public-low-fx':''}`} aria-label={[details,turnsLabel].filter(Boolean).join(', ')} title={[details,turnsLabel].filter(Boolean).join(', ')}>
    {total>0?<span className="md-counter-total"><span aria-hidden="true">◆</span> {total}</span>:null}
    {turns!==undefined?<span className="md-counter-total md-turn-counter" aria-label={turnsLabel??undefined}>⌛ {limit?`${Math.max(0,limit-turns)}/${limit}`:turns}</span>:null}
    {delta?<span key={delta.id} className="md-counter-delta" aria-hidden="true">{delta.label}</span>:null}
  </span>;
}
