import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useState, type ReactNode, type CSSProperties } from 'react';
import type { TournamentMatch } from '../types/tournaments.types';

const finished = (m: TournamentMatch) => ['completed','bye','forfeit','cancelled'].includes(m.status);
export function activeRound(matches: TournamentMatch[]): number {
  const main = matches.filter(m => m.bracketType !== 'third_place');
  const unresolved = main.filter(m => !finished(m));
  return unresolved.length ? Math.min(...unresolved.map(m => m.round)) : Math.max(0, ...main.map(m => m.round));
}
export function nextMatch(match: TournamentMatch, matches: TournamentMatch[]) {
  if (!match.matchNumber || match.bracketType === 'third_place') return undefined;
  return matches.find(m => m.bracketType !== 'third_place' && m.round === match.round + 1 && m.matchNumber === Math.ceil(match.matchNumber! / 2));
}
export function roundTitle(round: number, finalRound: number) {
  const remaining = finalRound-round;
  return remaining === 0 ? 'Grande final' : remaining === 1 ? 'Semifinais' : remaining === 2 ? 'Quartas de final' : remaining === 3 ? 'Oitavas de final' : `Rodada ${round}`;
}
export function TournamentBracketAAA({ matches, renderMatch, champion, trophy, live }: { matches: TournamentMatch[]; renderMatch: (match:TournamentMatch)=>ReactNode; champion:string; trophy:string; live:boolean }) {
  const [all,setAll] = useState(false);
  const main=matches.filter(m=>m.bracketType!=='third_place');
  const rounds=[...new Set(main.map(m=>m.round))].sort((a,b)=>a-b);
  const finalRound=rounds.at(-1) || 1;
  const current=activeRound(main);
  const visible=rounds.filter(r=>all || !live || r>=current);
  const first=visible[0] || 1;
  const rows=Math.max(1,...main.filter(m=>m.round===first).map((m,i)=>m.matchNumber || i+1));
  // A chave é posicionada pelo matchNumber oficial. Cada rodada reúne dois slots da anterior.
  return <>
    <div className="ta-bracket-tools"><span>Chave principal · {roundTitle(current,finalRound)}</span>{live && current>rounds[0] && <button type="button" className="btn btn-outline btn-small" onClick={()=>setAll(v=>!v)}>{all?'Focar rodada atual':'Ver todas as rodadas'}</button>}</div>
    <div className="ta-bracket-scroll" role="region" aria-label="Chaveamento eliminatório do torneio" tabIndex={0}>
      <div className="ta-bracket-flow" style={{'--ta-bracket-rows':rows} as CSSProperties}>
        {visible.map(round=> {
          const list=main.filter(m=>m.round===round).sort((a,b)=>(a.matchNumber||0)-(b.matchNumber||0));
          const span=2**(round-first);
          return <section key={round} className="ta-round"><h4><small>ETAPA {round}</small>{roundTitle(round,finalRound)}</h4><div className="ta-round-grid">
            {list.map((m,i)=> { const pos=m.matchNumber || i+1;return <div className="ta-match-slot" key={m.id} style={{gridRow:`${(pos-1)*span+1} / span ${span}`}}>{renderMatch(m)}</div>; })}
          </div></section>;
        }).flatMap((column,i)=> {
          const round=visible[i];if(i===visible.length-1)return [column];
          const span=2**(round-first); const list=main.filter(m=>m.round===round);
          return [column,<div className="ta-connector" key={`link-${round}`} aria-hidden="true"><div/><svg viewBox={`0 0 32 ${rows*100}`} preserveAspectRatio="none">{list.map(m=> {const target=nextMatch(m,main);if(!m.matchNumber || !target?.matchNumber)return null;const y=(m.matchNumber-.5)*span*100;const end=(target.matchNumber-.5)*span*200;return <path key={m.id} d={`M0 ${y} H16 V${end} H32`} vectorEffect="non-scaling-stroke"/>;})}</svg></div>];
        })}
        <section className="ta-champion"><h4>Campeão</h4><div><img src={trophy} alt="Troféu do campeão" loading="lazy"/><strong>{<PlayerName name={champion}/>}</strong><small>{champion==='A definir'?'Aguardando resultado oficial':'Campeão do torneio'}</small></div></section>
      </div>
    </div>
  </>;
}
