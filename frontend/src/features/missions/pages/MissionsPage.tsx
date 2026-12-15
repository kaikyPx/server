import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CalendarRange, CalendarCheck, Check, ChevronRight, Clock3, Crown, Gift, PackageOpen, RefreshCw, ScrollText, Sparkles, Star, Swords, Target, Trophy, ShoppingBag, Layers, LockKeyhole } from 'lucide-react';
import { RewardOpeningSequence } from '../components/RewardOpeningSequence';
import { buildRewardOpening, type RewardOpeningStep } from '../components/reward-opening';
import { notify } from '@/lib/toast';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { useSectionHero, type ResolvedSectionHero } from '@/lib/useSectionHero';
import { claimMission, fetchMissions, type MissionProgressItem } from '@/features/missions/services/missions.service';
import './missions-aaa.css';

const EMBLEM = '/assets/metaduel-emblem.svg';
const COVER = '/assets/section-heroes/arena-duelos.webp';
const fmt = (n: number) => n.toLocaleString('pt-BR');
const GROUPS = [
  { cadence: 'daily', icon: CalendarDays, title: 'Diárias', reset: 'Reiniciam à meia-noite' },
  { cadence: 'weekly', icon: CalendarRange, title: 'Semanais', reset: 'Reiniciam na segunda-feira' },
  { cadence: 'monthly', icon: CalendarCheck, title: 'Mensais', reset: 'Reiniciam no primeiro dia do mês' },
] as const;
type Cadence = typeof GROUPS[number]['cadence'];
type Prize = { label: string; src: string; quantity: number; kind: string };
const positive = (n: unknown) => Number.isFinite(Number(n)) ? Math.max(0, Number(n)) : 0;
export function missionState(item: MissionProgressItem) {
  const target = Math.max(1, positive(item.target));
  const progress = positive(item.progress);
  const claimed = !!item.claimed;
  const ready = !claimed && Boolean(item.ready ?? item.canClaim ?? (progress >= target));
  return { target, progress, claimed, ready, complete: claimed || ready || progress >= target };
}
export function missionPrizes(item: MissionProgressItem): Prize[] {
  const reward = item.reward ?? { coins: item.rewardCoins, diamonds: item.rewardDiamonds };
  const prizes: Prize[] = [];
  const add = (label: string, src: string, quantity: unknown, kind: string) => {
    const count = positive(quantity);
    if (count > 0) prizes.push({ label, src, quantity: count, kind });
  };
  add('Ouro', '/assets/game-icons/ouro.webp', reward.coins, 'gold');
  add('Diamantes', '/assets/game-icons/diamantes.webp', reward.diamonds, 'diamond');
  add('Fichas de torneio', '/assets/game-icons/chips.webp', reward.chips, 'chip');
  const visuals = item.rewardVisuals ?? [];
  for (const v of visuals) add(v.label || 'Recompensa', v.imageUrl || EMBLEM, v.quantity ?? 1, v.type || 'item');
  // Compatibility with old responses lacking presentation data, never invent amounts.
  if (!visuals.some(v => v.type === 'pack') && reward.packSlug) add(reward.packSlug, EMBLEM, reward.packQuantity || 1, 'pack');
  if (!visuals.some(v => v.type === 'random-card')) for (const r of reward.randomCards ?? []) add(`Carta aleatória ${r.rarity}`, EMBLEM, r.quantity, 'random-card');
  if (!visuals.some(v => v.type === 'cosmetic')) for (const c of reward.cosmetics ?? []) add(c, EMBLEM, 1, 'cosmetic');
  if (!visuals.some(v => v.type === 'card')) for (const c of reward.cards ?? []) add(c.cardId ? `Carta ${c.cardId}` : 'Carta', EMBLEM, c.quantity, 'card');
  return prizes;
}
function RewardArt({ prize }: { prize: Prize }) {
  return <figure className={`md-ma-prize md-ma-prize-${prize.kind}`} title={`${fmt(prize.quantity)} × ${prize.label}`}>
    <img src={prize.src} alt={prize.label} loading="lazy" decoding="async" onError={e => { if (e.currentTarget.getAttribute('src') !== EMBLEM) e.currentTarget.src = EMBLEM; }} />
    <figcaption><strong>×{fmt(prize.quantity)}</strong><span>{prize.label}</span></figcaption>
  </figure>;
}
function PrizeList({ item }: { item: MissionProgressItem }) {
  const prizes = missionPrizes(item);
  return <div className="md-ma-prizes" aria-label={`Recompensas: ${item.title}`}>
    {prizes.length ? prizes.map((p, i) => <RewardArt key={`${p.kind}-${i}`} prize={p}/>) : <span className="md-ma-empty-prize"><Gift size={18}/> Recompensa especial</span>}
  </div>;
}
function MissionIcon({ item }: { item: MissionProgressItem }) {
  const metric = item.metric;
  const Icon = metric === 'wins' || metric === 'ranked_wins' ? Trophy : metric === 'duels' || metric === 'ranked_duels' ? Swords : metric === 'boosters' ? PackageOpen : metric === 'logins' ? CalendarCheck : metric === 'cards_bought' ? Layers : metric === 'shop_orders' ? ShoppingBag : Target;
  return <div className="md-ma-mission-icon" aria-hidden="true"><Icon size={30} strokeWidth={1.7}/></div>;
}
function MissionProgress({ item }: { item: MissionProgressItem }) {
  const { progress, target } = missionState(item);
  return <div className="md-ma-task-progress"><strong>{fmt(progress)} / {fmt(target)}</strong><progress value={Math.min(progress, target)} max={target} aria-label={`Progresso da missão ${item.title}`}/></div>;
}
function MissionRow({ item, busy, onClaim }: { item: MissionProgressItem; busy: boolean; onClaim: (id: number) => void }) {
  const { ready, claimed } = missionState(item);
  return <article className={`md-ma-row${claimed ? ' is-claimed' : ready ? ' is-ready' : ''}`}>
    <MissionIcon item={item}/>
    <div className="md-ma-objective"><h3>{item.title}</h3>{item.description && <p>{item.description}</p>}</div>
    <PrizeList item={item}/>
    <MissionProgress item={item}/>
    <button type="button" className="md-ma-claim" disabled={!ready || busy} aria-label={`${claimed ? 'Resgatada' : ready ? 'Resgatar' : 'Em andamento'}: ${item.title}`} onClick={() => onClaim(item.id)}>
      {claimed ? <><Check size={16}/> Resgatada</> : ready ? <><Gift size={16}/> Resgatar</> : <><LockKeyhole size={14}/> Em andamento</>}
    </button>
  </article>;
}
export function MissionsDashboard({ missions, hero, cadence, onCadence, busy, pending, error, refreshing, onClaim, onRefresh, onCalendar }: {
  missions: MissionProgressItem[]; hero: ResolvedSectionHero; cadence: Cadence; onCadence: (c: Cadence) => void;
  busy: boolean; pending: boolean; error: boolean; refreshing: boolean; onClaim: (id: number) => void; onRefresh: () => void; onCalendar: () => void;
}) {
  const group = GROUPS.find(g => g.cadence === cadence) ?? GROUPS[0];
  const rows = missions.filter(m => m.cadence === cadence);
  const completed = rows.filter(m => missionState(m).complete).length;
  const claimed = rows.filter(m => missionState(m).claimed).length;
  const ready = rows.filter(m => missionState(m).ready).length;
  const featured = rows.find(m => missionState(m).ready) ?? rows.find(m => !m.claimed) ?? rows[0];
  const preview = rows.flatMap(m => missionPrizes(m)).filter((p, i, all) => all.findIndex(v => v.label === p.label && v.src === p.src && v.quantity === p.quantity) === i).slice(0, 6);
  return <>
    <header className="md-ma-hero">
      <img className="md-ma-cover" src={hero.imageUrl || COVER} data-focus={hero.imageFocus} alt="" decoding="async" onError={e => { if (e.currentTarget.getAttribute('src') !== COVER) e.currentTarget.src = COVER; }}/>
      <div className="md-ma-hero-content"><span className="md-ma-kicker"><Sparkles size={16}/> {hero.eyebrow || 'DESAFIOS DO SANTUÁRIO'}</span><h1>{hero.titlePrefix != null ? `${hero.titlePrefix} ` : 'Missões'}{hero.titleAccent && <em>{hero.titleAccent}</em>}</h1><p>{hero.description || 'Complete objetivos, evolua sua coleção e conquiste recompensas.'}</p></div>
      <div className="md-ma-hero-actions"><button type="button" className="md-ma-secondary" onClick={onCalendar}><CalendarDays size={18}/> Calendário diário</button><Link className="md-ma-pass-link" to="/passe"><Crown size={18}/> Duel Pass <ChevronRight size={15}/></Link></div>
    </header>
    <div className="md-ma-dashboard">
      <nav className="md-ma-nav md-ma-panel" aria-label="Categorias de missões">
        <span className="md-ma-nav-title">MISSÕES</span>
        {GROUPS.map(g => { const Icon = g.icon; const n = missions.filter(m => m.cadence === g.cadence && missionState(m).ready).length; return <button key={g.cadence} type="button" aria-pressed={g.cadence === cadence} onClick={() => onCadence(g.cadence)}><Icon size={23}/><span>{g.title}</span>{n > 0 && <b aria-label={`${n} disponíveis`}>{n}</b>}<ChevronRight className="md-ma-nav-arrow" size={16}/></button>; })}
        <Link to="/passe" className="md-ma-nav-pass"><Star size={22}/><span>Missões do passe</span><ChevronRight size={15}/></Link>
        <div className="md-ma-nav-decoration" aria-hidden="true"><img src={EMBLEM} alt=""/></div>
      </nav>
      <section className="md-ma-center" aria-label={`Missões ${group.title.toLowerCase()}`}>
        <div className="md-ma-summary md-ma-panel">
          <div className="md-ma-summary-title"><Trophy size={33} strokeWidth={1.5}/><div><span>PROGRESSO</span><h2>{group.title}</h2></div></div>
          <div className="md-ma-summary-progress"><div><strong>{completed} / {rows.length}</strong> <span>missões concluídas</span></div><progress value={completed} max={Math.max(1, rows.length)} aria-label="Missões concluídas na categoria"/><small>{group.reset} · horário de Fortaleza</small></div>
          <div className="md-ma-summary-ready"><Gift size={24}/><strong>{ready}</strong><span>para resgatar</span><small>{claimed} recebida(s)</small></div>
        </div>
        <div className="md-ma-list-heading"><h2>Objetivos <span>· {rows.length}</span></h2><button type="button" id="md-missions-refresh" className="md-ma-secondary" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} className={refreshing ? 'is-spinning' : ''}/> {refreshing ? 'Atualizando…' : 'Atualizar'}</button></div>
        <div className="md-ma-list" aria-live="polite">
          {pending ? <div className="md-ma-empty md-ma-panel"><ScrollText/>Carregando missões…</div> : error ? <div className="md-ma-empty md-ma-panel"><ScrollText/>Não foi possível carregar as missões. Tente atualizar.</div> : rows.length === 0 ? <div className="md-ma-empty md-ma-panel"><ScrollText/>Nenhuma missão ativa nesta categoria.</div> : rows.map(item => <MissionRow key={item.id} item={item} busy={busy} onClaim={onClaim}/>)}
        </div>
      </section>
      <aside className="md-ma-aside" aria-label="Destaques das missões">
        <section className="md-ma-panel md-ma-feature"><h2><Gift size={19}/> Recompensas de destaque</h2><p>Prêmios desta categoria</p>{preview.length ? <div className="md-ma-preview">{preview.map((p,i) => <RewardArt key={i} prize={p}/>)}</div> : <p className="md-ma-note">Os prêmios aparecerão aqui quando houver missões ativas.</p>}</section>
        <section className="md-ma-panel md-ma-spotlight"><h2><Star size={19}/> Missão em destaque</h2>{featured ? <><div className="md-ma-spotlight-title"><MissionIcon item={featured}/><h3>{featured.title}</h3></div>{featured.description && <p>{featured.description}</p>}<MissionProgress item={featured}/><span className="md-ma-feature-status">{missionState(featured).claimed ? 'Recompensa recebida' : missionState(featured).ready ? 'Disponível para resgate na lista' : 'Continue avançando nos objetivos'}</span></> : <p className="md-ma-note">Nenhum objetivo em destaque.</p>}</section>
        <Link to="/passe" className="md-ma-panel md-ma-xp"><Crown size={28}/><span><strong>Ganhe XP do passe</strong><small>Confira os desafios do Duel Pass.</small></span><ChevronRight size={16}/></Link>
      </aside>
    </div>
    <footer className="md-ma-footer md-ma-panel"><span><Clock3 size={19}/> Ciclos no horário de Fortaleza</span><span><Gift size={19}/> Resgate manual obrigatório</span><Link to="/passe"><Crown size={19}/> Missões de XP do passe <ChevronRight size={15}/></Link></footer>
  </>;
}
export default function MissionsPage() {
  const qc = useQueryClient();
  const [cadence, setCadence] = useState<Cadence>('daily');
  const [openingSteps, setOpeningSteps] = useState<RewardOpeningStep[]>([]);
  const hero = useSectionHero('missoes');
  const missionsQuery = useQuery({ queryKey: queryKeys.missions.all, queryFn: fetchMissions, staleTime: CACHE_TIMES.USER.staleTime });
  const claimMutation = useMutation({
    mutationFn: (id: number) => claimMission(id),
    onSuccess: async (res) => {
      const steps = buildRewardOpening({ ...res.packPresentation, slug: res.reward?.packSlug, quantity: res.reward?.packQuantity }, res.packCards, res.randomCardResults);
      setOpeningSteps(steps);
      await Promise.all([qc.invalidateQueries({ queryKey: queryKeys.missions.all }), qc.invalidateQueries({ queryKey: queryKeys.auth.session }), qc.invalidateQueries({ queryKey: queryKeys.collection.mine })]);
      notify.reward('Recompensa recebida!', `${res.title || 'Missão'} concluída.`);
    },
    onError: err => notify.error('Não foi possível resgatar a missão', err, 'Erro ao resgatar missão.'),
  });
  return <section className="view active md-missions-view md-missions-aaa" id="view-missoes" aria-label="Missões e recompensas">
    <MissionsDashboard missions={missionsQuery.data?.missions ?? []} hero={hero} cadence={cadence} onCadence={setCadence} busy={claimMutation.isPending || openingSteps.length > 0 || missionsQuery.isError} pending={missionsQuery.isPending} error={missionsQuery.isError} refreshing={missionsQuery.isFetching} onClaim={id => claimMutation.mutate(id)} onCalendar={() => window.dispatchEvent(new CustomEvent('metaduel:open-daily-reward'))} onRefresh={() => { void missionsQuery.refetch().then(r => { if (r.isError) notify.error('Falha ao sincronizar', r.error); else notify.success('Progresso atualizado', 'Sincronizado com os registros da arena.'); }); }}/>
    <RewardOpeningSequence source="mission" steps={openingSteps} onAdvance={() => setOpeningSteps(prev => prev.slice(1))}/>
  </section>;
}
