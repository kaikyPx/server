import { RewardOpeningSequence } from './RewardOpeningSequence';
import { buildRewardOpening, type RewardOpeningStep } from './reward-opening';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiError } from '@/lib/api';
import { useBodyClass } from '@/lib/legacyStyles';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import './DailyRewardModal.css';

interface DailyRewardVisual {
  type?: string;
  label?: string;
  imageUrl?: string | null;
  quantity?: number;
}

interface DailyRewardDay {
  day: number;
  label?: string;
  coins?: number;
  diamonds?: number;
  chips?: number;
  packSlug?: string | null;
  packName?: string | null;
  packQuantity?: number;
  packCoverImage?: string | null;
  cosmetics?: string[];
  cards?: Array<{ cardId?: number; quantity?: number; name?: string }>;
  randomCards?: Array<{ rarity: string; quantity: number }>;
}

interface DailyRewardStatusResponse {
  ok: boolean;
  today: string;
  claimedToday: boolean;
  lastClaimedDay: number;
  nextDay: number;
  cycle: number;
  reward?: DailyRewardDay;
  calendar: DailyRewardDay[];
}

interface DailyRewardClaimed extends DailyRewardDay {
  packId?: number | null;
  cardsPerPack?: number | null;
  packName?: string | null;
  packCoverImage?: string | null;
  cards?: Array<{ id: number; name: string; rarity: string; imageUrl?: string | null }>;
  randomCardResults?: Array<{ cardId: number; rarity: string; name?: string | null; imageUrl?: string | null }>;
  directCards?: Array<{ cardId?: number; quantity?: number; rarity?: string }>;
  rewardVisuals?: DailyRewardVisual[];
}

interface DailyRewardClaimResponse extends DailyRewardStatusResponse {
  message?: string;
  claimed?: DailyRewardClaimed;
}

const DAILY_REWARD_ART: Record<string, string> = {
  'legend-of-blue-eyes': '/assets/packs/metaduel-lob-blue-eyes-pack.jpg',
  'metal-raiders': '/assets/packs/metaduel-mrd-pack.jpg',
  'spell-ruler': '/assets/packs/metaduel-spell-ruler-pack.jpg',
  'tournament-pack-1st-season': '/assets/packs/metaduel-tournament-pack.jpg',
  'pharaohs-servant': '/assets/packs/metaduel-pharaohs-servant.svg',
  'labyrinth-of-nightmare': '/assets/packs/metaduel-labyrinth-of-nightmare.svg',
  'tournament-pack-2nd-season': '/assets/packs/metaduel-tournament-pack-2.svg',
  'tournament-pack-3rd-season': '/assets/packs/metaduel-tournament-pack-3.svg',
};

function safeRewardArt(url?: string | null): string | null {
  const src = String(url ?? '').trim();
  if (!src || src.includes('..')) return null;
  if (/^\/(?:assets|uploads)\/[a-zA-Z0-9_./%-]+$/.test(src)) return src;
  if (/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?\//i.test(src)) return src;
  return null;
}

function dailyRewardArt(reward?: DailyRewardDay | null): string {
  if (!reward) return '/assets/metaduel-emblem.svg';
  const packCover = safeRewardArt(reward.packCoverImage);
  if (packCover) return packCover;
  if (reward.packSlug && DAILY_REWARD_ART[reward.packSlug]) {
    return DAILY_REWARD_ART[reward.packSlug];
  }
  if (reward.randomCards?.length) {
    const slug = String(reward.randomCards[0].rarity).toLowerCase().trim().replace(/\s+/g, '-');
    return `/assets/rewards/random-${slug}.svg`;
  }
  if (Number(reward.diamonds || 0) > 0) return '/assets/game-icons/diamantes.webp';
  if (Number(reward.coins || 0) > 0) return '/assets/game-icons/ouro.webp';
  if (Number(reward.chips || 0) > 0) return '/assets/game-icons/chips.webp';
  return '/assets/metaduel-emblem.svg';
}

function dailyRewardKind(reward?: DailyRewardDay | null): 'pack' | 'diamonds' | 'gold' {
  if (reward?.packSlug) return 'pack';
  if (Number(reward?.diamonds || 0) > 0) return 'diamonds';
  return 'gold';
}

function dailyRewardLabel(reward?: DailyRewardDay | null): string {
  if (!reward) return 'Recompensa indisponível';
  const pieces: string[] = [];
  if (Number(reward.coins || 0) > 0) {
    pieces.push(`${Number(reward.coins).toLocaleString('pt-BR')} Ouro`);
  }
  if (Number(reward.diamonds || 0) > 0) {
    pieces.push(`◆ ${Number(reward.diamonds).toLocaleString('pt-BR')} Diamantes`);
  }
  if (reward.packName || reward.packSlug) {
    pieces.push(`${Number(reward.packQuantity || 1)} Booster(s): ${reward.packName || reward.packSlug}`);
  }
  if (Number(reward.chips || 0) > 0) {
    pieces.push(`${Number(reward.chips).toLocaleString('pt-BR')} Chips`);
  }
  if (reward.cosmetics?.length) pieces.push(`${reward.cosmetics.length} cosmético(s)`);
  if (reward.cards?.length) {
    const qty = reward.cards.reduce((n, c) => n + Number(c.quantity || 1), 0);
    pieces.push(`${qty} carta(s)`);
  }
  if (reward.randomCards?.length) {
    const qty = reward.randomCards.reduce((n, c) => n + Number(c.quantity || 1), 0);
    pieces.push(`${qty} carta(s) aleatória(s)`);
  }
  return pieces.join(' · ') || reward.label || 'Recompensa indisponível';
}

export function DailyRewardModal({ enabled }: { enabled: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [openingSteps, setOpeningSteps] = useState<RewardOpeningStep[]>([]);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [lastClaimed, setLastClaimed] = useState<DailyRewardClaimed | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const autoOpenedDateRef = useRef<string | null>(null);

  useBodyClass('md-daily-modal-open', enabled && (open || resultModalOpen || openingSteps.length > 0));

  const statusQuery = useQuery({
    queryKey: queryKeys.missions.daily,
    queryFn: () => apiClient.get<DailyRewardStatusResponse>('/api/daily-rewards/status'),
    enabled,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  // Abre automaticamente sempre que houver recompensa diária pendente de resgate
  useEffect(() => {
    if (!enabled) {
      autoOpenedDateRef.current = null;
      setOpen(false);
      return;
    }
    if (!statusQuery.data || statusQuery.data.claimedToday) return;
    if (autoOpenedDateRef.current !== statusQuery.data.today) {
      autoOpenedDateRef.current = statusQuery.data.today;
      setOpen(true);
    }
  }, [enabled, statusQuery.data]);

  // Permite abrir manualmente por evento global
  useEffect(() => {
    const handler = () => { if (!openingSteps.length) setOpen(true); };
    window.addEventListener('metaduel:open-daily-reward', handler);
    return () => window.removeEventListener('metaduel:open-daily-reward', handler);
  }, [openingSteps.length]);

  const claimMutation = useMutation({
    mutationFn: () => apiClient.post<DailyRewardClaimResponse>('/api/daily-rewards/claim'),
    onSuccess: async (res) => {
      setStatusMessage(res.message || 'Recompensa resgatada com sucesso!');
      setLastClaimed(res.claimed ?? null);
      setOpen(false);
      const claimed = res.claimed;
      const steps = buildRewardOpening(claimed ? {
        id: claimed.packId, slug: claimed.packSlug, name: claimed.packName || claimed.packSlug,
        coverImage: claimed.packSlug ? dailyRewardArt(claimed) : null,
        quantity: claimed.packQuantity, cardsPerPack: claimed.cardsPerPack,
      } : null, claimed?.cards, claimed?.randomCardResults);
      setOpeningSteps(steps);
      setResultModalOpen(steps.length === 0);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.missions.daily }),
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: queryKeys.collection.mine }),
      ]);
      toast({ title: 'Recompensa diária resgatada!', variant: 'success' });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível resgatar hoje.';
      setStatusMessage(msg);
      toast({ title: 'Erro no resgate diário', description: msg, variant: 'destructive' });
    },
  });

  if (!enabled) return null;
  const data = statusQuery.data;
  const activeDay = data ? (data.claimedToday ? data.lastClaimedDay : data.nextDay) : 1;
  const currentReward =
    (data?.calendar ?? []).find((item) => item.day === activeDay) ?? data?.reward;

  const isPackClaimed = Boolean(lastClaimed?.packSlug);
  const claimedPackCount = Number(lastClaimed?.packQuantity || 1);
  const claimedCardsCount = Number(lastClaimed?.cards?.length || 0);
  const claimedVisuals = Array.isArray(lastClaimed?.rewardVisuals) ? lastClaimed.rewardVisuals : [];
  const cosmeticVisuals = claimedVisuals.filter((item) => item.type === 'cosmetic');
  const cardVisuals = claimedVisuals.filter((item) => item.type === 'card');

  const claimedDaysCount = data
    ? Number(data.lastClaimedDay || 0) === 30 && !data.claimedToday
      ? 0
      : Number(data.lastClaimedDay || 0)
    : 0;
  const progressPercent = Math.min(100, Math.round((claimedDaysCount / 30) * 100));

  return (
    <>
      <div
        className={`md-daily-backdrop${open ? '' : ' hidden'}`}
        id="daily-reward-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-reward-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <section className="md-daily-panel">
          <button
            type="button"
            className="md-daily-close"
            id="daily-reward-close"
            aria-label="Fechar recompensas"
            onClick={() => setOpen(false)}
          >
            ×
          </button>

          <header className="md-daily-header">
            <div className="md-daily-heading">
              <div className="md-daily-kicker">
                <span className="md-daily-kicker-dot" aria-hidden="true" />
                <span>
                  Recompensas Diárias{data?.cycle ? ` · Ciclo ${data.cycle}` : ''}
                </span>
              </div>
              <h2 id="daily-reward-title" className="md-daily-title">
                Calendário de <span>Recompensas</span>
              </h2>
              <div className="md-daily-progress" aria-label="Progresso no ciclo de 30 dias">
                <div className="md-daily-progress-track">
                  <div
                    className="md-daily-progress-fill"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <span className="md-daily-progress-label">{claimedDaysCount} / 30 dias</span>
              </div>
            </div>

            <div className="md-daily-today" id="daily-reward-today" aria-live="polite">
              {statusQuery.isPending ? (
                <div className="md-daily-today-copy">
                  <strong>Carregando bônus do dia…</strong>
                  <small>Consultando seu progresso no calendário.</small>
                </div>
              ) : data ? (
                <>
                  <div className="md-daily-today-media" aria-hidden="true">
                    <img
                      className="md-daily-today-art"
                      src={dailyRewardArt(currentReward)}
                      alt=""
                    />
                  </div>
                  <div className="md-daily-today-copy">
                    <span
                      className={`md-daily-today-status${data.claimedToday ? ' is-claimed' : ''}`}
                    >
                      {data.claimedToday
                        ? `✓ Dia ${String(activeDay).padStart(2, '0')} resgatado`
                        : `Dia ${String(activeDay).padStart(2, '0')} disponível`}
                    </span>
                    <strong>{dailyRewardLabel(currentReward)}</strong>
                    <small>
                      {data.claimedToday
                        ? 'Volte amanhã para continuar sua sequência.'
                        : currentReward?.packSlug
                          ? 'Booster gratuito pronto para entrar na sua coleção.'
                          : 'Toque no dia em destaque ou no botão abaixo para resgatar.'}
                    </small>
                  </div>
                </>
              ) : (
                <div className="md-daily-today-copy">
                  <strong>Calendário indisponível</strong>
                  <small>Tente novamente em instantes.</small>
                </div>
              )}
            </div>
          </header>

          <div className="md-daily-body">
            <div
              className="md-daily-grid"
              id="daily-reward-calendar"
              aria-label="Calendário de 30 recompensas"
            >
              {(data?.calendar ?? []).map((item) => {
                const lastClaimedDay = Number(data?.lastClaimedDay || 0);
                const completed =
                  item.day <= lastClaimedDay && !(lastClaimedDay === 30 && !data?.claimedToday);
                const highlighted = item.day === activeDay;
                const claimable = highlighted && !data?.claimedToday;
                const upcoming = !completed && !highlighted;
                const kind = dailyRewardKind(item);
                const special =
                  kind === 'pack' ? ' is-booster' : kind === 'diamonds' ? ' is-diamond' : '';
                const finale = item.day === 30 ? ' is-finale' : '';
                const major = item.packSlug
                  ? '1 Booster'
                  : item.diamonds
                    ? `${Number(item.diamonds)} Diamantes`
                    : item.coins
                      ? `${Number(item.coins).toLocaleString('pt-BR')} Ouro`
                      : item.chips
                        ? `${Number(item.chips)} Chips`
                        : item.cosmetics?.length
                          ? `${item.cosmetics.length} Cosmético(s)`
                          : item.cards?.length
                            ? `${item.cards.length} Carta(s)`
                            : 'Prêmio';
                const displayMajor =
                  item.packSlug && Number(item.packQuantity || 1) > 1
                    ? `${item.packQuantity} Boosters`
                    : item.randomCards?.length && !item.diamonds && !item.coins
                      ? `${item.randomCards.reduce((n, c) => n + Number(c.quantity || 1), 0)} Carta(s) Aleatória(s)`
                      : major;
                const foot = item.packSlug
                  ? item.packName || item.packSlug
                  : item.diamonds && item.coins
                    ? `+ ${Number(item.coins).toLocaleString('pt-BR')} Ouro`
                    : item.chips && !item.coins
                      ? 'Chips de Torneio'
                      : 'Recompensa diária';

                const className = `md-daily-card${special}${finale}${completed ? ' is-completed' : ''}${highlighted ? ' is-current' : ''}${claimable ? ' is-claimable' : ''}${upcoming ? ' is-upcoming' : ''}`;
                const ariaLabel = `Dia ${item.day}: ${dailyRewardLabel(item)}${claimable ? '. Toque para resgatar agora.' : ''}`;

                const badge = completed ? (
                  <span className="md-daily-card-tag is-done">✓</span>
                ) : item.day === 30 ? (
                  <span className="md-daily-card-tag">FINAL</span>
                ) : item.packSlug ? (
                  <span className="md-daily-card-tag">PACK</span>
                ) : item.diamonds ? (
                  <span className="md-daily-card-tag is-diamond">EXTRA</span>
                ) : null;

                const content = (
                  <>
                    <div className="md-daily-card-top">
                      <span className="md-daily-card-day">
                        DIA {String(item.day).padStart(2, '0')}
                      </span>
                      {badge}
                    </div>
                    <div className="md-daily-card-media">
                      <img
                        className="md-daily-card-art"
                        src={dailyRewardArt(item)}
                        alt=""
                        loading="lazy"
                      />
                    </div>
                    <div className="md-daily-card-copy">
                      <strong className="md-daily-card-major">{displayMajor}</strong>
                      <span className="md-daily-card-sub">{foot}</span>
                    </div>
                    {claimable ? <span className="md-daily-card-cta">Resgatar</span> : null}
                  </>
                );

                if (claimable) {
                  return (
                    <button
                      key={item.day}
                      type="button"
                      data-daily-claim-day={item.day}
                      className={className}
                      aria-label={ariaLabel}
                      disabled={claimMutation.isPending}
                      onClick={() => claimMutation.mutate()}
                    >
                      {content}
                    </button>
                  );
                }

                return (
                  <article key={item.day} className={className} aria-label={ariaLabel}>
                    {content}
                  </article>
                );
              })}
            </div>
          </div>

          <footer className="md-daily-footer">
            <div className="md-daily-footer-note">
              {statusMessage ? (
                <p id="daily-reward-message" className="md-daily-message" role="status">
                  {statusMessage}
                </p>
              ) : (
                <small>Ciclo diário atualizado à meia-noite (America/Fortaleza).</small>
              )}
            </div>

            <div className="md-daily-actions">
              {lastClaimed ? (
                <button
                  className="md-daily-btn-ghost"
                  type="button"
                  id="daily-reward-repeat-result"
                  onClick={() => {
                    setOpen(false);
                    setResultModalOpen(true);
                  }}
                >
                  Ver último prêmio
                </button>
              ) : null}
              <button
                className="md-daily-btn-ghost"
                type="button"
                id="daily-reward-dismiss"
                onClick={() => setOpen(false)}
              >
                Depois
              </button>
              <button
                className="md-daily-btn-primary"
                type="button"
                id="daily-reward-claim"
                disabled={!data || data.claimedToday || claimMutation.isPending}
                onClick={() => claimMutation.mutate()}
              >
                {claimMutation.isPending
                  ? 'Resgatando…'
                  : data?.claimedToday
                    ? 'Resgatado hoje ✓'
                    : 'Resgatar recompensa de hoje'}
              </button>
            </div>
          </footer>
        </section>
      </div>

      <div
        className={`md-daily-result-backdrop${resultModalOpen ? '' : ' hidden'}`}
        id="daily-reward-result-modal"
        role="dialog"
        aria-modal="true"
        aria-hidden={!resultModalOpen}
        aria-labelledby="daily-reward-result-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) setResultModalOpen(false);
        }}
      >
        <section className="md-daily-result-panel">
          <button
            type="button"
            id="daily-reward-result-close"
            className="md-daily-close"
            aria-label="Fechar prêmio recebido"
            onClick={() => setResultModalOpen(false)}
          >
            ×
          </button>
          <div className="md-daily-result-sigil" aria-hidden="true">
            ✦
          </div>
          <span className="md-daily-result-eyebrow" id="daily-reward-result-day">
            {lastClaimed?.day ? `DIA ${lastClaimed.day} · RECOMPENSA RESGATADA` : 'RECOMPENSA RESGATADA'}
          </span>
          <h2 id="daily-reward-result-title">
            {isPackClaimed ? 'Booster conquistado!' : 'Recompensa recebida!'}
          </h2>
          <p id="daily-reward-result-subtitle" className="md-daily-result-subtitle">
            {isPackClaimed
              ? `${claimedPackCount} ${claimedPackCount === 1 ? 'booster' : 'boosters'} de ${lastClaimed?.packName || 'Booster'} recebido(s) gratuitamente. ${claimedCardsCount} ${claimedCardsCount === 1 ? 'carta foi registrada' : 'cartas foram registradas'} na sua coleção.`
              : 'Sua recompensa foi creditada na sua carteira com sucesso.'}
          </p>
          <div className="md-daily-result-prizes" id="daily-reward-result-prizes" aria-live="polite">
            {Number(lastClaimed?.coins || 0) > 0 ? (
              <div className="md-daily-result-prize">
                <img src="/assets/game-icons/ouro.webp" alt="" />
                <div className="md-daily-result-prize-copy">
                  <small>Ouro recebido</small>
                  <strong>+{Number(lastClaimed?.coins).toLocaleString('pt-BR')}</strong>
                </div>
              </div>
            ) : null}
            {Number(lastClaimed?.diamonds || 0) > 0 ? (
              <div className="md-daily-result-prize is-diamond">
                <img src="/assets/game-icons/diamantes.webp" alt="" />
                <div className="md-daily-result-prize-copy">
                  <small>Diamantes recebidos</small>
                  <strong>+{Number(lastClaimed?.diamonds).toLocaleString('pt-BR')}</strong>
                </div>
              </div>
            ) : null}
            {Number(lastClaimed?.chips || 0) > 0 ? (
              <div className="md-daily-result-prize">
                <img src="/assets/game-icons/chips.webp" alt="" />
                <div className="md-daily-result-prize-copy">
                  <small>Chips de torneio</small>
                  <strong>+{Number(lastClaimed?.chips).toLocaleString('pt-BR')}</strong>
                </div>
              </div>
            ) : null}
            {(lastClaimed?.cosmetics ?? []).map((key, idx) => {
              const info = cosmeticVisuals[idx];
              return (
                <div key={`${key}-${idx}`} className="md-daily-result-prize">
                  <img
                    src={safeRewardArt(info?.imageUrl) || '/assets/metaduel-emblem.svg'}
                    alt=""
                  />
                  <div className="md-daily-result-prize-copy">
                    <small>Cosmético recebido</small>
                    <strong>{info?.label || String(key).replace(/_/g, ' ')}</strong>
                  </div>
                </div>
              );
            })}
            {lastClaimed?.randomCardResults?.length ? (
              <div className="md-daily-result-prize">
                <img src="/assets/cards/metaduel-card-back.svg" alt="" />
                <div className="md-daily-result-prize-copy">
                  <small>Cartas aleatórias</small>
                  <strong>
                    {lastClaimed.randomCardResults.length} carta(s) adicionada(s) à coleção
                  </strong>
                </div>
              </div>
            ) : null}
            {(lastClaimed?.directCards ?? []).map((card, idx) => {
              const info = cardVisuals[idx];
              const cardId = Number(card.cardId || 0);
              const imgSrc =
                safeRewardArt(info?.imageUrl) ||
                (cardId > 0
                  ? `https://images.ygoprodeck.com/images/cards/${cardId}.jpg`
                  : '/assets/metaduel-emblem.svg');
              return (
                <div key={`${cardId}-${idx}`} className="md-daily-result-prize">
                  <img src={imgSrc} alt="" referrerPolicy="no-referrer" />
                  <div className="md-daily-result-prize-copy">
                    <small>Carta recebida</small>
                    <strong>
                      {info?.label || `Carta #${cardId}`} ×{Number(card.quantity || 1)}
                    </strong>
                  </div>
                </div>
              );
            })}
            {isPackClaimed ? (
              <div className="md-daily-result-prize is-booster">
                <img src={dailyRewardArt(lastClaimed)} alt="" />
                <div className="md-daily-result-prize-copy">
                  <small>{claimedPackCount} booster(s) gratuito(s)</small>
                  <strong>{lastClaimed?.packName || 'Booster'}</strong>
                  <em>
                    {claimedCardsCount} {claimedCardsCount === 1 ? 'carta' : 'cartas'} na coleção ·
                    sem custo de Ouro ou Chips
                  </em>
                </div>
              </div>
            ) : null}
          </div>
          <div className="md-daily-result-footer">
            <span>Uma conquista por dia, uma jornada de 30 dias.</span>
            <button
              type="button"
              className="md-daily-btn-primary"
              id="daily-reward-result-action"
              onClick={() => setResultModalOpen(false)}
            >
              Concluir resgate ✓
            </button>
          </div>
        </section>
      </div>
      <RewardOpeningSequence source="daily" steps={openingSteps} onAdvance={() => {
        if (openingSteps.length === 1) setResultModalOpen(true);
        setOpeningSteps(prev => prev.slice(1));
      }} />
    </>
  );
}
