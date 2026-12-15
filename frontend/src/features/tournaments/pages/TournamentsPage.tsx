import { ChampionPortrait } from '../components/ChampionPortrait';
import { TournamentMonthCalendar } from '../components/TournamentCentralAAA';
import { filterTournamentList } from '../utils/calendar';
import './tournaments-central.css';
import { entryFeeLabel } from '@/features/tournaments/utils/entryFee';
import { PlayerName, cachedPlayerLabel } from '@/components/shared/player-name/PlayerName';
import './tournaments-aaa.css';
import { RANK_TIERS } from '@/lib/rankTiers';
import { attributeLabel } from '@/features/tournaments/utils/attributes';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CalendarDays,
  Crown,
  History,
  RefreshCw,
  ScrollText,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { connectSocket } from '@/lib/socket';
import { toast } from '@/lib/toast';
import { useSectionHero } from '@/lib/useSectionHero';
import {
  fetchDeckDetail,
  fetchMyDecks,
  fetchPublicBanlist,
} from '@/features/decks/services/decks.service';
import {
  checkInTournament,
  fetchTournamentCards,
  fetchTournamentCategoryBanners,
  fetchTournamentDetail,
  fetchTournamentHubSummary,
  fetchTournaments,
  registerForTournament,
  unregisterFromTournament,
  updateTournamentDeck,
  type TournamentEntryFee,
  type TournamentCategory,
  type TournamentCategoryBannersPayload,
  type TournamentDuelProgressPayload,
  type TournamentTab,
} from '@/features/tournaments/services/tournaments.service';
import { consolidateBanlistEntries } from '@/features/tournaments/utils/deckValidation';
import { TournamentRightRail } from '@/features/tournaments/components/TournamentRightRail';
import { TournamentDetailPanel } from '@/features/tournaments/components/TournamentDetailPanel';

const CATEGORY_META: Record<
  TournamentCategory,
  { label: string; glyph: string; fallbackBanner: string }
> = {
  weekly: {
    label: 'Semanais',
    glyph: '▦',
    fallbackBanner: '/assets/tournaments/banner-semanal-exemplo-016160.jpg',
  },
  monthly: {
    label: 'Mensais',
    glyph: '♛',
    fallbackBanner: '/assets/section-heroes/central-torneios.webp',
  },
  flash: {
    label: 'Modo Blitz',
    glyph: '⚡',
    fallbackBanner: '/assets/section-heroes/central-torneios.webp',
  },
  special: {
    label: 'Especiais',
    glyph: '✦',
    fallbackBanner: '/assets/section-heroes/central-torneios.webp',
  },
};

function formatDatePt(raw?: string | null): string {
  if (!raw) return 'Sem data';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Sem data';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusLabelPt(status: string, full: boolean): string {
  if (status === 'scheduled') return full ? 'Vagas esgotadas' : 'Inscrições abertas';
  if (status === 'live') return 'Ao vivo';
  if (status === 'completed') return 'Encerrado';
  return status;
}

function resolveCategoryBanner(
  payload: TournamentCategoryBannersPayload | undefined,
  category: TournamentCategory,
): string | null {
  if (!payload) return null;
  if (Array.isArray(payload)) {
    return payload.find((b) => b.category === category)?.imageUrl ?? null;
  }
  const url = payload[category];
  return typeof url === 'string' && url.trim() ? url : null;
}

export default function TournamentsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const hero = useSectionHero('torneios');
  const [tab, setTab] = useState<TournamentTab>('weekly');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [openBanlistOnEntry, setOpenBanlistOnEntry] = useState(false);
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [liveProgressByMatch, setLiveProgressByMatch] = useState<
    Map<number, TournamentDuelProgressPayload>
  >(() => new Map());
  const notifiedMatchIdsRef = useRef<Set<number>>(new Set());

  const listQuery = useQuery({
    queryKey: queryKeys.tournaments.list,
    queryFn: fetchTournaments,
    refetchOnMount: 'always',
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const hubQuery = useQuery({
    queryKey: queryKeys.tournaments.hub,
    queryFn: fetchTournamentHubSummary,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const bannersQuery = useQuery({
    queryKey: queryKeys.tournaments.banners,
    queryFn: fetchTournamentCategoryBanners,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.tournaments.detail(selectedId ?? 0),
    queryFn: () => fetchTournamentDetail(selectedId!),
    refetchOnMount: 'always',
    enabled: selectedId !== null,
    staleTime: CACHE_TIMES.REALTIME.staleTime,
  });

  const detail = detailQuery.data;
  const isScheduledDetail = selectedId !== null && detail?.tournament.status === 'scheduled';

  const decksQuery = useQuery({
    queryKey: queryKeys.decks.mine,
    queryFn: fetchMyDecks,
    enabled: selectedId !== null,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const tournamentCardsQuery = useQuery({
    queryKey: queryKeys.tournaments.cards,
    queryFn: fetchTournamentCards,
    enabled: isScheduledDetail,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const globalBanlistQuery = useQuery({
    queryKey: queryKeys.cards.banlist,
    queryFn: fetchPublicBanlist,
    enabled: selectedId !== null && detail?.banlist?.custom === false,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const selectedDeckNum = Number(selectedDeckId || 0);
  const selectedDeckDetailQuery = useQuery({
    queryKey: queryKeys.decks.detail(selectedDeckNum),
    queryFn: () => fetchDeckDetail(selectedDeckNum),
    enabled: isScheduledDetail && selectedDeckNum > 0,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const decks = decksQuery.data?.data ?? [];

  // Sincroniza o deck selecionado ao abrir um torneio ou quando o deck inscrito muda no servidor.
  // Só reaplica o deck inscrito quando o par torneio/deck muda: reaplicar a cada render desfazia a
  // escolha do usuário e impedia trocar o deck inscrito (PATCH /:id/deck).
  const syncedRegisteredDeckRef = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId === null) {
      syncedRegisteredDeckRef.current = null;
      setSelectedDeckId('');
      return;
    }
    const registeredDeckId = detail?.viewer?.deckId ?? detail?.tournament.myDeckId ?? null;
    if (registeredDeckId) {
      const key = `${selectedId}:${registeredDeckId}`;
      if (syncedRegisteredDeckRef.current !== key) {
        syncedRegisteredDeckRef.current = key;
        setSelectedDeckId(String(registeredDeckId));
      }
      return;
    }
    syncedRegisteredDeckRef.current = null;
    if (!selectedDeckId && decks.length > 0) {
      const preferred = decks.find((d) => d.isActive) ?? decks[0];
      if (preferred) setSelectedDeckId(String(preferred.id));
    }
  }, [selectedId, detail?.tournament.myDeckId, detail?.viewer?.deckId, decks, selectedDeckId]);

  // Escuta atualizações em tempo real da central e progresso ao vivo dos duelos de torneio.
  useEffect(() => {
    const socket = connectSocket();
    const onUpdate = (payload?: { tournamentId?: number }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.tournaments.list });
      void qc.invalidateQueries({ queryKey: queryKeys.tournaments.hub });
      if (selectedId && (!payload?.tournamentId || Number(payload.tournamentId) === selectedId)) {
        void qc.invalidateQueries({ queryKey: queryKeys.tournaments.detail(selectedId) });
      }
    };
    const onDuelProgress = (payload?: TournamentDuelProgressPayload) => {
      const matchId = Number(payload?.matchId || 0);
      if (!matchId || !payload) return;
      setLiveProgressByMatch((prev) => {
        const next = new Map(prev);
        next.set(matchId, payload);
        return next;
      });
    };

    socket.on('tournament:update', onUpdate);
    socket.on('tournament:duel-progress', onDuelProgress);
    return () => {
      socket.off('tournament:update', onUpdate);
      socket.off('tournament:duel-progress', onDuelProgress);
    };
  }, [qc, selectedId]);

  const myMatches = hubQuery.data?.myMatches ?? [];

  // Notifica uma única vez quando uma partida do jogador ficar pronta (ready).
  useEffect(() => {
    const readyMatches = myMatches.filter((m) => m.matchStatus === 'ready');
    for (const match of readyMatches) {
      if (notifiedMatchIdsRef.current.has(match.matchId)) continue;
      notifiedMatchIdsRef.current.add(match.matchId);
      if (notifiedMatchIdsRef.current.size > 120) {
        notifiedMatchIdsRef.current = new Set([match.matchId]);
      }
      toast({
        title: `⚔ Seu confronto em ${match.title} está pronto!`,
        description: `Rival: ${cachedPlayerLabel(match.opponentName,match.opponentId)}`,
      });
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new window.Notification('MetaDuel · Partida de torneio pronta', {
            body: `${match.title} · ${cachedPlayerLabel(match.opponentName,match.opponentId)}`,
            tag: `metaduel-match-${match.matchId}`,
          });
        } catch {
          // Avisos no dispositivo são opcionais.
        }
      }
    }
  }, [myMatches]);

  const invalidateTournamentQueries = async (id: number) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.tournaments.list }),
      qc.invalidateQueries({ queryKey: queryKeys.tournaments.detail(id) }),
      qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
      qc.invalidateQueries({ queryKey: ['shop', 'economy-history'] }),
      qc.invalidateQueries({ queryKey: queryKeys.tournaments.hub }),
    ]);
  };

  const registerMutation = useMutation({
    mutationFn: (request: { id: number; deckId: number; expectedEntryFee?: TournamentEntryFee }) => registerForTournament(request.id, request.deckId, request.expectedEntryFee),
    onSuccess: async (res, request) => {
      await invalidateTournamentQueries(request.id);
      toast({ title: 'Inscrição confirmada!', description: res.message, variant: 'success' });
    },
    onError: (err, request) => {
      void invalidateTournamentQueries(request.id);
      toast({
        title: 'Erro na inscrição',
        description: err instanceof ApiError ? err.message : 'Selecione um deck válido.',
        variant: 'destructive',
      });
    },
  });

  const updateDeckMutation = useMutation({
    mutationFn: () => updateTournamentDeck(selectedId!, Number(selectedDeckId)),
    onSuccess: async (res) => {
      if (selectedId !== null) await invalidateTournamentQueries(selectedId);
      toast({
        title: 'Deck do torneio atualizado!',
        description: res.message || 'Seu novo deck foi salvo para o torneio.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível trocar o deck',
        description: err instanceof ApiError ? err.message : 'Selecione um deck válido.',
        variant: 'destructive',
      });
    },
  });

  const unregisterMutation = useMutation({
    mutationFn: () => unregisterFromTournament(selectedId!),
    onSuccess: async () => {
      if (selectedId !== null) await invalidateTournamentQueries(selectedId);
      toast({ title: 'Inscrição cancelada' });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível cancelar',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const checkInMutation = useMutation({
    mutationFn: () => checkInTournament(selectedId!),
    onSuccess: async (res) => {
      if (selectedId !== null) await invalidateTournamentQueries(selectedId);
      toast({
        title: 'Check-in confirmado!',
        description: res.message || 'Você está pronto para a 1ª rodada.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Check-in indisponível',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'warning',
      });
    },
  });

  const tournaments = listQuery.data?.tournaments ?? [];
  const hub = hubQuery.data;

  const isCategoryTab =
    tab === 'weekly' || tab === 'monthly' || tab === 'flash' || tab === 'special';

  const activeCategoryBanner = useMemo(() => {
    const key: TournamentCategory = isCategoryTab ? tab : 'weekly';
    return resolveCategoryBanner(bannersQuery.data?.banners, key) || CATEGORY_META[key].fallbackBanner;
  }, [bannersQuery.data?.banners, isCategoryTab, tab]);

  const filtered = useMemo(() => filterTournamentList(tournaments, tab), [tournaments, tab]);

  const pageSize = 12;
  const totalRecords = tab === 'champions' ? (hub?.champions?.length ?? 0) : filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageOffset = (currentPage - 1) * pageSize;

  const featuredTournament = useMemo(() => {
    const category: TournamentCategory = isCategoryTab ? tab : 'weekly';
    const eligible = tournaments.filter(
      (t) => ['scheduled', 'live'].includes(t.status) && String(t.category || 'weekly') === category,
    );
    return eligible.find((t) => t.status === 'live') ?? eligible[0] ?? null;
  }, [tournaments, tab, isCategoryTab]);

  const readyOrActiveMatch = useMemo(
    () => myMatches.find((m) => ['ready', 'starting', 'active'].includes(m.matchStatus)) ?? null,
    [myMatches],
  );

  const consolidatedBanlist = useMemo(() => {
    if (!detail) return [];
    if (detail.banlist?.custom) {
      return consolidateBanlistEntries(detail.banlist.entries ?? []);
    }
    return consolidateBanlistEntries(globalBanlistQuery.data?.entries ?? []);
  }, [detail, globalBanlistQuery.data?.entries]);

  const fallbackCalendar = useMemo(
    () =>
      tournaments
        .filter((t) => ['scheduled', 'live'].includes(t.status))
        .map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category,
          status: t.status,
          startsAt: t.startsAt,
          participants: t.participants,
          maxPlayers: t.maxPlayers,
        })),
    [tournaments],
  );

  const detailOpen = Boolean(selectedId && detail?.tournament);
  const isRefreshing = listQuery.isFetching || hubQuery.isFetching;

  const paginate = (next: number) => { setPage(next); requestAnimationFrame(() => document.getElementById('tournament-central-main')?.scrollIntoView({block:'start',behavior:'instant'})); };
  function selectTab(nextTab: TournamentTab) {
    setSelectedId(null);
    setTab(nextTab);
    setPage(1);
    // A navegação é real: após escolher um painel, apresenta o seu conteúdo.
    requestAnimationFrame(() => document.getElementById('tournament-central-main')?.scrollIntoView({block:'start',behavior:'instant'}));
  }

  function openTournament(id: number, expandBanlist = false) {
    setOpenBanlistOnEntry(expandBanlist);
    setSelectedId(id);
    requestAnimationFrame(() => document.getElementById('tournament-central-main')?.scrollIntoView({block:'start',behavior:'instant'}));
  }

  const heroTitleText =
    hero.titlePrefix != null || hero.titleAccent
      ? `${hero.titlePrefix ? `${hero.titlePrefix} ` : ''}${hero.titleAccent || ''}`.trim()
      : 'Central de Torneios';

  return (
    <section
      className={`view active tournament-view tournament-arena-view tournament-circuit-view tournaments-aaa${detailOpen ? ' tc-event-fullview' : ''}`}
      id="view-torneios"
      aria-label="Central competitiva de torneios"
    >
      {!detailOpen ? (
        <div className="ta-header-block">
          <header className={`ta-hero-banner${hero.imageUrl ? ' has-cover' : ''}`}>
            <div className="ta-hero-bg" aria-hidden="true">
              {hero.imageUrl ? (
                <img
                  className="md-section-cover-media ta-hero-cover"
                  src={hero.imageUrl}
                  data-focus={hero.imageFocus}
                  alt=""
                  decoding="async"
                />
              ) : null}
              <div className="ta-hero-scrim" />
            </div>

            <div className="ta-hero-content">
              <div className="ta-hero-eyebrow">
                <span className="ta-hero-eyebrow-line" aria-hidden="true" />
                <span>{hero.eyebrow || 'ARENA / CIRCUITO COMPETITIVO'}</span>
              </div>

              <div className="ta-hero-plaque">
                <div className="ta-hero-plaque-inner">
                  <h1>{heroTitleText}</h1>
                </div>
              </div>

              <p className="hero-subtitle ta-hero-subtitle">
                {hero.description ||
                  'Acompanhe torneios em andamento, abra a chave detalhada e dispute eventos com premiação exclusiva.'}
              </p>
            </div>
          </header>

          <div className="ta-header-actions" role="toolbar" aria-label="Ações rápidas da Central de Torneios">
            <div className="ta-header-actions-group">
              <button
                type="button"
                data-tc-tab="registered"
                className={`ta-action-pill${tab === 'registered' && !selectedId ? ' active' : ''}`}
                onClick={() => selectTab('registered')}
              >
                <Users className="ta-action-pill-icon" aria-hidden="true" />
                <span>Meus torneios</span>
              </button>

              <button
                type="button"
                data-tc-tab="season"
                className={`ta-action-pill${tab === 'season' && !selectedId ? ' active' : ''}`}
                onClick={() => selectTab('season')}
              >
                <Trophy className="ta-action-pill-icon" aria-hidden="true" />
                <span>Temporada e ranking</span>
              </button>

              <button
                type="button"
                id="tournament-refresh-btn"
                className={`ta-action-pill${isRefreshing ? ' is-refreshing' : ''}`}
                onClick={() => {
                  void listQuery.refetch();
                  void hubQuery.refetch();
                }}
              >
                <RefreshCw className="ta-action-pill-icon" aria-hidden="true" />
                <span>Atualizar</span>
              </button>
            </div>

            <div className="ta-header-actions-group ta-header-actions-group--end">
              <button
                type="button"
                data-tc-tab="rules"
                className={`ta-action-pill${tab === 'rules' && !selectedId ? ' active' : ''}`}
                onClick={() => selectTab('rules')}
              >
                <ScrollText className="ta-action-pill-icon" aria-hidden="true" />
                <span>Regulamento</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="tc-shell">
        <main className="tc-main" id="tournament-central-main">
          {!detailOpen && isCategoryTab ? (
            <section
              className={`tc-feature tc-feature-${tab}`}
              id="tournament-feature"
              aria-label="Torneio em destaque"
            >
              <div className="tc-feature-art" id="tournament-feature-art">
                <img
                  src={featuredTournament?.bannerUrl || activeCategoryBanner}
                  alt={`Banner da categoria ${CATEGORY_META[tab].label}`}
                  decoding="async"
                />
              </div>
              <div className="ta-feature-content">
                <span className="ta-kicker">
                  <Crown className="ta-inline-icon" aria-hidden="true" />
                  {featuredTournament ? 'Torneio em destaque' : 'Circuito competitivo'}
                </span>
                <h2>{featuredTournament?.title || `Torneios ${CATEGORY_META[tab].label}`}</h2>
                <p>{featuredTournament?.description || (featuredTournament ? 'Dispute sua vaga e conquiste o pódio.' : 'Acompanhe os próximos eventos desta categoria.')}</p>
                {featuredTournament && <>
                  <div className="ta-feature-facts"><span>⚔ {featuredTournament.format || 'MD1'}</span><span>▦ {formatDatePt(featuredTournament.startsAt)}</span><span>♙ {featuredTournament.participants}/{featuredTournament.maxPlayers} vagas</span></div>
                  <div className="ta-feature-tags">
                    <span className="ta-attribute">Inscrição: {entryFeeLabel(featuredTournament.entryFee)}</span>
                    {featuredTournament.requiredAttribute && <span className="ta-attribute">Atributo: {attributeLabel(featuredTournament.requiredAttribute)}</span>}
                    {featuredTournament.requiredPatent && <span className="ta-attribute">Patente: {RANK_TIERS.find(tier => tier.color === featuredTournament.requiredPatent)?.name || featuredTournament.requiredPatent}</span>}
                  </div>
                  <button type="button" id="tournament-feature-button" className="tc-gold-button" onClick={() => openTournament(featuredTournament.id)}>{featuredTournament.status === 'live' ? 'Acompanhar chave' : 'Ver torneio'} ›</button>
                </>}
              </div>
            </section>
          ) : null}

          {!detailOpen && (
            <nav className="tc-nav" aria-label="Categorias da Central de Torneios">
              <div className="ta-nav-group">
                {(
                  [
                    ['weekly', CalendarDays, 'Semanais'],
                    ['monthly', Crown, 'Mensais'],
                    ['flash', Zap, 'Modo Blitz'],
                    ['special', Sparkles, 'Especiais'],
                  ] as const
                ).map(([key, Icon, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-tc-tab={key}
                    className={`tc-nav-link${tab === key && !selectedId ? ' active' : ''}`}
                    onClick={() => selectTab(key)}
                  >
                    <Icon className="ta-nav-icon" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="ta-nav-group ta-nav-group--secondary">
                {(
                  [
                    ['live', Swords, 'Ao vivo'],
                    ['history', History, 'Histórico'],
                    ['champions', Award, 'Hall dos Campeões'],
                  ] as const
                ).map(([key, Icon, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-tc-tab={key}
                    className={`tc-nav-link ta-nav-link--secondary${tab === key && !selectedId ? ' active' : ''}`}
                    onClick={() => selectTab(key)}
                  >
                    <Icon className="ta-nav-icon" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </nav>
          )}


          {!detailOpen && readyOrActiveMatch ? (
            <section
              className="tc-activity"
              id="tournament-my-match-alert"
              role="alert"
              aria-live="polite"
            >
              <span className="ta-activity-icon" aria-hidden="true">
                <Swords size={22} />
              </span>
              <span>
                <strong>
                  {readyOrActiveMatch.matchStatus === 'ready'
                    ? 'Sua partida está pronta!'
                    : 'Seu confronto está em andamento'}
                </strong>
                <small>
                  {readyOrActiveMatch.title} · Rodada {readyOrActiveMatch.round} · Rival:{' '}
                  {<PlayerName name={readyOrActiveMatch.opponentName} userId={readyOrActiveMatch.opponentId}/>}.{' '}
                  {readyOrActiveMatch.matchStatus === 'ready'
                    ? 'Aguarde o pareamento automático.'
                    : 'Use Voltar ao Duelo na arena caso já tenha iniciado.'}
                </small>
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openTournament(readyOrActiveMatch.tournamentId)}
                >
                  Ver chave
                </button>
                {readyOrActiveMatch.matchStatus !== 'ready' ? (
                  <button type="button" onClick={() => navigate('/duelo')}>
                    Ir para o Duelo ↗
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          {selectedId === null && <TournamentMonthCalendar items={listQuery.data ? fallbackCalendar : (hub?.calendar ?? fallbackCalendar)} onOpenTournament={openTournament} loading={listQuery.isPending && hubQuery.isPending} error={listQuery.isError && hubQuery.isError}/>}
          {detailOpen && detail ? (
            <TournamentDetailPanel
              key={`${detail.tournament.id}-${openBanlistOnEntry ? 'ban' : 'def'}`}
              detail={detail}
              generalRules={hub?.generalRules}
              banlistEntries={consolidatedBanlist}
              banlistLoadError={!detail.banlist?.custom && globalBanlistQuery.isError}
              initialBanlistOpen={openBanlistOnEntry}
              decks={decks}
              selectedDeckId={selectedDeckId}
              onSelectDeckId={setSelectedDeckId}
              selectedDeckDetail={selectedDeckDetailQuery.data}
              isLoadingDeckDetail={selectedDeckDetailQuery.isFetching}
              tournamentCards={tournamentCardsQuery.data?.cards}
              liveProgressByMatch={liveProgressByMatch}
              isRegistering={registerMutation.isPending}
              isUpdatingDeck={updateDeckMutation.isPending}
              isCheckingIn={checkInMutation.isPending}
              isUnregistering={unregisterMutation.isPending}
              onRegister={() => registerMutation.mutate({ id: detail.tournament.id, deckId: Number(selectedDeckId), expectedEntryFee: detail.tournament.entryFee })}
              onSaveDeck={() => updateDeckMutation.mutate()}
              onCheckIn={() => checkInMutation.mutate()}
              onUnregister={() => unregisterMutation.mutate()}
              onBack={() => {
                setSelectedId(null);
                setOpenBanlistOnEntry(false);
              }}
              onOpenDecks={() => navigate('/decks')}
            />
          ) : selectedId && detailQuery.isPending ? (
            <section className="tournament-surface tc-list-shell">
              <p className="tc-empty-rail">Carregando detalhes do torneio…</p>
            </section>
          ) : selectedId && detailQuery.isError ? (
            <section className="tournament-surface tc-list-shell"><p>Não foi possível carregar o torneio.</p><button className="tc-gold-button" onClick={() => void detailQuery.refetch()}>Tentar novamente</button> <button className="btn btn-outline" onClick={() => setSelectedId(null)}>Voltar</button></section>
          ) : tab === 'rules' ? (
            <section className="tournament-surface tc-list-shell">
              <div className="tc-content-heading">
                <div>
                  <small>CENTRAL COMPETITIVA</small>
                  <h2>Regulamento Geral</h2>
                </div>
              </div>
              <div className="tc-article">
                <div className="tc-article-symbol" aria-hidden="true">
                  ▤
                </div>
                <h3>Regulamento Geral</h3>
                <p>
                  {hub?.generalRules ||
                    'Inscrição gratuita ou com taxa indicada no evento. Deck próprio com 40 a 60 cartas no Main Deck. Formato MD1, eliminatória simples, banlist específica do evento. Check-in obrigatório apenas quando indicado. O pareamento ocorre no início.'}
                </p>
                <h4>Regras e Conduta</h4>
                <p>
                  O formato jogável é MD1 em eliminatória simples. A banlist é específica de cada
                  competição. Um jogador não pode registrar duas inscrições no mesmo evento e
                  somente cartas de sua coleção são válidas.
                </p>
                <h4>Check-in, desconexão e W.O.</h4>
                <p>
                  Quando exigido, o check-in abre 30 minutos antes do início. Confrontos são
                  resolvidos pelo motor e ausências seguem os prazos configurados.
                </p>
                {hub?.seasonRules ? (
                  <>
                    <h4>Pontuação da Temporada</h4>
                    <p>{hub.seasonRules}</p>
                  </>
                ) : null}
              </div>
            </section>
          ) : tab === 'champions' ? (
            <section className="tournament-surface tc-list-shell">
              <div className="tc-content-heading">
                <div>
                  <small>GALERIA IMORTAL · METADUEL</small>
                  <h2>Hall dos Campeões</h2>
                </div>
              </div>
              {hubQuery.isPending ? (
                <p className="tc-empty-rail">Carregando campeões…</p>
              ) : !(hub?.champions?.length) ? (
                <div className="tc-empty">
                  O Hall dos Campeões será preenchido com torneios finalizados.
                </div>
              ) : (
                <div className="tc-champions-grid">
                  {hub.champions.slice(pageOffset,pageOffset+pageSize).map((c) => (
                    <article key={c.userId} className="tc-champion-card">
                      <div className="tc-champion-medal">
                        <img
                          src={c.trophyImage || '/assets/trophies/trophy-gold.png'}
                          alt={`Troféu de ${c.username}`}
                          loading="lazy"
                        />
                      </div>
                      <ChampionPortrait champion={c}/>
                      <div>
                        <button
                          type="button"
                          onClick={() => navigate(`/perfil/${encodeURIComponent(c.username)}`)}
                        >
                          {<PlayerName name={c.username} userId={c.userId}/>}
                        </button>
                        <small>
                          Última conquista: {c.lastWin ? formatDatePt(c.lastWin) : 'Recente'}
                        </small>
                      </div>
                      <strong>
                        {c.titles} {c.titles === 1 ? 'título' : 'títulos'}
                      </strong>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : tab === 'season' ? (
            <section className="tournament-surface tc-list-shell">
              <div className="tc-content-heading">
                <div>
                  <small>PONTOS DE TORNEIO (PT)</small>
                  <h2>{hub?.season?.title || hub?.season?.name || 'Temporada Competitiva'}</h2>
                </div>
                <span className="tc-registered-tag">
                  Seus PT:{' '}
                  <strong>{Number(hub?.mySeasonPoints ?? 0).toLocaleString('pt-BR')}</strong>
                </span>
              </div>
              <div className="tc-season-full">
                <div className="tc-article">
                  <h3>{hub?.season?.title || hub?.season?.name || 'Nenhuma temporada ativa'}</h3>
                  <p>
                    {hub?.season
                      ? `Período: ${formatDatePt(hub.season.startAt)} até ${formatDatePt(hub.season.endAt)}. Você tem ${Number(hub.mySeasonPoints ?? 0).toLocaleString('pt-BR')} PT.`
                      : 'A próxima temporada será exibida quando a administração a iniciar.'}
                  </p>
                  {hub?.seasonRules ? <small>{hub.seasonRules}</small> : null}
                </div>
                <h3>Classificação da temporada</h3>
                <div className="tc-standing-list">
                  {!(hub?.standings?.length) ? (
                    <p className="tc-empty">Nenhum torneio encerrado nesta temporada.</p>
                  ) : (
                    hub.standings.map((row) => (
                      <div key={row.userId}>
                        <b>{row.rank}º</b>
                        <button
                          type="button"
                          onClick={() => navigate(`/perfil/${encodeURIComponent(row.username)}`)}
                        >
                          {<PlayerName name={row.username} userId={row.userId}/>}
                        </button>
                        <small>
                          {row.titles} título(s) · {row.events} participação(ões)
                        </small>
                        <strong>{Number(row.points).toLocaleString('pt-BR')} PT</strong>
                      </div>
                    ))
                  )}
                </div>
                {hub?.previousSeasons && hub.previousSeasons.length > 0 ? (
                  <>
                    <h3>Temporadas anteriores</h3>
                    <div className="tc-season-history">
                      {hub.previousSeasons.map((s) => (
                        <div key={s.id}>
                          <strong>{s.title || s.name}</strong>
                          <small>
                            {formatDatePt(s.startAt)} – {formatDatePt(s.endAt)}
                          </small>
                        </div>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            </section>
          ) : (
            <section id="tournament-list-shell" className="tournament-surface tc-list-shell">
              <div className="tc-content-heading">
                <div>
                  <small>
                    {isCategoryTab ? 'CATEGORIA OFICIAL DO CIRCUITO' : 'CENTRAL COMPETITIVA'}
                  </small>
                  <h2>
                    {tab === 'registered'
                      ? 'Meus Torneios'
                      : tab === 'history'
                        ? 'Histórico de Torneios'
                        : tab === 'live' ? 'Torneios ao vivo'
                        : isCategoryTab
                          ? `Torneios ${CATEGORY_META[tab].label}`
                          : 'Torneios'}
                  </h2>
                </div>
                <span id="tournament-current-counter">
                  {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
                </span>
              </div>

              <div className="tc-tournament-list" id="tournament-list">
                {listQuery.isPending ? (
                  <p className="tc-empty-rail">Carregando torneios…</p>
                ) : filtered.length === 0 ? (
                  <div className="tc-empty">
                    <span className="ta-empty-emblem" aria-hidden="true">
                      <Trophy size={28} />
                    </span>
                    <strong>
                      {tab === 'registered'
                        ? 'Você ainda não tem torneios inscritos.'
                        : tab === 'history'
                          ? 'Nenhum torneio encerrado cadastrado.'
                          : tab === 'live' ? 'Nenhum torneio ao vivo no momento.'
                          : 'Nenhum evento disponível nesta categoria.'}
                    </strong>
                    <p>Volte mais tarde para novas competições e inscrições.</p>
                  </div>
                ) : (
                  filtered.slice(pageOffset,pageOffset+pageSize).map((t) => {
                    const isReg = Boolean(t.isRegistered ?? t.registered);
                    const full = t.participants >= t.maxPlayers;
                    const statusClass =
                      t.status === 'live'
                        ? 'tc-live'
                        : t.status === 'scheduled' && !full
                          ? 'tc-open'
                          : 'tc-closed';
                    const action =
                      t.status === 'live'
                        ? 'Acompanhar chave'
                        : t.status === 'completed'
                          ? 'Ver resultados'
                          : isReg
                            ? 'Ver inscrição'
                            : t.status === 'scheduled' && !full && (!t.requiredPatent || t.patentEligible === true)
                              ? 'Ver / inscrever-se'
                              : 'Ver detalhes';
                    const catKey = (t.category || 'weekly') as TournamentCategory;
                    const glyph = CATEGORY_META[catKey]?.glyph || '🏆';

                    return (
                      <article
                        key={t.id}
                        className={`tc-event tc-category-${t.category || 'weekly'}${t.status === 'live' ? ' tc-is-live' : ''}`}
                      >
                        <div className="tc-event-art">
                          {(t.bannerUrl || resolveCategoryBanner(bannersQuery.data?.banners, catKey) || CATEGORY_META[catKey]?.fallbackBanner) ? (
                            <img src={t.bannerUrl || resolveCategoryBanner(bannersQuery.data?.banners, catKey) || CATEGORY_META[catKey]?.fallbackBanner} loading="lazy" alt="" />
                          ) : (
                            <span className="tc-event-glyph">{glyph}</span>
                          )}
                        </div>
                        <div className="tc-event-body">
                          <div className="tc-event-heading">
                            <span className="tc-event-category">
                              {CATEGORY_META[catKey]?.label || 'Torneio'}{t.requiredAttribute ? ` · ${attributeLabel(t.requiredAttribute)}` : ''}
                            </span>
                            <span className={`tc-event-status ${statusClass}`}>
                              {statusLabelPt(t.status, full)}
                            </span>
                          </div>
                          <h3>{t.title}</h3>
                          <p>{t.description || 'Competição oficial MetaDuel TCG Online.'}</p>
                          <div className="tc-event-stats">
                            <span>▦ {formatDatePt(t.startsAt)}</span>
                            <span>
                              ♙ {t.participants}/{t.maxPlayers} vagas
                            </span>
                            <span>⚔ {t.format || 'MD1'}</span>
                            <span>🎟 {entryFeeLabel(t.entryFee)}</span>
                            {t.requiredPatent && <span>♛ Somente {RANK_TIERS.find(tier => tier.color === t.requiredPatent)?.name || t.requiredPatent}{!isReg && t.patentEligible === false && t.status === 'scheduled' ? ' · Patente incompatível' : ''}</span>}
                            {isReg ? <span className="tc-registered-tag">✓ Inscrito</span> : null}
                          </div>
                          <div className="tc-event-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-small"
                              onClick={() => openTournament(t.id, true)}
                            >
                              Banlist
                            </button>
                            <button
                              type="button"
                              className="tc-gold-button"
                              onClick={() => openTournament(t.id, false)}
                            >
                              {action}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          )}
          {selectedId === null && totalPages > 1 && <div className="tca-pagination" aria-label="Paginação de torneios e campeões">
            <button className="tca-metal" type="button" disabled={currentPage===1} onClick={()=>paginate(currentPage-1)}>‹ Anterior</button>
            <span>Página {currentPage} de {totalPages}</span>
            <button className="tca-metal" type="button" disabled={currentPage===totalPages} onClick={()=>paginate(currentPage+1)}>Próxima ›</button>
          </div>}
        </main>

        <TournamentRightRail
          hub={hub}
          fallbackCalendar={listQuery.data ? fallbackCalendar : (hub?.calendar ?? fallbackCalendar)}
          myMatches={myMatches}
          onOpenTournament={(id) => openTournament(id)}
          onSelectTab={selectTab}
        />
      </div>
    </section>
  );
}
