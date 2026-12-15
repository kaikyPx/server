import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Link} from 'react-router';
import {Crown,Shield,Swords,Trophy,Timer,ArrowUpRight,Gift,History,Search,ChevronLeft,ChevronRight,Target,TrendingUp,Mail,Info} from 'lucide-react';
import {apiClient} from '@/lib/api';
import {PlayerName} from '@/components/shared/player-name/PlayerName';
import {usePlayerAppearances} from '@/components/shared/cosmetics/cosmeticAppearance.store';
import type {AdminRewardPayload} from '@/features/admin/services/admin-content.service';
import type {PantheonHub,PantheonPlayer} from './types';
import {classRange,personalProgress,rankingPage,winRate} from './presentation';
import './pantheon.css';

const n=(v:number)=>v.toLocaleString('pt-BR');
const rewardPreview=(r:AdminRewardPayload)=>[r.coins?`${n(r.coins)} ouro`:'',r.diamonds?`${n(r.diamonds)} diamantes`:'',r.chips?`${n(r.chips)} fichas`:'',r.packSlug?`${r.packQuantity||1}× ${r.packSlug}`:'',r.cards?.length?`${r.cards.reduce((s,c)=>s+Number(c.quantity),0)} carta(s) específica(s)`:'',r.randomCards?.length?`${r.randomCards.reduce((s,c)=>s+Number(c.quantity),0)} cartas aleatórias`:'',r.cosmetics?.length?`${r.cosmetics.length} cosmético(s)`:''].filter(Boolean).join(' · ');
const classDescriptions:Record<string,string>={king:'O trono de um único duelista',pharaoh:'A elite dos duelistas',relic:'O poder das relíquias milenares',shadow:'Domínio dos Jogos das Sombras',elite:'Entre os grandes competidores',hunter:'Na busca pelas cartas lendárias',gladiator:'Forjado na Cidade das Batalhas',beginner:'O início de sua jornada'};

export default function PantheonPage(){
 const [selected,setSelected]=useState('');
 const [search,setSearch]=useState('');
 const [filter,setFilter]=useState('');
 const [page,setPage]=useState(1);
 const [openPanel,setOpenPanel]=useState<'ladder'|'rewards'|null>(null);
 const q=useQuery({queryKey:['pantheon',selected],queryFn:()=>apiClient.get<PantheonHub>(`/api/pantheon${selected?`?season=${encodeURIComponent(selected)}`:''}`),refetchInterval:30000});
 const d=q.data;
 const cachedHub=useQueryClient().getQueryData<PantheonHub>(['pantheon','']);
 const seasons=d?.seasons||cachedHub?.seasons||[];
 const king=d?.players.find(p=>p.class_key==='king'),me=d?.me;
 const classes=d?.classes||[];
 const cls=classes.find(c=>c.key===(me?.class_key||'beginner'));
 const progress=personalProgress(classes,me);
 const result=rankingPage(d?.players||[],search,filter,page);
 const looks=usePlayerAppearances([...result.rows.map(p=>p.user_id),king?.user_id,me?.user_id]);
 const days=d?.season?Math.max(0,Math.ceil((new Date(d.season.endsAt).getTime()-Date.now())/86400000)):0;
 const finished=d?.season?.status==='finished';
 const date=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{timeZone:'America/Fortaleza'});
 function resetFilters(){setSearch('');setFilter('');setPage(1);}
 function togglePanel(panel:'ladder'|'rewards'){setOpenPanel(old=>old===panel?null:panel);}
 function chooseFilter(key:string){setFilter(filter===key?'':key);setPage(1);setOpenPanel(null);document.getElementById('ph-class-filter')?.focus();}
 function name(p:PantheonPlayer){return <Link to={`/perfil/${p.user_id}`} className="ph-name" data-md-cosmetic-color={looks[p.user_id]?.nickname_color||undefined}><span className="ph-avatar md-avatar-portrait" data-md-frame={looks[p.user_id]?.frame_key||undefined}>{p.avatarUrl?<img src={p.avatarUrl} alt="" loading="lazy" decoding="async"/>:p.username.slice(0,1)}</span><span className="ph-name-text"><PlayerName name={p.username} userId={p.user_id}/></span></Link>}
 return <section id="view-pantheon" className="view active ph-page ph-aaa">
  <div className="ph-dashboard ph-wide">
   <header className="ph-hero ph-frame">
    <div className="ph-brand"><span className="ph-kicker">METADUEL · CIRCUITO SUPREMO</span><h1>REINO DOS DUELISTAS</h1><p>O destino dos duelistas é escrito em batalha.</p></div>
    <div className="ph-throne"><span className="ph-throne-kicker"><Crown size={14}/> TRONO SUPREMO</span><img src="/assets/pantheon-emblems/king.webp" alt="" width="384" height="384"/><h2>Rei dos Jogos</h2>{king?<div className="ph-throne-owner">{name(king)}<strong>{n(Math.max(0,king.points))} PTS</strong></div>:<div className="ph-throne-owner"><b>{d?'Trono vago':'—'}</b><small>{d?'O líder deve alcançar 300 pontos':'Carregando classificação'}</small></div>}</div>
    <div className="ph-tags"><span><Swords size={15}/> +2 vitória PvP</span><span><Shield size={15}/> −1 derrota PvP · mínimo 0</span><span>+3 vitória em torneio</span><span>IA ranqueada +1 / −3</span><span><Timer size={15}/> 30 dias</span></div>
   </header>
   <section className="ph-panel ph-frame ph-season" aria-labelledby="ph-season-heading">
    <div className="ph-season-overview"><h2 id="ph-season-heading"><Timer size={18}/> Temporada</h2>
    <span className={`ph-season-status ${d?.season?.status==='active'?'is-live':''}`}>{!d?'Carregando':finished?'Encerrada':d.season?'Em andamento':'Aguardando abertura'}</span>
    <h3>{d?.season?.title||'Temporada ainda não iniciada'}</h3>
    {d?.season&&<><div className="ph-season-time"><strong>{finished?'—':days}</strong><span>{finished?'Temporada encerrada':'dias restantes'}</span></div><small>{date(d.season.startsAt)} – {date(d.season.endsAt)}</small></>}
    </div>
    <div className="ph-season-tools"><label className="ph-season-select"><History size={15}/> Histórico de temporadas<select value={selected} onChange={e=>{setSelected(e.target.value);resetFilters();setOpenPanel(null);}}><option value="">Atual / última</option>{seasons.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
    <div className="ph-panel-actions"><button type="button" className="ph-action ph-panel-toggle" disabled={!d} aria-expanded={openPanel==='ladder'} aria-controls={d?'ph-class-hierarchy':undefined} onClick={()=>togglePanel('ladder')}><Crown size={17}/> Hierarquia</button><button type="button" className="ph-action ph-panel-toggle" disabled={!d} aria-expanded={openPanel==='rewards'} aria-controls={d?'ph-season-rewards':undefined} onClick={()=>togglePanel('rewards')}><Gift size={17}/> Ver recompensas</button></div></div>
   </section>
   {q.isPending?<p className="ph-panel ph-loading" role="status">Carregando Reino dos Duelistas…</p>:!d?<div className="ph-panel ph-loading" role="alert">Não foi possível carregar. <button type="button" onClick={()=>void q.refetch()}>Tentar novamente</button></div>:<>
    <section className="ph-panel ph-frame ph-ladder" id="ph-class-hierarchy" hidden={openPanel!=='ladder'}><h2><Crown size={19}/> Hierarquia</h2><span className="ph-kicker">CLASSES DO REINO DOS DUELISTAS</span><p className="ph-hint">Selecione uma classe para filtrar a classificação.</p>
     <div className="ph-ladder-list">{[...classes].reverse().map(c=><button type="button" key={c.key} aria-pressed={filter===c.key} className={`ph-class ph-class-${c.key}${c.key===cls?.key?' ph-current':''}`} onClick={()=>chooseFilter(c.key)}><img src={`/assets/pantheon-emblems/${c.key}.webp`} alt="" width="384" height="384" decoding="async"/><span className="ph-class-copy"><b>{c.name}</b><small>{classRange(classes,c)}</small><span className="ph-class-description">{classDescriptions[c.key]}</span>{c.key===cls?.key&&<span className="ph-your-class">Sua classe</span>}</span>{filter===c.key&&<span className="ph-filter-mark" aria-hidden="true">✓</span>}</button>)}</div>
     <details className="ph-laws"><summary><Info size={16}/> Leis do Reino dos Duelistas</summary><p>Ranqueada PvP: vitória +2, derrota −1. Torneio disputado: vitória +3, derrota 0. Ranqueada contra IA: vitória +1, derrota −3. Apenas resultados confirmados após a atualização seguem as novas regras. Empates, treinos, casuais e resultados administrativos sem duelo não pontuam.</p><p>Desempate: vitórias, horário do último resultado e ID. Pontuação reinicia a cada temporada e nunca fica abaixo de zero.</p><p>O trono é exclusivo do líder com pelo menos 300 pontos. Os demais permanecem Faraó Lendário acima de 260 pontos.</p></details>
    </section>
    <section className="ph-panel ph-frame ph-rewards" id="ph-season-rewards" hidden={openPanel!=='rewards'} tabIndex={-1}><span className="ph-kicker">GLÓRIA E PRESTÍGIO</span><h2><Gift size={19}/> Premiações da temporada</h2><div className="ph-reward-list">{d.rewards.length?d.rewards.map(r=><article className="ph-reward" key={r.id}>{r.image_url?<img src={r.image_url} alt="" loading="lazy" decoding="async"/>:<span className="ph-gift-icon"><Trophy size={32}/></span>}<div><small className="ph-prize-criterion">{r.class_key?classes.find(c=>c.key===r.class_key)?.name:r.placement_from===r.placement_to?`${r.placement_from}º lugar`:`${r.placement_from}º – ${r.placement_to}º lugar`}</small><b>{r.title}</b><p>{r.items.map(i=>rewardPreview(i.reward)).concat(r.structures.map(s=>s.name)).filter(Boolean).join(' · ')||' '}</p></div></article>):<p className="ph-empty">Premiações ainda não cadastradas.</p>}</div><p className="ph-reward-note"><Mail size={17}/> Os prêmios são enviados pela Caixa de Recompensas ao final da temporada.</p><Link className="ph-action" to="/recompensas">Caixa de Recompensas <ArrowUpRight size={15}/></Link></section>
    <section className="ph-panel ph-frame ph-personal ph-ascension"><div className="ph-personal-top"><div className="ph-personal-player"><span className="ph-kicker">SUA ASCENSÃO</span>{me?name(me):<b>Seu progresso</b>}<small>{me?`#${me.placement} na temporada`:'Ainda sem partidas nesta temporada'}</small></div><div className="ph-personal-class"><img src={`/assets/pantheon-emblems/${cls?.key||'beginner'}.webp`} alt="" width="384" height="384"/><div><h2>{cls?.name||'Duelista Iniciante'}</h2><strong>{n(Math.max(0,me?.points||0))} PTS</strong></div></div></div>
     <div className="ph-progress"><div><span>{progress.label}</span><b>{progress.detail}</b></div><progress aria-label="Progresso para a próxima classe" value={progress.value} max={progress.max}/></div>
     <div className="ph-stats"><div><Swords size={18}/><span>Vitórias</span><b>{n(me?.wins||0)}</b></div><div><Shield size={18}/><span>Derrotas</span><b>{n(me?.losses||0)}</b></div><div><TrendingUp size={18}/><span>Saldo</span><b>{(me?.points||0)>0?'+':''}{n(Math.max(0,me?.points||0))}</b></div><div><Target size={18}/><span>Taxa de vitória</span><b>{winRate(me)}</b></div></div>
    </section>
    <section className="ph-panel ph-frame ph-standings" id="ph-standings"><div className="ph-section-heading"><div><span className="ph-kicker">SALÃO DOS DUELISTAS</span><h2><Trophy size={20}/> Classificação <small>TOP 100</small></h2></div><button type="button" className="ph-refresh" onClick={()=>void q.refetch()} disabled={q.isFetching}>{q.isFetching?'Atualizando…':'Atualizar'}</button></div>
     {q.isError&&<p className="ph-warning" role="status">Não foi possível atualizar. Exibindo o último resultado carregado.</p>}
     <div className="ph-filters"><label className="ph-search"><Search size={16}/><input value={search} placeholder="Buscar nickname" aria-label="Buscar duelista por nickname" onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><select id="ph-class-filter" value={filter} aria-label="Filtrar por classe" onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="">Todas as classes</option>{classes.map(c=><option key={c.key} value={c.key}>{c.name}</option>)}</select>{(search||filter)&&<button type="button" onClick={resetFilters}>Limpar</button>}</div>
     <div className="ph-table-wrap" tabIndex={0} role="region" aria-label="Tabela de classificação"><table><thead><tr><th scope="col">#</th><th scope="col">Duelista</th><th scope="col">Classe</th><th scope="col">V / D</th><th scope="col">Taxa</th><th scope="col">PTS</th></tr></thead><tbody>{result.rows.map(p=><tr key={p.user_id} className={`${p.class_key==='king'?'ph-king':''}${p.user_id===me?.user_id?' ph-my-row':''}`}><td><span className={`ph-placement ph-place-${p.placement}`}>{p.placement===1?<Crown size={15}/>:p.placement<=3?<Trophy size={14}/>:null}{p.placement}</span></td><td>{name(p)}</td><td><span className="ph-rank"><img src={`/assets/pantheon-emblems/${p.class_key}.webp`} alt="" loading="lazy" decoding="async"/>{classes.find(c=>c.key===p.class_key)?.name}</span></td><td>{n(p.wins)} / {n(p.losses)}</td><td>{winRate(p)}</td><td><b>{n(Math.max(0,p.points))}</b></td></tr>)}</tbody></table></div>
     {!result.total&&<p className="ph-empty">{d.players.length?'Nenhum duelista corresponde aos filtros.':'Nenhum resultado ranqueado PvP nesta temporada.'}</p>}
     <div className="ph-pagination"><small aria-live="polite">{result.total?`${result.start+1}–${result.start+result.rows.length} de ${result.total} duelistas`:'0 duelistas'}</small><div><button type="button" aria-label="Página anterior" disabled={result.page<=1} onClick={()=>setPage(result.page-1)}><ChevronLeft size={17}/></button><span>{result.page} / {result.pages}</span><button type="button" aria-label="Próxima página" disabled={result.page>=result.pages} onClick={()=>setPage(result.page+1)}><ChevronRight size={17}/></button></div></div>
    </section>
    <section className="ph-panel ph-frame ph-collection"><span className="ph-kicker">SEU LEGADO</span><h2><Trophy size={19}/> Minhas conquistas</h2><div className="ph-awards">{d.awards.map(a=><article key={a.mail_id}><img src={a.image_url} alt="" loading="lazy" decoding="async"/><b>{a.title}</b><small>{a.season_title}</small></article>)}</div>{!d.awards.length&&<p>Resgate suas medalhas e troféus na Caixa de Recompensas.</p>}</section>
   </>}
  </div>
 </section>;
}
