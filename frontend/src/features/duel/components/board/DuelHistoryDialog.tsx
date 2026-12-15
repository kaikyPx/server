import { useEffect, useRef, useState } from 'react';
import { getSocket } from '@/lib/socket';
import './duel-history.css';

type Card={id?:number;name?:string;label:string;player?:number;imageUrl?:string;fallbackImageUrl?:string};
type Entry={seq:number;turn:number;title:string;player?:number;card?:Card;targets?:Card[];detail?:string;effect?:string;cardText?:string};
type Page={ok:boolean;entries?:Entry[];hasOlder?:boolean;truncated?:boolean;error?:string};
const BACK='/assets/cards/metaduel-card-back.svg';
function HistoryCard({card,ownSeat}:{card:Card;ownSeat:number}){
 const name=card.name||card.label;
 return <div className="md-history-card">{card.label!=='Pontos de Vida do adversário'&&<img alt="" width={46} height={67} loading="lazy" decoding="async" referrerPolicy="no-referrer" src={card.id?(card.imageUrl||`/api/deck-share-art/${card.id}`):BACK} onError={e=>{const next=card.id&&card.fallbackImageUrl&&e.currentTarget.getAttribute('src')!==card.fallbackImageUrl?card.fallbackImageUrl:BACK;if(e.currentTarget.getAttribute('src')!==next)e.currentTarget.src=next;}}/>}<span>{name}{card.player!==undefined&&<small>{card.player===ownSeat?'Seu campo/área':'Área do adversário'}</small>}{card.name&&card.label!==card.name&&<small>{card.label}</small>}</span></div>;
}
/** Only mounted while the player is inspecting the current duel. No storage or action writes. */
export function DuelHistoryDialog({duelId,revision,ownSeat,onClose}:{duelId:number;revision:number;ownSeat:number;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [page,setPage]=useState<Page|null>(null);
 const [before,setBefore]=useState<number|undefined>(undefined);
 const [reload,setReload]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();},[]);
 // A historical page stays fixed while the current game progresses. Only the newest page refreshes.
 const liveRevision=before===undefined?revision:0;
 useEffect(()=>{
  let cancelled=false;
  const timer=window.setTimeout(()=>{
   const socket=getSocket();setLoading(true);setError('');
   if(!socket.connected){setLoading(false);setError('Conexão indisponível. Tente novamente após reconectar.');return;}
   socket.timeout(5000).emit('duel:history',{duelId,...(before!==undefined?{before}:{})},(err:Error|null,result:Page|undefined)=>{
    if(cancelled)return;
    setLoading(false);
    if(err||!result?.ok){setError(result?.error||'Não foi possível carregar os logs.');return;}
    setPage(result);
   });
  },180);
  return ()=>{cancelled=true;window.clearTimeout(timer);};
 },[duelId,before,liveRevision,reload]);
 const entries=page?.entries||[];
 const who=(seat:number)=>seat===ownSeat?'Você':'Adversário';
 return <dialog ref={dialog} className="md-history-dialog" aria-labelledby="md-history-title" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===dialog.current)onClose();}}>
  <section className="md-history-panel">
   <header><div><span className="md-history-kicker">META DUEL · REGISTRO DE BATALHA</span><h2 id="md-history-title">Logs do duelo</h2></div><button type="button" aria-label="Fechar logs" className="md-history-close" onClick={onClose} autoFocus>×</button></header>
   <p className="md-history-note">Histórico temporário. O cronômetro continua correndo. Os registros são apagados ao fim da partida.</p>
   <nav aria-label="Páginas dos logs"><button type="button" disabled={loading||!page?.hasOlder||!entries.length} onClick={()=>{setLoading(true);setBefore(entries[0].seq);}}>Anteriores</button><button type="button" disabled={loading||before===undefined} onClick={()=>{setLoading(true);setBefore(undefined);}}>Mais recentes</button><button type="button" disabled={loading} onClick={()=>{setLoading(true);setReload(n=>n+1);}}>Atualizar</button></nav>
   {error&&<p role="alert" className="md-history-error">{error}</p>}
   {page?.truncated&&<p className="md-history-note">Mostrando os registros mais recentes (limite de 2.000 eventos).</p>}
   <div className="md-history-rows" aria-busy={loading} tabIndex={0} aria-label="Eventos do duelo">
    {!entries.length&&<p className="md-history-empty">{loading?'Carregando registros…':'Nenhum registro disponível.'}</p>}
    {[...entries].reverse().map(row=><article key={row.seq} className="md-history-row"><div className="md-history-row-head"><strong>{row.title}</strong><small>Turno {row.turn}{row.player!==undefined?` · ${who(row.player)}`:''}</small></div>{row.detail&&<p>{row.detail}</p>}{row.card&&<HistoryCard card={row.card} ownSeat={ownSeat}/>}{row.effect&&<p className="md-history-effect">{row.effect}</p>}{row.cardText&&<details><summary>Texto da carta (efeito específico não informado)</summary><p>{row.cardText}</p></details>}{!!row.targets?.length&&<div className="md-history-targets"><span>{row.title.includes('reveladas')?'Cartas reveladas':'Alvos / cartas envolvidas'}</span>{row.targets.map((c,i)=><HistoryCard key={i} card={c} ownSeat={ownSeat}/>)}</div>}</article>)}
   </div>
   <footer><button type="button" onClick={onClose}>Voltar ao duelo</button></footer>
  </section>
 </dialog>;
}
