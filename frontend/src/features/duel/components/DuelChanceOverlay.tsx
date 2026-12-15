import { useCallback, useEffect, useRef, useState } from 'react';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { duelAudio } from '@/features/duel/utils/duelAudio';
import type { DuelChanceRoll, DuelDeclaration } from '@/features/duel/types/duel.types';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';
import './duel-public-fx.css';

const DURATION_MS = 2000;
const REVEAL_MS = 1300;
const DECLARATION_MS = 3000;
const LOW_FX_DURATION_MS = 1500;
// Legacy logs use duel-event; the native adapter uses duel-revision-event.
const validId = (id:unknown) => typeof id==='string' && /^\d+-\d+(?:-\d+)?$/.test(id);
export function isValidChanceRoll(raw: DuelChanceRoll | null | undefined): raw is DuelChanceRoll {
  if (!raw || !validId(raw.id) || (raw.kind !== 'coin' && raw.kind !== 'dice')) return false;
  if (!Array.isArray(raw.outcomes) || raw.outcomes.length === 0 || raw.outcomes.length > 255) return false;
  return raw.kind === 'coin'
    ? raw.outcomes.every(value => value === 'heads' || value === 'tails')
    : raw.outcomes.every(value => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 6);
}
function isDeclaration(raw:DuelDeclaration|undefined):raw is DuelDeclaration {
  return !!raw&&validId(raw.id)&&Array.isArray(raw.labels)&&raw.labels.length>0&&raw.labels.every(x=>typeof x==='string'&&x.length>0)&&typeof raw.title==='string';
}
type Notice={kind:'roll';data:DuelChanceRoll}|{kind:'declaration';data:DuelDeclaration};
const resultText=(roll:DuelChanceRoll,outcome:DuelChanceRoll['outcomes'][number])=>roll.kind==='coin'?(outcome==='heads'?'CARA':'COROA'):String(outcome);

/** Public results only. Sequential non-blocking notices; the server remains authoritative. */
export function DuelChanceOverlay({localizeName=(name:string)=>name}:{localizeName?:(name:string)=>string} = {}) {
  const duelId = useDuelStore(s => s.duelState?.duelId ?? null);
  const revision = useDuelStore(s => s.duelState?.ocgRevision);
  const log = useDuelStore(s => s.duelState?.log);
  const viewerId=useDuelStore(s=>s.duelState?.viewerId);
  const lowFx = useDuelStore(s => s.lowFx);
  const [current, setCurrent] = useState<{ notice:Notice; revealed:boolean } | null>(null);
  const tracked=useRef<{duel:number;revision:number|undefined}|null>(null);
  const knownIds = useRef(new Set<string>());
  const queue = useRef<Notice[]>([]);
  const active = useRef(false);
  const revealTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const lowFxRef = useRef(lowFx);lowFxRef.current=lowFx;
  const clearTimers = useCallback(() => {
    if(revealTimer.current!==null)window.clearTimeout(revealTimer.current);
    if(closeTimer.current!==null)window.clearTimeout(closeTimer.current);
    revealTimer.current=closeTimer.current=null;
  },[]);
  const showNext = useCallback(() => {
    if(active.current)return;
    const notice=queue.current.shift();if(!notice)return;
    active.current=true;
    const immediate=lowFxRef.current||notice.kind==='declaration';
    if(notice.kind==='roll'&&notice.data.kind==='coin')duelAudio.playEffect('coinToss');
    setCurrent({notice,revealed:immediate});
    if(!immediate)revealTimer.current=window.setTimeout(()=>{revealTimer.current=null;setCurrent(prev=>prev?.notice.data.id===notice.data.id?{...prev,revealed:true}:prev);},REVEAL_MS);
    closeTimer.current=window.setTimeout(()=>{closeTimer.current=null;active.current=false;setCurrent(null);showNext();},notice.kind==='declaration'?DECLARATION_MS:immediate?LOW_FX_DURATION_MS:DURATION_MS);
  },[]);
  useEffect(()=>{
    const notices:Notice[]=[];
    for(const entry of log??[]){if(isValidChanceRoll(entry.chanceRoll))notices.push({kind:'roll',data:entry.chanceRoll});if(isDeclaration(entry.declaration))notices.push({kind:'declaration',data:entry.declaration});}
    const old=tracked.current;
    if(!duelId||old?.duel!==duelId||(revision!==undefined&&old.revision!==undefined&&(revision<old.revision||revision>old.revision+1))){
      clearTimers();active.current=false;queue.current=[];knownIds.current=new Set(notices.map(n=>n.data.id));setCurrent(null);
      tracked.current=duelId?{duel:duelId,revision}:null;return;
    }
    tracked.current={duel:duelId,revision};
    for(const n of notices){if(knownIds.current.has(n.data.id))continue;knownIds.current.add(n.data.id);queue.current.push(n);}
    if(knownIds.current.size>250)knownIds.current=new Set([...knownIds.current].slice(-150));
    if(queue.current.length>64)queue.current=queue.current.slice(-64);
    showNext();
  },[duelId,revision,log,clearTimers,showNext]);
  useEffect(()=>()=>{clearTimers();active.current=false;queue.current=[];},[clearTimers]);
  useEffect(()=>{if(lowFx&&revealTimer.current!==null){window.clearTimeout(revealTimer.current);revealTimer.current=null;setCurrent(prev=>prev?{...prev,revealed:true}:prev);}},[lowFx]);
  const notice=current?.notice;
  const actor=notice?.data.playerId===viewerId?'Você':'Adversário';
  return <div id="duel-chance-overlay" className={`duel-chance-overlay${current?'':' hidden'}${lowFx?' md-public-low-fx':''}`} role="status" aria-live="polite" aria-atomic="true" aria-label="Resultado de efeito">
    {notice?.kind==='declaration'?<div className="duel-chance-panel md-declaration-panel">
      <span className="duel-chance-kicker">{actor.toUpperCase()} · DECLARAÇÃO</span>
      <strong className="duel-chance-card-name">{notice.data.title}</strong>
      {notice.data.imageUrl?<img className="md-declared-card" src={notice.data.imageUrl} alt="" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none';}}/>:null}
      <strong className="md-declaration-value">{notice.data.labels.map(label=>notice.data.title==='Nome da carta'?localizeName(label):label).join(' · ')}</strong>
    </div>:notice?.kind==='roll'?<div className="duel-chance-panel">
      <span className="duel-chance-kicker">{notice.data.kind==='coin'?'LANÇAMENTO DE MOEDA':'LANÇAMENTO DE DADO'}</span>
      <strong className="duel-chance-card-name">{actor}{notice.data.cardName?` · ${notice.data.cardName}`:''}</strong>
      {notice.data.outcomes.length<=6?<div className="duel-chance-row md-public-roll-row">
        {notice.data.outcomes.map((outcome,idx)=><div key={`${notice.data.id}-${idx}`} className={`duel-chance-item duel-chance-${notice.data.kind} ${current?.revealed?'is-revealed':'is-spinning'}`}>
          <div className="duel-chance-symbol">{current?.revealed?(notice.data.kind==='dice'?['⚀','⚁','⚂','⚃','⚄','⚅'][Number(outcome)-1]:outcome==='heads'?'☀':'☾'):<DuelIcon src={notice.data.kind==='coin'?DUEL_ARENA_ICONS.coin:DUEL_ARENA_ICONS.dice} className="md-chance-icon"/>}</div>
          <strong className="duel-chance-result">{current?.revealed?resultText(notice.data,outcome):''}</strong>
        </div>)}
      </div>:<div className="md-many-rolls">{current?.revealed?notice.data.outcomes.map(x=>resultText(notice.data,x)).join(' · '):`Lançando ${notice.data.outcomes.length} resultados…`}</div>}
    </div>:null}
  </div>;
}
