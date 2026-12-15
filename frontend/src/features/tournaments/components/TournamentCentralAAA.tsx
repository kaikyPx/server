import { useMemo, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Crown, History, Radio, ScrollText, Sparkles, Trophy, Users, Zap, RefreshCw } from 'lucide-react';
import type { TournamentCalendarItem, TournamentListItem, TournamentTab } from '../types/tournaments.types';
import { groupCalendar, monthCells, shiftMonth, tournamentDateKey, TOURNAMENT_ZONE } from '../utils/calendar';
const ART = '/assets/tournaments/central-aaa/';
const CATEGORIES = [
  {key:'weekly', label:'Semanais', icon:CalendarDays},
  {key:'monthly', label:'Mensais', icon:CalendarRange},
  {key:'flash', label:'Modo Blitz', icon:Zap},
  {key:'special', label:'Especiais', icon:Sparkles},
] as const;
const categoryLabel = (key?: string) => CATEGORIES.find(c=>c.key===key)?.label || 'Torneio';
const categoryClass = (key?: string) => CATEGORIES.some(c=>c.key===key) ? key : 'weekly';
export function TournamentCentralNavigation({tab, items, championCount, onSelect, onRefresh, refreshing}: {tab:TournamentTab;items:TournamentListItem[];championCount?:number;onSelect:(tab:TournamentTab)=>void;onRefresh:()=>void;refreshing:boolean}) {
  const inCategory = CATEGORIES.some(c=>c.key===tab);
  const sections = [
    {key:'history', title:'Histórico', subtitle:'Torneios encerrados', icon:History, count:items.filter(t=>t.status==='completed').length},
    {key:'live', title:'Ao vivo', subtitle:'Torneios ao vivo', icon:Radio, count:items.filter(t=>t.status==='live').length},
    {key:'champions', title:'Hall dos Campeões', subtitle:'Todos os campeões', icon:Crown, count:championCount},
  ] as const;
  return <>
    <div className="tca-tools">
      <button type="button" className="tca-metal" aria-pressed={tab==='registered'} onClick={()=>onSelect('registered')}><Users/> Meus torneios</button>
      <button type="button" className="tca-metal" aria-pressed={tab==='season'} onClick={()=>onSelect('season')}><Trophy/> Temporada e ranking</button>
      <button type="button" className="tca-metal tca-refresh" id="tournament-refresh-btn" disabled={refreshing} onClick={onRefresh}><RefreshCw/> {refreshing?'Atualizando…':'Atualizar'}</button>
      <button type="button" className="tca-metal tca-rules" aria-pressed={tab==='rules'} onClick={()=>onSelect('rules')}><ScrollText/> Regulamento</button>
    </div>
    <nav className="tca-portals" aria-label="Central de Torneios">
      <div className={`tca-portal tca-categories${inCategory?' is-active':''}`}>
        <button type="button" className="tca-portal-title tca-metal" aria-pressed={inCategory} onClick={()=>onSelect(inCategory?tab:'weekly')}><Trophy/> Torneios</button>
        <div className="tca-category-list">
          {CATEGORIES.map(({key,label,icon:Icon})=><button key={key} type="button" data-tc-tab={key} aria-pressed={tab===key} onClick={()=>onSelect(key)} className={`tca-category tca-${key}`}><Icon/><span>{label}</span><ChevronRight size={15}/></button>)}
        </div>
      </div>
      {sections.map(({key,title,subtitle,icon:Icon,count})=><button key={key} type="button" data-tc-tab={key} aria-pressed={tab===key} onClick={()=>onSelect(key)} className={`tca-portal tca-${key}${tab===key?' is-active':''}`}>
        <span className="tca-portal-title tca-metal"><Icon/>{title}</span>
        <span className="tca-portal-picture"><img src={`${ART}${key}.webp`} alt="" aria-hidden="true" loading="lazy"/><span className="tca-portal-caption"><strong>{subtitle}</strong>{count!==undefined&&<small>{count} {key==='champions'?'campeões':count===1?'evento':'eventos'}</small>}</span></span>
      </button>)}
    </nav>
  </>;
}
export function TournamentMonthCalendar({items,onOpenTournament,loading=false,error=false,initialDate}: {items:TournamentCalendarItem[];onOpenTournament:(id:number)=>void;loading?:boolean;error?:boolean;initialDate?:string}) {
  const today=tournamentDateKey(new Date())!;
  const [month,setMonth]=useState((initialDate || today).slice(0,7));
  const [selected,setSelected]=useState<string|null>(initialDate || today);
  const groups=useMemo(()=>groupCalendar(items),[items]);
  const cells=useMemo(()=>monthCells(month),[month]);
  const chosen=selected ? groups.get(selected)||[] : [];
  const monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
  const dateLabel=selected ? new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${selected}T12:00:00Z`)) : '';
  const move=(delta:number)=>{setMonth(m=>shiftMonth(m,delta));setSelected(null);};
  return <section className="tca-calendar" id="tournament-circuit-calendar" aria-label="Calendário de torneios">
    <header className="tca-calendar-title"><CalendarDays/><div><h2>Calendário</h2><small>PROGRAMAÇÃO DE TORNEIOS · HORÁRIO DE BRASÍLIA</small></div></header>
    <div className="tca-calendar-layout">
      <div className="tca-calendar-main">
        <div className="tca-month-controls"><button type="button" className="tca-metal" aria-label="Mês anterior" onClick={()=>move(-1)}><ChevronLeft/></button><h3 aria-live="polite">{monthLabel}</h3><button type="button" className="tca-metal" aria-label="Próximo mês" onClick={()=>move(1)}><ChevronRight/></button><button type="button" className="tca-today" onClick={()=>{setMonth(today.slice(0,7));setSelected(today);}}>Hoje</button></div>
        <div className="tca-weekdays" aria-hidden="true">{['DOM','SEG','TER','QUA','QUI','SEX','SÁB'].map(day=><span key={day}>{day}</span>)}</div>
        <div className="tca-days">{cells.map(cell=>{const events=groups.get(cell.key)||[];return <button type="button" key={cell.key} className={`tca-day${cell.inMonth?'':' outside'}${cell.key===today?' today':''}${selected===cell.key?' selected':''}`} aria-pressed={selected===cell.key} aria-label={`${cell.key}, ${events.length} ${events.length===1?'torneio':'torneios'}`} onClick={()=>{setSelected(cell.key);if(!cell.inMonth)setMonth(cell.key.slice(0,7));}}><span className="tca-day-number">{cell.day}</span>{events.slice(0,2).map(e=><span key={e.id} className={`tca-event-chip tca-${categoryClass(e.category)}`} title={e.title}>{categoryLabel(e.category)}</span>)}{events.length>2&&<span className="tca-extra">+{events.length-2}</span>}</button>})}</div>
        <div className="tca-legend">{CATEGORIES.map(({key,label})=><span key={key} className={`tca-${key}`}><i/>{label}</span>)}</div>
        {loading?<p className="tca-day-message">Carregando programação…</p>:error?<p className="tca-day-message">Não foi possível atualizar o calendário. Use Atualizar para tentar novamente.</p>:selected?<div className="tca-day-detail" aria-live="polite"><h4>{dateLabel}</h4>{!chosen.length?<p>Nenhum torneio agendado para este dia.</p>:chosen.map(e=><button key={e.id} type="button" className={`tca-day-event tca-${categoryClass(e.category)}`} onClick={()=>onOpenTournament(e.id)}><time>{new Date(e.startsAt!).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:TOURNAMENT_ZONE})}</time><span><strong>{e.title}</strong><small>{categoryLabel(e.category)} · {e.participants}/{e.maxPlayers} vagas{e.status==='live'?' · Ao vivo':''}</small></span><ChevronRight/></button>)}</div>:<p className="tca-day-message">Escolha um dia para consultar os torneios.</p>}
      </div>
      <div className="tca-calendar-art" aria-hidden="true"><img src={`${ART}calendar.webp`} alt="" loading="lazy"/><span>O DESTINO É DECIDIDO NA ARENA</span></div>
    </div>
  </section>;
}
