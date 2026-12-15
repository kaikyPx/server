import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Crown,
  Gift,
  LockKeyhole,
  ScrollText,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { apiClient } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';
import { RewardOpeningSequence } from '@/features/missions/components/RewardOpeningSequence';
import {
  buildRewardOpening,
  type RewardOpeningStep,
  type RewardDrawnCard,
  type RewardPackPresentation,
} from '@/features/missions/components/reward-opening';
import { cadenceNames, metricNames, type BattlePass, type PassLevel, type Track, type PassStatus, type PassReward } from './model';
import './battle-pass.css';

type ActionResult = {
  ok: boolean;
  xp?: number;
  reward?: PassReward;
  packCards?: RewardDrawnCard[];
  randomCardResults?: RewardDrawnCard[];
  packPresentation?: RewardPackPresentation | null;
};

const fmt = (n: number) => n.toLocaleString('pt-BR');
const PAGE_SIZE = 5;
const LAST_PAGE = 100 / PAGE_SIZE - 1;
const pageFor = (level: number) => Math.min(LAST_PAGE, Math.floor(Math.max(0, level - 1) / PAGE_SIZE));
const ART = '/assets/battle-pass';
const EMBLEM = `${ART}/divine-emblem.svg`;
const DEFAULT_COVER = `${ART}/obelisk-hero.webp`;
const MOBILE_COVER = `${ART}/obelisk-mobile.webp`;
const TICKET = `${ART}/divine-ticket.svg`;
const when = (unix: number) =>
  new Date(unix * 1000).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

function daysLeft(seconds: number) {
  const days = Math.ceil(seconds / 86400);
  if (days <= 0) return 'Encerrado';
  return days === 1 ? '1 dia restante' : `${days} dias restantes`;
}

function RewardArt({ src, label, quantity }: { src?: string; label: string; quantity: number }) {
  return (
    <figure className="md-bp-reward-art" title={`${label} ×${fmt(quantity)}`}>
      <img
        src={src || EMBLEM}
        alt=""
        width={48}
        height={48}
        decoding="async"
        loading="lazy"
        onError={(e) => {
          if (e.currentTarget.getAttribute('src') !== EMBLEM) e.currentTarget.src = EMBLEM;
        }}
      />
      <figcaption><span className="md-bp-reward-name">{label}</span> ×{fmt(quantity)}</figcaption>
    </figure>
  );
}

function RewardSlot({
  item,
  track,
  data,
  busy,
  expired,
  claim,
}: {
  item: PassLevel;
  track: Track;
  data: PassStatus;
  busy: boolean;
  expired: boolean;
  claim: () => void;
}) {
  const reward = item[track];
  const claimed = !!data.claims?.includes(`${item.level}:${track}`);
  const premiumLocked = track === 'premium' && !data.premium;
  const reached = (data.level || 0) >= item.level;
  const ready = !!reward && !claimed && !premiumLocked && reached && !expired;
  const visuals = data.visuals?.find((v) => v.level === item.level && v.track === track)?.rewardVisuals || [];
  const state = claimed ? 'claimed' : ready ? 'ready' : 'locked';
  const text = claimed ? 'Recebido' : expired ? 'Encerrado' : premiumLocked ? 'Premium' : ready ? 'Resgatar' : 'Bloqueado';
  const trackName = track === 'free' ? 'gratuita' : 'premium';

  return (
    <div className={`md-bp-slot ${reward ? state : 'empty'}`}>
      {!reward ? (
        <span className="md-bp-empty-reward" aria-label="Sem recompensa">—</span>
      ) : (
        <>
          <span className="md-bp-slot-status" title={text}>
            {claimed ? <CheckCircle2 /> : ready ? <Sparkles /> : <LockKeyhole />}
          </span>
          <div className="md-bp-reward-icons">
            {!!reward.coins && <RewardArt src="/assets/game-icons/ouro.webp" label="Ouro" quantity={reward.coins} />}
            {!!reward.diamonds && <RewardArt src="/assets/game-icons/diamantes.webp" label="Diamantes" quantity={reward.diamonds} />}
            {!!reward.chips && <RewardArt src="/assets/game-icons/chips.webp" label="Fichas de torneio" quantity={reward.chips} />}
            {visuals.map((visual, index) => (
              <RewardArt key={index} src={visual.imageUrl} label={visual.label || 'Recompensa'} quantity={visual.quantity || 1} />
            ))}
            {reward.award && !visuals.some((v) => v.type === reward.award?.kind) && (
              <RewardArt src={reward.award.imageUrl} label={reward.award.title} quantity={1} />
            )}
            {!visuals.length && !!(reward.packSlug || reward.cosmetics?.length || reward.cards?.length || reward.randomCards?.length) && (
              <span className="md-bp-art-fallback">
                <Gift size={22} />
                Item especial
              </span>
            )}
          </div>
          <button
            type="button"
            className="md-bp-claim"
            disabled={!ready || busy}
            onClick={claim}
            aria-label={`${text}: nível ${item.level}, trilha ${trackName}`}
          >
            {text}
          </button>
        </>
      )}
    </div>
  );
}

export function ActivePass({
  data,
  p: pass,
  busy,
  act,
  preview = false,
}: {
  data: PassStatus;
  p: BattlePass;
  busy: boolean;
  act: (path: string) => void;
  preview?: boolean;
}) {
  const level = data.level || 0;
  const xp = data.xp || 0;
  const [page, setPage] = useState(() => pageFor(level));
  const [tab, setTab] = useState<'rewards' | 'missions'>('rewards');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [jumpTarget, setJumpTarget] = useState<number | null>(Math.max(1, level));

  useEffect(() => {
    if (tab !== 'rewards' || jumpTarget === null) return;
    const scroller = scrollRef.current;
    const target = scroller?.querySelector<HTMLElement>(`[data-pass-level="${jumpTarget}"]`);
    if (scroller && target) {
      const frame = scroller.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      scroller.scrollLeft += box.left - frame.left - (frame.width - box.width) / 2;
    }
    setJumpTarget(null);
  }, [page, tab, jumpTarget]);

  const [failedCover, setFailedCover] = useState<string | null>(null);
  const customCover = !!pass.image && pass.image !== DEFAULT_COVER && failedCover !== pass.image;
  const remaining = Math.max(0, pass.ends - data.serverNow);
  const expired = remaining === 0;
  const within = level === 100 ? pass.xpPerLevel : xp % pass.xpPerLevel;
  const visible = pass.levels.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const final = pass.levels.find((item) => item.level === 100);
  const showFinal = !!final && !visible.some((item) => item.level === 100);
  const cards = showFinal && final ? [...visible, final] : visible;
  const readyMissions = expired ? 0 : pass.missions.filter((mission) => mission.ready && !mission.claimed).length;
  const claimable = expired
    ? 0
    : pass.levels.reduce(
        (sum, item) =>
          sum +
          (['free', 'premium'] as const).filter(
            (track) =>
              item[track] &&
              item.level <= level &&
              (track === 'free' || data.premium) &&
              !data.claims?.includes(`${item.level}:${track}`),
          ).length,
        0,
      );
  const cycleDays = Math.max(1, Math.round((pass.ends - pass.starts) / 86400));

  const jump = (n: number) => {
    setPage(pageFor(n));
    setTab('rewards');
    setJumpTarget(Math.max(1, n));
  };

  const buy = async () => {
    if (!preview && !busy && !data.premium && !expired && (await confirmDialog(`Comprar o passe ${pass.title} por ${fmt(pass.price)} diamantes?`))) {
      act(`${pass.id}/buy`);
    }
  };

  return (
    <>
      <header className="md-bp-hero">
        <picture className="md-bp-cover">
          {!customCover && <source media="(max-width: 640px)" srcSet={MOBILE_COVER} />}
          <img src={customCover ? pass.image : DEFAULT_COVER} alt="" width={1440} height={810}
            fetchPriority="high" decoding="async" onError={() => { if (customCover) setFailedCover(pass.image); }} />
        </picture>
        <div className="md-bp-hero-text">
          <span className="md-bp-kicker">
            <Crown size={15} /> MetaDuel · Passe de batalha
          </span>
          <h1>
            Duel <em>Pass</em>
          </h1>
          <h2>{pass.title}</h2>
          {pass.description && <p>{pass.description}</p>}
          <span className="md-bp-time">
            <Clock3 size={15} />
            {preview ? `Duração prevista: ${cycleDays} dias` : daysLeft(remaining)}
            {!preview && <span className="md-bp-end">até {when(pass.ends)}</span>}
          </span>
        </div>
      </header>

      <section className="md-bp-progress" aria-label="Progresso do passe">
        <div className="md-bp-level-medal">
          <small>Nível</small>
          <strong>{level}</strong>
          <span>de 100</span>
        </div>
        <div className="md-bp-meter">
          <div className="md-bp-meter-label">
            <strong>{level === 100 ? 'Nível máximo' : `${fmt(within)} / ${fmt(pass.xpPerLevel)} XP`}</strong>
            <span>{fmt(xp)} XP total</span>
          </div>
          <progress aria-label="XP para o próximo nível" max={pass.xpPerLevel} value={within} />
          <span>{level === 100 ? 'Você concluiu o Duel Pass.' : `Próximo nível: ${level + 1}`}</span>
        </div>
        <button type="button" className="md-bp-gold-button" onClick={() => setTab('missions')}>
          <ScrollText size={16} />
          Ver missões
          {readyMissions > 0 && <b className="md-bp-count">{readyMissions}</b>}
        </button>
      </section>

      <div className="md-bp-dashboard">
        <div className="md-bp-content">
          <nav className="md-bp-tabs" aria-label="Passe de batalha">
            <button type="button" aria-pressed={tab === 'rewards'} onClick={() => setTab('rewards')}>
              <Gift size={16} /> Recompensas
              {claimable > 0 && <b className="md-bp-count">{claimable}</b>}
            </button>
            <button type="button" aria-pressed={tab === 'missions'} onClick={() => setTab('missions')}>
              <ScrollText size={16} /> Missões de XP
              {readyMissions > 0 && <b className="md-bp-count">{readyMissions}</b>}
            </button>
          </nav>

          {tab === 'rewards' ? (
            <>
              <div className="md-bp-pager">
                <div className="md-bp-page-arrows">
                  <button type="button" aria-label="Níveis anteriores" disabled={page === 0} onClick={() => setPage((n) => Math.max(0, n - 1))}>
                    <ChevronLeft size={18} />
                  </button>
                  <strong>
                    {page * PAGE_SIZE + 1}–{(page + 1) * PAGE_SIZE}
                    <small>/ 100</small>
                  </strong>
                  <button type="button" aria-label="Próximos níveis" disabled={page === LAST_PAGE} onClick={() => setPage((n) => Math.min(LAST_PAGE, n + 1))}>
                    <ChevronRight size={18} />
                  </button>
                </div>
                <div className="md-bp-jumps">
                  {preview && <label>Ir para níveis <select aria-label="Ir para níveis" value={page} onChange={(e) => jump(Number(e.target.value) * PAGE_SIZE + 1)}>{Array.from({length: LAST_PAGE + 1}, (_, i) => <option key={i} value={i}>{i * PAGE_SIZE + 1}–{(i + 1) * PAGE_SIZE}</option>)}</select></label>}
                  <button type="button" onClick={() => jump(level)}>
                    <Target size={15} /> {preview ? 'Nível 1' : 'Meu nível'}
                  </button>
                  <button type="button" onClick={() => jump(100)}>
                    <Trophy size={15} /> Nível 100
                  </button>
                </div>
              </div>

              <div className="md-bp-scroll" ref={scrollRef} key={page} tabIndex={0} role="region" aria-label="Trilhas de recompensas, deslize para ver mais">
                <div
                  className={`md-bp-track${showFinal ? ' has-final' : ''}`}
                  style={{ gridTemplateColumns: `88px repeat(${cards.length}, minmax(108px, 1fr))`, minWidth: 88 + cards.length * 116 }}
                >
                  <div className="md-bp-track-labels">
                    <div className="md-bp-level">Nível</div>
                    <div className="md-bp-track-badge free">
                      <Shield size={18} />
                      <strong>Grátis</strong>
                    </div>
                    <div className="md-bp-track-badge premium">
                      <Crown size={18} />
                      <strong>Premium</strong>
                    </div>
                  </div>
                  {cards.map((item) => (
                    <div
                      key={item.level}
                      data-pass-level={item.level}
                      className={`md-bp-column${item.level === 100 ? ' final' : ''}${item.level === level ? ' current' : ''}`}
                    >
                      <div className={`md-bp-level${item.level <= level ? ' unlocked' : ''}`}>
                        {item.level === 100 && <Crown size={14} aria-hidden />}
                        <span>{item.level}</span>
                      </div>
                      {(['free', 'premium'] as const).map((track) => (
                        <div className={`md-bp-track-cell ${track}`} key={track}>
                          <RewardSlot
                            item={item}
                            track={track}
                            data={data}
                            busy={busy || preview}
                            expired={expired}
                            claim={() => !preview && act(`${pass.id}/rewards/${item.level}/${track}/claim`)}
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <div className="md-bp-legend">
                <span><CheckCircle2 size={14} /> Recebido</span>
                <span><Sparkles size={14} /> Disponível</span>
                <span><LockKeyhole size={14} /> Bloqueado</span>
                <span className="md-bp-mobile-hint">Deslize para ver mais</span>
              </div>
              <p className="md-bp-note">{preview ? "Pré-visualização: compras e resgates desativados." : "Resgate seus prêmios antes do encerramento. O progresso não é transferido para o próximo passe."}</p>
            </>
          ) : (
            <div className="md-bp-missions">
              <div className="md-bp-mission-heading">
                <h3>Desafios do Duel Pass</h3>
                <p>Complete objetivos para acumular XP e desbloquear níveis.</p>
              </div>
              {pass.missions.map((mission, index) => (
                <article key={preview ? index : mission.id}>
                  <div className="md-bp-mission-icon" aria-hidden>
                    <ScrollText size={20} />
                  </div>
                  <div className="md-bp-mission-info">
                    <small>
                      {cadenceNames[mission.cadence]} · +{fmt(mission.xp)} XP
                    </small>
                    <h3>{mission.title}</h3>
                    <p>
                      {metricNames[mission.metric]} · {Math.min(mission.progress || 0, mission.target)} / {mission.target}
                    </p>
                    <progress
                      aria-label={`Progresso: ${mission.title}`}
                      value={Math.min(mission.progress || 0, mission.target)}
                      max={mission.target}
                    />
                  </div>
                  <button
                    type="button"
                    className="md-bp-gold-button"
                    disabled={preview || !mission.ready || mission.claimed || expired || level === 100 || busy}
                    onClick={() => !preview && act(`${pass.id}/missions/${mission.id}/claim`)}
                  >
                    {mission.claimed ? 'Resgatada' : expired ? 'Encerrado' : level === 100 ? 'Nível máximo' : mission.ready ? 'Resgatar XP' : 'Em andamento'}
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className={`md-bp-premium${data.premium ? ' is-owned' : ''}`}>
          <header>
            <Crown size={18} />
            <h3>Passe Premium</h3>
          </header>
          <p>{data.premium ? 'Sua trilha dourada está desbloqueada.' : 'Desbloqueie a trilha dourada e receba recompensas exclusivas.'}</p>
          <div className="md-bp-ticket" aria-hidden="true">
            <img src={TICKET} alt="" width={300} height={174} decoding="async" />
            <div className="md-bp-ticket-label"><span>Duel Pass</span><strong>Gold</strong></div>
          </div>
          <ul>
            <li><Check size={15} /> Recompensas premium</li>
            <li><Check size={15} /> Itens exclusivos</li>
            <li><Check size={15} /> Resgates retroativos</li>
          </ul>
          <button type="button" className="md-bp-buy" disabled={preview || data.premium || busy || expired} onClick={() => void buy()}>
            {data.premium ? (
              <>
                <CheckCircle2 size={16} /> Premium ativo
              </>
            ) : (
              <>
                <span>
                  <img src="/assets/game-icons/diamantes.webp" alt="" />
                  {fmt(pass.price)}
                </span>
                <strong>{expired ? 'Passe encerrado' : 'Ativar passe'}</strong>
              </>
            )}
          </button>
        </aside>
      </div>

      {tab === 'rewards' && pass.missions.length > 0 && <section className="md-bp-mission-preview" aria-label="Prévia das missões do passe">
        <div className="md-bp-preview-intro"><ScrollText size={24}/><h3>Missões do passe</h3><p>Complete desafios e avance no Duel Pass.</p><button type="button" onClick={() => setTab('missions')}>Ver todas <ChevronRight size={16}/></button></div>
        {pass.missions.slice(0, 3).map((m, i) => <button type="button" key={preview ? i : m.id} className="md-bp-preview-card" onClick={() => setTab('missions')} aria-label={`Ver missão: ${m.title}`}><div className="md-bp-preview-top"><Target size={20}/><div><small>{cadenceNames[m.cadence]}</small><strong>{m.title}</strong></div><b>+{fmt(m.xp)} XP</b></div><progress aria-label={`Progresso: ${m.title}`} max={m.target} value={Math.min(m.progress || 0,m.target)}/><span>{m.claimed ? 'Recebido' : `${fmt(Math.min(m.progress || 0,m.target))} / ${fmt(m.target)}`}</span></button>)}
      </section>}
      <footer className="md-bp-footer">
        <button type="button" onClick={() => setTab('missions')}>
          <ScrollText size={18} />
          <span>
            <strong>Missões do passe</strong>
            <small>Complete desafios e ganhe XP</small>
          </span>
        </button>
        <div>
          <Gift size={18} />
          <span>
            <strong>100 níveis</strong>
            <small>Duas trilhas de recompensas</small>
          </span>
        </div>
        <div>
          <Clock3 size={18} />
          <span>
            <strong>{cycleDays} dias</strong>
            <small>Evolua a cada ciclo</small>
          </span>
        </div>
        {!preview && <Link to="/missoes">
          <ArrowLeft size={15} /> Missões do jogo
        </Link>}
      </footer>
    </>
  );
}

export default function BattlePassPage() {
  const qc = useQueryClient();
  const [steps, setSteps] = useState<RewardOpeningStep[]>([]);
  const query = useQuery({
    queryKey: ['battle-pass'],
    queryFn: () => apiClient.get<PassStatus>('/api/battle-pass', { cache: 'no-store' }),
  });
  const action = useMutation({
    mutationFn: (path: string) => apiClient.post<ActionResult>(`/api/battle-pass/${path}`),
    onSuccess: async (res) => {
      if (res.reward) {
        setSteps(
          buildRewardOpening(
            { ...res.packPresentation, slug: res.reward.packSlug, quantity: res.reward.packQuantity },
            res.packCards,
            res.randomCardResults,
          ),
        );
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['battle-pass'] }),
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
        qc.invalidateQueries({ queryKey: ['profile', 'battle-pass-awards'] }),
      ]);
      notify.reward('Passe de batalha', res.xp ? `+${fmt(res.xp)} XP do passe` : res.reward?.award ? `Conquista recebida: ${res.reward.award.title}` : 'Operação concluída!');
    },
    onError: (err) => notify.error('Passe de batalha', err, 'Não foi possível concluir.'),
  });

  const data = query.data;
  const pass = data?.pass;
  const waiting = (query.isPending || (query.isError && !data)) || !pass || !data;

  return (
    <section id="view-passe" className="view active md-bp" aria-label="Passe de batalha">
      <div className="md-bp-shell">
        {waiting || !pass || !data ? (
          <div className="md-bp-placeholder">
            <Crown size={36} />
            <span className="md-bp-kicker">MetaDuel · Passe de batalha</span>
            <h1>
              Duel <em>Pass</em>
            </h1>
            <p>
              {query.isPending
                ? 'Carregando passe de batalha…'
                : query.isError
                  ? 'Não foi possível carregar o passe.'
                  : data?.nextStart
                    ? `Próximo passe: ${when(data.nextStart)}`
                    : 'Nenhum passe ativo no momento.'}
            </p>
            {query.isError ? (
              <button type="button" onClick={() => void query.refetch()}>Tentar novamente</button>
            ) : (
              !query.isPending && <Link to="/missoes">Ver missões do jogo</Link>
            )}
          </div>
        ) : (
          <ActivePass key={pass.id} data={data} p={pass} busy={action.isPending || steps.length > 0} act={(path) => action.mutate(path)} />
        )}
      </div>
      {steps.length > 0 && (
        <RewardOpeningSequence source="mission" steps={steps} onAdvance={() => setSteps((prev) => prev.slice(1))} />
      )}
    </section>
  );
}
