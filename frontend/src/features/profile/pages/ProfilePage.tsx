import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { usePlayerAppearance } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { ApiError, apiClient } from '@/lib/api';
import { tierForRating, progressPctClass } from '@/lib/rankTiers';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import { useSectionHero } from '@/lib/useSectionHero';
import { useSession } from '@/features/auth/hooks/useSession';
import { fetchMyCollection } from '@/features/collection/services/collection.service';
import { fetchCosmeticsState, renameNickname } from '@/features/shop/services/shop.service';
import {
  fetchMyCompetitiveMatches,
  fetchMyShowcase,
  fetchPlayerCompetitiveStats,
  fetchPlayerSeasonAwards,
  fetchPublicProfile,
  saveMyShowcase,
  updateMyAvatar,
  updateMyEmail,
  type CompetitiveMatchItem,
  type CompetitiveStatsResponse,
  type SeasonAwardItem,
} from '@/features/profile/services/profile.service';
import { CalendarDays, ChartNoAxesCombined, Crown, History, LayoutGrid, Medal, Pencil, Shield, Swords, Trophy } from 'lucide-react';
import { fetchDuelHistory } from '@/features/duel/services/duel.service';
import { fetchCompetitiveSeasons } from '@/features/ranking/services/ranking.service';
import { fetchProfileSeasonStanding } from '@/features/profile/services/profile.service';
import { fetchMyClan } from '@/features/clans/services/clans.service';
import './profile-aaa.css';
import './profile2.css';
import { HonorArt, ProfileIdentity } from '@/features/profile/components/ProfileIdentity';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const PROFILE_TABS = [
  { id: 'overview', label: 'Visão geral', Icon: LayoutGrid },
  { id: 'history', label: 'Histórico', Icon: History },
  { id: 'season', label: 'Temporada', Icon: ChartNoAxesCombined },
  { id: 'achievements', label: 'Conquistas', Icon: Trophy },
] as const;
type ProfileTab = (typeof PROFILE_TABS)[number]['id'];

const num = (value: unknown) => Number(value ?? 0).toLocaleString('pt-BR');

function CompetitiveSummary({
  data,
  isPending,
  isError,
  detailed,
}: {
  data?: CompetitiveStatsResponse;
  isPending: boolean;
  isError: boolean;
  detailed: boolean;
}) {
  const summaryId = detailed ? 'competitive-profile-summary' : 'competitive-public-summary';
  if (isPending) {
    return (
      <div id={summaryId} className="competitive-summary" aria-live="polite">
        {detailed ? 'Calculando desempenho...' : 'Calculando resultados...'}
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div id={summaryId} className="competitive-summary" aria-live="polite">
        {detailed
          ? 'Não foi possível consultar as estatísticas agora.'
          : 'Estatísticas indisponíveis.'}
      </div>
    );
  }
  const { ranked, casual, streak } = data.stats;
  const modes = [
    ['Ranqueadas', ranked],
    ['Casuais', casual],
  ] as const;
  return (
    <div id={summaryId} className="competitive-summary" aria-live="polite">
      {modes.map(([title, stats]) => (
        <article key={title}>
          <small>{title}</small>
          <strong>{num(stats?.games)} partidas</strong>
          <span>
            {num(stats?.wins)} V · {num(stats?.losses)} D · {num(stats?.draws)} E ·{' '}
            {num(stats?.winRate)}%
          </span>
          {detailed ? (
            <small>
              Duração média: {stats?.avgMinutes == null ? '—' : `${num(stats.avgMinutes)} min`}
            </small>
          ) : null}
        </article>
      ))}
      {detailed ? (
        <article>
          <small>Sequência ranqueada</small>
          <strong>{num(streak?.current)} vitórias</strong>
          <span>
            Melhor nos últimos {num(streak?.sampleLimit)} resultados: {num(streak?.bestRecent)}
          </span>
        </article>
      ) : (
        <article>
          <small>Vitórias seguidas</small>
          <strong>{num(streak?.current)}</strong>
          <span>Últimos {num(streak?.sampleLimit)} resultados ranqueados</span>
        </article>
      )}
    </div>
  );
}

function formatDatePt(raw?: string | null): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTimePt(raw?: string | null): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function trophyImagePath(kind?: string): string {
  if (kind === 'silver') return '/assets/trophies/trophy-silver.png';
  if (kind === 'bronze') return '/assets/trophies/trophy-bronze.png';
  return '/assets/trophies/trophy-gold.png';
}

// Reutiliza as mesmas linhas e estilos dos pódios de torneios.
export function SeasonTrophyList({ awards }: { awards: SeasonAwardItem[] }) {
  return (
    <div className="profile-history-list">
      {awards.map((aw) => (
        <div key={`${aw.seasonId}-${aw.placement}`} className="profile-history-row">
          <HonorArt item={{ id: `${aw.seasonId}-${aw.placement}`, title: aw.trophyTitle || aw.seasonTitle, detail: `${aw.seasonTitle} · ${aw.placement}º lugar · ${formatDatePt(aw.awardedAt)}`, imageUrl: aw.trophyImageUrl || '/assets/trophies/season-royal.svg', source: 'season' }} />
          <span>
            <strong>{aw.seasonTitle}</strong>
            <small>{formatDatePt(aw.awardedAt)}</small>
          </span>
          <b>{num(aw.placement)}º lugar</b>
        </div>
      ))}
    </div>
  );
}

function Showcase({ title, empty, pending, count, children }: { title: string; empty: string; pending?: boolean; count?: number; children: React.ReactNode[] | React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const items = Array.isArray(children) ? children : [children];
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * Math.max(240, (ref.current?.clientWidth ?? 600) * 0.8), behavior: 'smooth' });
  return (
    <section className="md-p2-showcase" aria-label={title}>
      <h3><span>{title}{count != null ? ` (${count})` : ''}</span></h3>
      <div className="md-p2-showcase-body">
        <button type="button" className="md-p2-arrow" aria-label="Anterior" onClick={() => scroll(-1)}>‹</button>
        <div className="md-p2-track" ref={ref}>
          {items.length ? items : <p className="md-p2-muted">{pending ? 'Consultando conquistas…' : empty}</p>}
        </div>
        <button type="button" className="md-p2-arrow" aria-label="Próximo" onClick={() => scroll(1)}>›</button>
      </div>
    </section>
  );
}

export default function ProfilePage({ variant }: { variant?: 'v2' } = {}) {
  const searchCardNames = useCardNames();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { id } = useParams();
  const { data: sessionUser } = useSession();

  const targetId = id ? Number(id) : sessionUser?.id ?? 0;
  const appearance = usePlayerAppearance(targetId);
  const isOwnProfile = Boolean(sessionUser && targetId === sessionUser.id);
  const hero = useSectionHero('perfil');

  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [selectedSeasonId, setSelectedSeasonId] = useState<number | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  useEffect(() => {
    setActiveTab('overview');
    setSelectedSeasonId(null);
    setHistorySearch('');
  }, [targetId]);
  const [photoName, setPhotoName] = useState('Nenhuma nova foto selecionada');
  const editDialogRef = useRef<HTMLDialogElement | null>(null);
  const showcaseDialogRef = useRef<HTMLDialogElement | null>(null);

  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [showcaseSearch, setShowcaseSearch] = useState('');
  const [showcaseDraft, setShowcaseDraft] = useState<number[]>([]);
  const [showcaseMessage, setShowcaseMessage] = useState('');

  const [compMode, setCompMode] = useState<'all' | 'ranked' | 'casual' | 'bot'>('all');
  const [compResult, setCompResult] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const [compMatches, setCompMatches] = useState<CompetitiveMatchItem[]>([]);
  const [compNextCursor, setCompNextCursor] = useState<number | null>(null);
  const [compLoadingMore, setCompLoadingMore] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['profile', targetId],
    queryFn: () => fetchPublicProfile(targetId),
    enabled: targetId > 0,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const passAwardsQuery = useQuery({
    queryKey: ['profile', 'battle-pass-awards', targetId],
    queryFn: () => apiClient.get<{ awards: import('@/features/battle-pass/model').ClaimedPassAward[] }>(`/api/battle-pass/trophies/${targetId}`, { cache: 'no-store' }),
    enabled: targetId > 0 && (activeTab === 'achievements' || variant === 'v2'),
  });
  const seasonAwardsQuery = useQuery({
    queryKey: ['profile', 'season-awards', targetId],
    queryFn: () => fetchPlayerSeasonAwards(targetId),
    enabled: targetId > 0,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const competitiveStatsQuery = useQuery({
    queryKey: ['profile', 'competitive-stats', targetId],
    queryFn: () => fetchPlayerCompetitiveStats(targetId),
    enabled: targetId > 0,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const myClanQuery = useQuery({
    queryKey: ['profile', 'my-clan'],
    queryFn: fetchMyClan,
    enabled: isOwnProfile && variant === 'v2',
    staleTime: CACHE_TIMES.USER.staleTime,
    retry: false,
  });

  const seasonsQuery = useQuery({
    queryKey: ['profile', 'seasons'],
    queryFn: fetchCompetitiveSeasons,
    enabled: targetId > 0,
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const seasons = seasonsQuery.data?.seasons ?? [];
  const selectedSeason = seasons.find((season) => season.id === selectedSeasonId)
    ?? seasonsQuery.data?.current ?? seasons[0];
  const seasonStandingQuery = useQuery({
    queryKey: ['profile', 'season-standing', targetId, selectedSeason?.id],
    queryFn: () => fetchProfileSeasonStanding(targetId, selectedSeason!.id),
    enabled: targetId > 0 && !!selectedSeason && (activeTab === 'season' || variant === 'v2'),
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const standing = seasonStandingQuery.data?.standing;

  const ownHistoryQuery = useQuery({
    queryKey: ['profile', 'own-history', targetId],
    queryFn: fetchDuelHistory,
    enabled: isOwnProfile,
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const compMatchesQuery = useQuery({
    queryKey: ['profile', 'comp-matches', targetId, compMode, compResult],
    queryFn: () => fetchMyCompetitiveMatches({ mode: compMode, result: compResult }),
    enabled: isOwnProfile && (activeTab === 'history' || variant === 'v2'),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  useEffect(() => {
    setCompMatches(compMatchesQuery.data?.matches ?? []);
    setCompNextCursor(compMatchesQuery.data?.nextCursor ?? null);
  }, [compMatchesQuery.data, targetId, compMode, compResult]);

  const showcaseQuery = useQuery({
    queryKey: ['profile', 'showcase'],
    queryFn: fetchMyShowcase,
    enabled: isOwnProfile && showcaseOpen,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const collectionQuery = useQuery({
    queryKey: queryKeys.collection.mine,
    queryFn: fetchMyCollection,
    enabled: isOwnProfile && showcaseOpen,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const cosmeticsQuery = useQuery({
    queryKey: queryKeys.shop.cosmetics,
    queryFn: fetchCosmeticsState,
    enabled: isOwnProfile,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  useEffect(() => {
    if (showcaseOpen && showcaseQuery.data?.cardIds) {
      setShowcaseDraft(showcaseQuery.data.cardIds.map(Number));
    }
  }, [showcaseOpen, showcaseQuery.data?.cardIds]);

  // Só cartas que o jogador possui podem entrar na vitrine (mesma regra do servidor).
  const ownedShowcaseCards = useMemo(
    () =>
      Array.from(
        new Map(
          (collectionQuery.data?.cards ?? [])
            .filter((c) => Number(c.quantity ?? 0) > 0)
            .map((c) => [Number(c.id), c]),
        ).values(),
      ),
    [collectionQuery.data?.cards],
  );
  const ownedShowcaseLookup = useMemo(
    () => new Map(ownedShowcaseCards.map((c) => [Number(c.id), c])),
    [ownedShowcaseCards],
  );
  const validShowcaseDraft = showcaseDraft.filter((cardId) => ownedShowcaseLookup.has(cardId));
  const showcaseTerm = showcaseSearch.trim().toLocaleLowerCase('pt-BR');
  const visibleShowcaseCards = ownedShowcaseCards
    .filter((c) => !showcaseTerm || searchCardNames.matches(c, showcaseTerm) || String(c.id).includes(showcaseTerm))
    .slice(0, 120);

  const saveShowcaseMutation = useMutation({
    mutationFn: (cardIds: number[]) => saveMyShowcase(cardIds),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['profile', targetId] }),
        qc.invalidateQueries({ queryKey: ['profile', 'showcase'] }),
      ]);
      setShowcaseOpen(false);
      setShowcaseMessage('');
      showcaseDialogRef.current?.close();
      toast({ title: 'Vitrine pública atualizada.', variant: 'success' });
    },
    onError: (err) => {
      setShowcaseMessage(err instanceof ApiError ? err.message : 'Não foi possível salvar a vitrine.');
      toast({
        title: 'Erro ao salvar vitrine',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const renameMutation = useMutation({
    mutationFn: (username: string) => renameNickname(username),
    onSuccess: async (res) => {
      setNewUsername('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: ['profile', targetId] }),
        qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics }),
      ]);
      toast({ title: 'Nome atualizado!', description: `Novo nome: ${res.username}`, variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao alterar nome',
        description: err instanceof ApiError ? err.message : 'Verifique seu saldo de Diamantes.',
        variant: 'destructive',
      });
    },
  });

  const emailMutation = useMutation({
    mutationFn: () => updateMyEmail(newEmail.trim(), currentPassword),
    onSuccess: async (res) => {
      setNewEmail('');
      setCurrentPassword('');
      await qc.invalidateQueries({ queryKey: queryKeys.auth.session });
      toast({ title: 'E-mail atualizado', description: res.message, variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao alterar e-mail',
        description: err instanceof ApiError ? err.message : 'Verifique sua senha atual.',
        variant: 'destructive',
      });
    },
  });

  async function handleAvatarChange(file: File | undefined) {
    if (!file || !sessionUser) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      toast({ title: 'Formato inválido', description: 'Use PNG, JPG, WEBP ou GIF.', variant: 'warning' });
      return;
    }
    if (file.size > 512 * 1024) {
      toast({
        title: 'Imagem muito grande',
        description: 'A foto de perfil deve ter no máximo 512 KB.',
        variant: 'warning',
      });
      return;
    }
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await updateMyAvatar(sessionUser.username, String(reader.result));
        await Promise.all([
          qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
          qc.invalidateQueries({ queryKey: ['profile', targetId] }),
        ]);
        toast({ title: 'Avatar atualizado', variant: 'success' });
      } catch (err) {
        toast({
          title: 'Falha ao enviar avatar',
          description: err instanceof ApiError ? err.message : 'Use PNG, JPG, WEBP ou GIF.',
          variant: 'destructive',
        });
      }
    };
    reader.readAsDataURL(file);
  }

  const data = profileQuery.data;
  const player = data?.profile ?? data?.player ?? data?.user ?? (isOwnProfile ? sessionUser : null);
  const rating = Number(player?.rating ?? 0);
  const tier = tierForRating(rating);
  const stats = data?.profile?.rankedStats ?? data?.stats ?? { games: 0, wins: 0, losses: 0 };
  const games = Number(stats?.games ?? 0);
  const wins = Number(stats?.wins ?? 0);
  const losses = Number(stats?.losses ?? 0);
  const winRate = games > 0 ? (wins / games) * 100 : 0;

  const trophies = Array.isArray(data?.profile?.trophies)
    ? data.profile.trophies
    : Array.isArray(data?.trophies)
      ? data.trophies
      : [];
  const trophyCounts = data?.profile?.trophyCounts ?? {
    gold: trophies.filter((t) => t.trophy === 'gold' || t.placementLabel?.includes('1')).length,
    silver: trophies.filter((t) => t.trophy === 'silver' || t.placementLabel?.includes('2')).length,
    bronze: trophies.filter((t) => t.trophy === 'bronze' || t.placementLabel?.includes('3')).length,
  };

  const collection = data?.profile?.collection ?? data?.collection ?? null;
  const publicHistory = Array.isArray(data?.profile?.duelHistory)
    ? data.profile.duelHistory
    : Array.isArray(data?.duelHistory)
      ? data.duelHistory
      : [];
  // A rota privada da Arena também contém os bots ranqueados. Nunca usar seus dados em perfil alheio.
  const duelHistory = useMemo(() => isOwnProfile && ownHistoryQuery.data
    ? ownHistoryQuery.data.history.map((item) => ({ ...item, finishedAt: item.finishedAt ?? undefined, ratingChange: item.pointsChange }))
    : publicHistory, [isOwnProfile, ownHistoryQuery.data, publicHistory]);
  const filteredHistory = duelHistory.filter((item) => !historySearch.trim() || `${item.opponentName}${(item.isBot ?? item.id >= 1000000000000) ? ' Bot' : ''}`.toLocaleLowerCase('pt-BR').includes(historySearch.trim().toLocaleLowerCase('pt-BR')));

  const groupedOpponents = useMemo(() => {
    const map = new Map<
      string,
      {
        id: number | null;
        name: string;
        isBot: boolean;
        games: number;
        wins: number;
        losses: number;
        draws: number;
        ranked: number;
        lastFinishedAt?: string;
      }
    >();
    for (const item of duelHistory) {
      const name = `${item.opponentName || 'Duelista'}${(item.isBot ?? item.id >= 1000000000000) ? ' (Bot)' : ''}`;
      const key = item.opponentId ? `id:${item.opponentId}` : `${(item.isBot ?? item.id >= 1000000000000) ? 'bot' : 'name'}:${name.toLowerCase()}`;
      const existing = map.get(key) ?? {
        id: item.opponentId ?? null,
        name,
        isBot: item.isBot ?? item.id >= 1000000000000,
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        ranked: 0,
        lastFinishedAt: item.finishedAt,
      };
      existing.games += 1;
      if (item.result === 'win') existing.wins += 1;
      else if (item.result === 'loss') existing.losses += 1;
      else existing.draws += 1;
      if (item.ranked) existing.ranked += 1;
      map.set(key, existing);
    }
    const term = historySearch.trim().toLowerCase();
    return Array.from(map.values()).filter((g) => !term || g.name.toLowerCase().includes(term));
  }, [duelHistory, historySearch]);

  const collectionPct =
    collection && collection.catalogTotal > 0
      ? Math.min(100, Math.round((collection.uniqueCards / collection.catalogTotal) * 100))
      : 0;

  const dialogs = (
    <>
      {isOwnProfile ? (
        <dialog
          ref={showcaseDialogRef}
          id="profile-showcase-dialog"
          className="md-profile-dialog md-profile-showcase-dialog"
          aria-labelledby="profile-showcase-title"
          onClose={() => setShowcaseOpen(false)}
        >
          <div className="md-profile-dialog-heading">
            <div>
              <div className="eyebrow">VITRINE PÚBLICA</div>
              <h2 id="profile-showcase-title">Escolha suas 8 cartas</h2>
              <p>
                Selecione até oito cartas que você possui. Outros jogadores verão sua seleção
                ao visitar seu perfil.
              </p>
            </div>
            <button
              type="button"
              className="md-profile-dialog-close"
              id="profile-showcase-close"
              aria-label="Fechar escolha de cartas"
              onClick={() => showcaseDialogRef.current?.close()}
            >
              ✕
            </button>
          </div>
          <div className="md-profile-showcase-body">
            <div className="md-profile-selected" id="profile-showcase-selected" aria-live="polite">
              {Array.from({ length: 8 }, (_, index) => {
                const card = ownedShowcaseLookup.get(validShowcaseDraft[index]);
                return card ? (
                  <button
                    key={`slot-${index}`}
                    type="button"
                    title={`Remover ${card.name}`}
                    onClick={() => {
                      setShowcaseMessage('');
                      setShowcaseDraft(validShowcaseDraft.filter((_, i) => i !== index));
                    }}
                  >
                    {card.imageUrl ? (
                      <img
                        src={card.imageUrl}
                        alt={card.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      card.name
                    )}
                    <span>×</span>
                  </button>
                ) : (
                  <button key={`slot-${index}`} type="button" disabled title="Espaço livre">
                    <span className="md-profile-showcase-empty">＋</span>
                  </button>
                );
              })}
            </div>
            <input
              id="profile-showcase-search"
              className="form-control"
              type="search"
              placeholder="Pesquisar na minha coleção…"
              aria-label="Buscar cartas da coleção"
              maxLength={100}
              value={showcaseSearch}
              onChange={(e) => setShowcaseSearch(e.target.value)}
            />
            <div
              id="profile-showcase-library"
              className="md-profile-library"
              aria-label="Cartas disponíveis para a vitrine"
            >
              {collectionQuery.isPending ? (
                <p>Carregando sua coleção…</p>
              ) : visibleShowcaseCards.length === 0 ? (
                <p>Nenhuma carta encontrada na sua coleção.</p>
              ) : (
                visibleShowcaseCards.map((card) => {
                  const picked = validShowcaseDraft.includes(card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      aria-pressed={picked}
                      title={`${picked ? 'Remover' : 'Selecionar'} ${card.name}`}
                      onClick={() => {
                        if (picked) {
                          setShowcaseMessage('');
                          setShowcaseDraft(validShowcaseDraft.filter((x) => x !== card.id));
                        } else if (validShowcaseDraft.length >= 8) {
                          setShowcaseMessage(
                            'A vitrine permite no máximo 8 cartas. Remova uma antes de escolher outra.',
                          );
                        } else {
                          setShowcaseMessage('');
                          setShowcaseDraft([...validShowcaseDraft, card.id]);
                        }
                      }}
                    >
                      {card.imageUrl ? (
                        <img src={card.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
                      ) : null}
                      <small>
                        {card.name} {picked ? '✓' : ''}
                      </small>
                    </button>
                  );
                })
              )}
            </div>
            <p id="profile-showcase-message" className="form-message" role="status">
              {showcaseMessage}
            </p>
          </div>
          <div className="md-profile-dialog-actions">
            <button
              type="button"
              className="btn btn-outline btn-small"
              id="profile-showcase-reset"
              disabled={saveShowcaseMutation.isPending}
              onClick={() => saveShowcaseMutation.mutate([])}
            >
              Voltar à seleção automática
            </button>
            <button
              type="button"
              className="btn btn-primary"
              id="profile-showcase-save"
              disabled={saveShowcaseMutation.isPending || collectionQuery.isPending}
              onClick={() => saveShowcaseMutation.mutate(validShowcaseDraft)}
            >
              {saveShowcaseMutation.isPending
                ? 'Salvando…'
                : `Salvar vitrine (${validShowcaseDraft.length}/8)`}
            </button>
          </div>
        </dialog>
      ) : null}

      {isOwnProfile ? (
        <dialog
          ref={editDialogRef}
          id="profile-edit-dialog"
          className="md-profile-dialog"
          aria-labelledby="profile-edit-title"
        >
          <section className="panel profile-edit-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">ACCOUNT SETTINGS</div>
                <h2 id="profile-edit-title">Editar perfil</h2>
                <p className="muted">Altere sua foto ou e-mail da conta.</p>
              </div>
              <button
                type="button"
                className="md-profile-dialog-close"
                id="profile-edit-close"
                aria-label="Fechar edição de perfil"
                onClick={() => editDialogRef.current?.close()}
              >
                ✕
              </button>
            </div>

            <div className="profile-form">
              <div className="profile-photo-field">
                <div className="profile-photo-help">
                  <div className="eyebrow">FOTO DO JOGADOR</div>
                  <p>PNG, JPG, WEBP ou GIF animado · até 512 KB. GIF até 1024 × 1024.</p>
                </div>
                <label className="btn btn-outline profile-upload-button" htmlFor="profile-avatar-input">
                  ＋ Alterar foto
                  <input
                    id="profile-avatar-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={(e) => void handleAvatarChange(e.target.files?.[0])}
                  />
                </label>
                <span id="profile-photo-name" className="profile-photo-name">
                  {photoName}
                </span>
              </div>
              <div className="profile-form-fields">
                <label htmlFor="profile-username">
                  <span>NOME ATUAL</span>
                  <input
                    className="form-control"
                    id="profile-username"
                    value={sessionUser?.username ?? ''}
                    readOnly
                  />
                </label>
                <label htmlFor="profile-email">
                  <span>E-MAIL ATUAL</span>
                  <input
                    className="form-control"
                    id="profile-email"
                    type="email"
                    value={sessionUser?.email ?? ''}
                    readOnly
                  />
                </label>
              </div>
            </div>

            <div className="md-profile-setting-divider" />

            <form
              id="profile-email-form"
              className="md-profile-settings-form"
              onSubmit={(e) => {
                e.preventDefault();
                emailMutation.mutate();
              }}
            >
              <h3>Alterar e-mail</h3>
              <p>
                Confirme com a senha da sua conta. O novo e-mail será usado no próximo acesso e
                na recuperação de senha.
              </p>
              <label htmlFor="profile-new-email">
                Novo e-mail
                <input
                  className="form-control"
                  id="profile-new-email"
                  type="email"
                  autoComplete="email"
                  maxLength={190}
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              </label>
              <label htmlFor="profile-email-password">
                Senha atual
                <input
                  className="form-control"
                  id="profile-email-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </label>
              <button
                type="submit"
                className="btn btn-outline"
                disabled={emailMutation.isPending}
              >
                {emailMutation.isPending ? 'Salvando…' : 'Salvar novo e-mail'}
              </button>
            </form>

            <div className="md-profile-setting-divider" />

            <form
              id="profile-rename-form"
              className="md-profile-settings-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = newUsername.trim();
                const price = Number(cosmeticsQuery.data?.renamePrice ?? 0);
                if (!clean) return;
                if (
                  !await confirmDialog(
                    `Alterar nome para "${clean}" por ${price.toLocaleString('pt-BR')} Diamantes?`,
                  )
                ) {
                  return;
                }
                renameMutation.mutate(clean);
              }}
            >
              <h3>Alterar nome de duelista</h3>
              <p>
                Custo:{' '}
                <strong id="profile-rename-price">
                  {cosmeticsQuery.data?.renamePrice != null
                    ? `${Number(cosmeticsQuery.data.renamePrice).toLocaleString('pt-BR')} Diamantes`
                    : cosmeticsQuery.isError
                      ? 'Indisponível'
                      : 'Consultando…'}
                </strong>
              </p>
              <label htmlFor="profile-new-username">
                Novo nickname
                <input
                  className="form-control"
                  id="profile-new-username"
                  minLength={2}
                  maxLength={32}
                  pattern="(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)"
                  title="Use duas letras ou 3 a 32 caracteres (letras, números e espaços simples entre palavras). Sem símbolos."
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
              </label>
              <button
                type="submit"
                id="profile-rename-save"
                className="btn btn-primary"
                disabled={renameMutation.isPending}
              >
                {renameMutation.isPending ? 'Alterando…' : 'Alterar nickname'}
              </button>
            </form>
          </section>
        </dialog>
      ) : null}
    </>
  );

  if (variant === 'v2') {
    const medals = (passAwardsQuery.data?.awards ?? []).filter((a) => a.kind === 'medal');
    const passTrophies = (passAwardsQuery.data?.awards ?? []).filter((a) => a.kind !== 'medal');
    const trophyItems = [
      ...trophies.map((t) => {
        const kind = t.trophy && ['gold', 'silver', 'bronze'].includes(t.trophy) ? t.trophy : 'gold';
        return { id: `t-${t.id}`, title: t.tournamentTitle || 'Torneio MetaDuel', detail: `${t.placementLabel || 'Pódio'} · ${formatDatePt(t.finishedAt)} · ${num(t.coins)} Ouro · ${num(t.chips)} chips${t.prizeCardName ? ' · Carta: ' + t.prizeCardName : ''}`, imageUrl: t.trophyImage || trophyImagePath(kind), source: 'tournament', label: t.placementLabel || 'Pódio' };
      }),
      ...(seasonAwardsQuery.data?.awards ?? []).map((aw) => ({ id: `s-${aw.seasonId}-${aw.placement}`, title: aw.trophyTitle || aw.seasonTitle, detail: `${aw.seasonTitle} · ${aw.placement}º lugar · ${formatDatePt(aw.awardedAt)}`, imageUrl: aw.trophyImageUrl || '/assets/trophies/season-royal.svg', source: 'season', label: `${aw.placement}º lugar` })),
      ...passTrophies.map((a) => ({ id: `p-${a.id}`, title: a.title, detail: `${a.passTitle} · Nível ${a.level} · ${a.track === 'free' ? 'Gratuita' : 'Premium'}`, imageUrl: a.imageUrl, source: 'pass', label: `Nível ${a.level}` })),
    ];
    const clan = myClanQuery.data?.clan ?? null;
    const recent = duelHistory.slice(0, 6);
    return (
      <section className="view active md-p2" id="view-perfil2" aria-label="Perfil do duelista">
        <header className="md-p2-banner">
          <span className="md-p2-tail left" aria-hidden="true" />
          <span className="md-p2-tail right" aria-hidden="true" />
          <div className="md-p2-plate">
            <h1>Perfil do Duelista</h1>
          </div>
          <span className="md-p2-flare" aria-hidden="true" />
        </header>
        {!isOwnProfile ? <button type="button" className="md-p2-back" onClick={() => navigate(-1)}>← Voltar</button> : null}
        {profileQuery.isPending ? <p className="md-p2-notice" role="status">Consultando perfil do duelista…</p> : profileQuery.isError ? <p className="md-p2-notice" role="alert">Não foi possível consultar o perfil. <button type="button" onClick={() => void profileQuery.refetch()}>Tentar novamente</button></p> : null}

        <div className="md-p2-top">
          <div className="md-p2-avatar" data-md-frame={appearance?.frame_key || undefined}>
            {player?.avatarUrl ? <img src={player.avatarUrl} alt={player.username} /> : <span>{(player?.username || 'D').slice(0, 1).toUpperCase()}</span>}
          </div>

          <div className="md-p2-identity">
            <div className="md-p2-name">
              <h2><PlayerName name={player?.username || 'Carregando…'} userId={player?.id} /></h2>
              {isOwnProfile ? <button type="button" className="md-p2-icon" aria-label="Editar perfil" onClick={() => editDialogRef.current?.showModal()}><Pencil size={16} /></button> : null}
            </div>
            <div className="md-p2-clan">
              <Shield size={18} />
              <span>{clan ? <><b>[{clan.tag}]</b> {clan.name}</> : isOwnProfile ? 'Sem clã' : `ID ${targetId || '—'}`}</span>
            </div>
            <ProfileIdentity userId={targetId} isOwnProfile={isOwnProfile} key={targetId} />
            <div className="md-p2-rank-line">
              <img src={tier.image} alt="" />
              <div className="md-p2-rank-copy">
                <div className="md-p2-rank-head"><strong>{tier.name}</strong><span>{num(rating)} PTS</span></div>
                <div className="md-p2-bar" role="progressbar" aria-label="Progresso de patente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tier.progress)}><span className={`w-${Math.max(0, Math.min(100, Math.round(tier.progress)))}`} /></div>
                <small>{tier.nextName ? `Faltam ${num(tier.remaining)} pontos para ${tier.nextName}` : 'Patente máxima alcançada'}</small>
              </div>
            </div>
            <small className="md-p2-since"><CalendarDays size={14} /> Membro desde {formatDatePt(player?.createdAt)}</small>
          </div>

          <div className="md-p2-stats">
            <div><Swords size={34} /><span>Vitórias<strong className="is-win">{num(wins)}</strong></span></div>
            <div><Swords size={34} className="is-loss" /><span>Derrotas<strong className="is-loss">{num(losses)}</strong></span></div>
            <div className="md-p2-winrate"><span>Taxa de Vitória<strong>{winRate.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%</strong></span><small>{num(games)} partidas ranqueadas</small></div>
          </div>

          <div className="md-p2-rankcard">
            <img src={tier.image} alt="" />
            <small>Ranking</small>
            <strong>{tier.name}</strong>
          </div>
        </div>

        {isOwnProfile ? (
          <div className="md-p2-wallet">
            <div><strong>{num(sessionUser?.coins)}</strong><span>Ouro</span></div>
            <div><strong>{num(sessionUser?.diamonds)}</strong><span>Gemas</span></div>
            <div><strong>{num(collection?.totalCopies)}</strong><span>Cartas</span></div>
            <button type="button" onClick={() => editDialogRef.current?.showModal()}><Pencil size={16} /> Editar perfil</button>
          </div>
        ) : null}

        <Showcase title="Vitrine de Troféus" empty="Nenhum troféu conquistado ainda." pending={passAwardsQuery.isPending || seasonAwardsQuery.isPending} count={trophyItems.length}>
          {trophyItems.map((t) => <div key={t.id} className="md-p2-trophy"><HonorArt className="md-p2-trophy-art" item={t} /><strong>{t.title}</strong><small>{t.label}</small></div>)}
        </Showcase>

        <Showcase title="Vitrine de Medalhas" empty="Nenhuma medalha conquistada ainda." pending={passAwardsQuery.isPending}>
          {medals.map((a) => <HonorArt key={a.id} className="md-p2-medal" item={{ id: a.id, title: a.title, detail: `${a.passTitle} · Nível ${a.level} · ${a.track === 'free' ? 'Gratuita' : 'Premium'}`, imageUrl: a.imageUrl, source: 'pass' }} showName />)}
        </Showcase>

        <div className="md-p2-summary">
          {([['gold', 'Ouro · 1º'], ['silver', 'Prata · 2º'], ['bronze', 'Bronze · 3º']] as const).map(([kind, label]) => (
            <div key={kind}><img src={trophyImagePath(kind)} alt="" /><strong>{num(trophyCounts[kind])}</strong><small>{label}</small></div>
          ))}
          <div><Trophy size={30} /><strong>{num(data?.profile?.totalTrophies ?? trophies.length)}</strong><small>Pódios totais</small></div>
        </div>

        <div className="md-p2-grid">
          <section className="md-p2-panel">
            <h3><LayoutGrid size={18} /> Coleção de cartas</h3>
            <div className="md-p2-progress-head"><span>Cartas coletadas</span><strong>{num(collection?.uniqueCards)} / {num(collection?.catalogTotal)} ({collectionPct}%)</strong></div>
            <div className="md-p2-bar"><span className={`w-${collectionPct}`} /></div>
            <div className="md-p2-minis" style={{ marginTop: 14 }}><div><strong>{num(collection?.totalCopies)}</strong><span>Total de cartas</span></div><div><strong>{num(collection?.uniqueCards)}</strong><span>Únicas</span></div><div><strong>{num(collection?.decksCount)}</strong><span>Decks</span></div></div>
          </section>

          <section className="md-p2-panel">
            <h3><History size={18} /> Atividade recente</h3>
            {recent.length ? recent.map((item) => {
              const key = item.result === 'win' ? 'win' : item.result === 'loss' ? 'loss' : 'draw';
              const pts = item.pointsChange ?? item.ratingChange;
              const bot = item.isBot ?? item.id >= 1000000000000;
              return (
                <div key={item.id} className={`md-p2-match ${key}`}>
                  <b>{key === 'win' ? 'V' : key === 'loss' ? 'D' : 'E'}</b>
                  <span><strong>VS {bot ? `${item.opponentName} · Bot` : <PlayerName name={item.opponentName || 'Duelista'} userId={item.opponentId} />}</strong><small>{item.ranked ? 'Ranqueado' : 'Casual'} · {formatDatePt(item.finishedAt)}</small></span>
                  <em className={pts != null ? (pts > 0 ? 'positive' : pts < 0 ? 'negative' : '') : ''}>{item.ranked && pts != null ? `${pts > 0 ? '+' : ''}${pts} PTS` : item.ranked ? 'RANQ.' : 'CASUAL'}</em>
                </div>
              );
            }) : <p className="md-p2-muted">Nenhum duelo finalizado ainda. Sua trajetória começa na Arena.</p>}
          </section>

          <section className="md-p2-panel">
            <h3><ChartNoAxesCombined size={18} /> Temporada</h3>
            {seasons.length > 0 ? <select className="md-p2-select" value={selectedSeason?.id ?? ''} onChange={(e) => setSelectedSeasonId(Number(e.target.value))}>{seasons.map((s) => <option key={s.id} value={s.id}>{s.title}{s.status === 'active' ? ' · Atual' : ''}</option>)}</select> : null}
            {seasonsQuery.isPending ? <p className="md-p2-muted">Consultando temporadas…</p> : !selectedSeason ? <p className="md-p2-muted">Nenhuma temporada cadastrada.</p> : <>
              <p className="md-p2-muted">{selectedSeason.title} · {formatDatePt(selectedSeason.startAt)} – {formatDatePt(selectedSeason.endAt)} · {selectedSeason.status === 'active' ? 'Em andamento' : 'Encerrada'}</p>
              {seasonStandingQuery.isPending ? <p className="md-p2-muted">Consultando classificação…</p> : standing ? <div className="md-p2-minis wrap">
                <div><strong>#{num(standing.rank)}</strong><span>Posição</span></div><div><strong>{num(standing.seasonPoints)}</strong><span>Pontos</span></div><div><strong>{num(standing.games)}</strong><span>Partidas</span></div><div><strong className="is-win">{num(standing.wins)}</strong><span>Vitórias</span></div><div><strong className="is-loss">{num(standing.losses)}</strong><span>Derrotas</span></div><div><strong>{num(standing.winRate)}%</strong><span>Taxa</span></div>
              </div> : <p className="md-p2-muted">Nenhum resultado classificado nesta temporada.</p>}
            </>}
          </section>

          <section className="md-p2-panel">
            <h3><Medal size={18} /> Estatísticas históricas</h3>
            <CompetitiveSummary data={competitiveStatsQuery.data} isPending={competitiveStatsQuery.isPending} isError={competitiveStatsQuery.isError} detailed={isOwnProfile} />
          </section>
        </div>

        <section className="md-p2-panel md-p2-wide">
          <div className="md-p2-head"><h3><Swords size={18} /> Adversários</h3>
            <label className="md-p2-search"><span className="sr-only">Pesquisar adversário</span><input type="search" placeholder="Pesquisar adversário" value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} /></label>
          </div>
          <div className="md-p2-table-wrap"><table className="md-p2-table">
            <thead><tr><th>Adversário</th><th>V / D / E</th><th>Ranqueadas</th><th>Último duelo</th><th /></tr></thead>
            <tbody>
              {groupedOpponents.length === 0 ? <tr><td colSpan={5} className="md-p2-muted">Nenhum duelo finalizado para mostrar.</td></tr> : groupedOpponents.map((g) => (
                <tr key={`${g.id ?? 'name'}-${g.name}`}>
                  <td><strong>{g.name}</strong></td>
                  <td><b className="is-win">{g.wins} V</b> / <b className="is-loss">{g.losses} D</b> / <b className="is-draw">{g.draws} E</b></td>
                  <td>{num(g.ranked)} / {num(g.games)}</td>
                  <td>{formatDatePt(g.lastFinishedAt)}</td>
                  <td>{g.id ? <button type="button" onClick={() => navigate(`/perfil/${g.id}`)}>Ver perfil ↗</button> : <span className="md-p2-muted">{g.isBot ? 'Adversário IA' : 'Indisponível'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>

        {isOwnProfile ? (
          <section className="md-p2-panel md-p2-wide">
            <div className="md-p2-head"><h3><History size={18} /> Histórico detalhado de partidas</h3>
              <div className="md-p2-filters">
                <select className="md-p2-select" disabled={compLoadingMore} value={compMode} onChange={(e) => setCompMode(e.target.value as 'all' | 'ranked' | 'casual' | 'bot')}><option value="all">Todos os modos</option><option value="ranked">Ranqueada</option><option value="casual">Casual</option><option value="bot">Contra bots</option></select>
                <select className="md-p2-select" disabled={compLoadingMore} value={compResult} onChange={(e) => setCompResult(e.target.value as 'all' | 'win' | 'loss' | 'draw')}><option value="all">Todos os resultados</option><option value="win">Vitórias</option><option value="loss">Derrotas</option><option value="draw">Empates</option></select>
              </div>
            </div>
            {compMatchesQuery.isError ? <p className="md-p2-muted">Não foi possível consultar as partidas.</p> : compMatchesQuery.isPending ? <p className="md-p2-muted">Carregando partidas…</p> : compMatches.length === 0 ? <p className="md-p2-muted">Nenhuma partida encontrada para este filtro.</p> : compMatches.map((m) => (
              <div key={m.id} className="md-p2-row">
                <span><strong>vs {m.isBot ? `${m.opponentName} · Bot` : <PlayerName name={m.opponentName} userId={m.opponentId} />}</strong><small>{m.ranked ? 'Ranqueado' : 'Casual'} · {formatDateTimePt(m.finishedAt)} · duração {m.durationMinutes == null ? '—' : `${num(m.durationMinutes)} min`}</small></span>
                <span><b className={m.result === 'win' ? 'is-win' : m.result === 'loss' ? 'is-loss' : 'is-draw'}>{m.result === 'win' ? 'Vitória' : m.result === 'loss' ? 'Derrota' : 'Empate'}</b><small>{m.pointsChange == null ? '—' : `${m.pointsChange >= 0 ? '+' : ''}${num(m.pointsChange)} PTS`}</small></span>
              </div>
            ))}
            {compNextCursor ? (
              <button type="button" className="md-p2-more" disabled={compLoadingMore} onClick={async () => {
                setCompLoadingMore(true);
                try {
                  const res = await fetchMyCompetitiveMatches({ mode: compMode, result: compResult, before: compNextCursor });
                  setCompMatches((prev) => [...prev, ...(res.matches ?? [])]);
                  setCompNextCursor(res.nextCursor ?? null);
                } catch {
                  toast({ title: 'Não foi possível carregar mais partidas.', variant: 'destructive' });
                } finally {
                  setCompLoadingMore(false);
                }
              }}>{compLoadingMore ? 'Carregando…' : 'Ver mais partidas'}</button>
            ) : null}
          </section>
        ) : null}

        <section className="md-p2-panel md-p2-wide">
          <h3><Crown size={18} /> Últimos pódios</h3>
          {trophies.length ? trophies.slice(0, 8).map((t) => (
            <div key={t.id} className="md-p2-row"><span><strong>{t.tournamentTitle || 'Torneio MetaDuel'}</strong><small>{formatDatePt(t.finishedAt)}</small></span><b>{t.placementLabel || 'Pódio'}</b></div>
          )) : <p className="md-p2-muted">Ainda não há pódios concluídos para mostrar.</p>}
        </section>

        {dialogs}
      </section>
    );
  }

  return (
    <section className="view active profile-view md-profile-aaa" id="view-perfil" aria-label="Perfil do jogador">
      <div className={`section-title-row md-section-hero${hero.imageUrl ? ' has-cover' : ''}`}>
        {hero.imageUrl ? (
          <img
            className="md-section-cover-media"
            src={hero.imageUrl}
            data-focus={hero.imageFocus}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
        ) : null}
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" /> {hero.eyebrow || 'IDENTIDADE DO DUELISTA'}
          </div>
          <h1 id="profile-page-title">
            {hero.titlePrefix != null && isOwnProfile ? (
              <>
                {hero.titlePrefix} <span>{hero.titleAccent}</span>
              </>
            ) : isOwnProfile ? (
              <>
                Meu <span>perfil</span>
              </>
            ) : (
              <>
                Perfil de <span>{<PlayerName name={player?.username || 'duelista'} userId={player?.id} />}</span>
              </>
            )}
          </h1>
          <p id="profile-page-subtitle" className="hero-subtitle">
            {hero.description ||
              'Personalize sua identidade na arena e acompanhe sua jornada competitiva.'}
          </p>
        </div>
        <div className="title-glyph" aria-hidden="true"><Shield /></div>
      </div>

      <div id="profile-authenticated" className="profile-dashboard">

        {!isOwnProfile ? (
          <div className="profile-public-topline">
            <button
              className="btn btn-outline profile-back-button"
              type="button"
              onClick={() => navigate(-1)}
            >
              ← Voltar
            </button>
            <span className="profile-public-tag">
              PERFIL DE DUELISTA
            </span>
          </div>
        ) : null}

        <div className="profile-arena-shell" data-profile-ready={profileQuery.isSuccess}>
          <section className="profile-overview-banner panel">
            <div className="profile-overview-identity">
              <div className="md-aaa-avatar-frame"><div className="profile-avatar-large md-avatar-portrait" data-md-frame={appearance?.frame_key || undefined} id="profile-avatar-preview">
                {player?.avatarUrl ? (
                  <img className="avatar-image" src={player.avatarUrl} alt={player.username} />
                ) : (
                  <span>{(player?.username || 'D').slice(0, 1).toUpperCase()}</span>
                )}
              </div></div>
              <div className="profile-overview-copy">
                <span className="profile-member-tag">
                  DUELISTA DA ARENA
                </span>
                <h2 id="profile-display-name">{<PlayerName name={player?.username || 'Carregando…'} userId={player?.id} />}</h2>
                <div className="md-aaa-identity-meta">
                  <span><Shield size={15} /> ID: {targetId || '—'}</span>
                  <span id="profile-member-since"><CalendarDays size={15} /> Membro desde {formatDatePt(player?.createdAt)}</span>
                </div>
                <ProfileIdentity userId={targetId} isOwnProfile={isOwnProfile} key={targetId} />
              </div>
            </div>

            <div className="profile-overview-actions">
              <div className="md-aaa-rank">
                <img id="profile-header-rank-emblem" src={tier.image} alt="" />
                <div className="md-aaa-rank-copy">
                  <small>Patente atual</small>
                  <strong id="profile-header-rank">{tier.name}</strong>
                  <b id="profile-rating">{num(rating)} <small>PTS</small></b>
                  <div className="profile-collection-progress-track md-aaa-rank-track" role="progressbar" aria-label="Progresso de patente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tier.progress)}>
                    <span className={progressPctClass(tier.progress)} />
                  </div>
                  <span>{tier.nextName ? `Faltam ${num(tier.remaining)} pontos para ${tier.nextName}` : 'Patente máxima alcançada'}</span>
                </div>
              </div>
              {isOwnProfile ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn btn-outline profile-open-editor"
                    id="profile-open-showcase"
                    type="button"
                    onClick={() => {
                      setShowcaseOpen(true);
                      showcaseDialogRef.current?.showModal();
                    }}
                  >
                    <Crown size={16} /> Vitrine (8 cartas)
                  </button>
                  <button
                    className="btn btn-outline profile-open-editor"
                    id="profile-open-editor"
                    type="button"
                    onClick={() => editDialogRef.current?.showModal()}
                  >
                    <Pencil size={16} /> Editar perfil
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          <div className="md-aaa-tabs" role="tablist" aria-label="Seções do perfil" onKeyDown={(e) => {
            const i = PROFILE_TABS.findIndex((tab) => tab.id === activeTab);
            const next = e.key === 'ArrowRight' ? (i + 1) % PROFILE_TABS.length : e.key === 'ArrowLeft' ? (i + PROFILE_TABS.length - 1) % PROFILE_TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? PROFILE_TABS.length - 1 : -1;
            if (next < 0) return;
            e.preventDefault();
            setActiveTab(PROFILE_TABS[next].id);
            document.getElementById(`profile-tab-${PROFILE_TABS[next].id}`)?.focus();
          }}>
            {PROFILE_TABS.map(({ id: tab, label, Icon }) => (
              <button key={tab} type="button" role="tab" id={`profile-tab-${tab}`} aria-controls={`profile-panel-${tab}`} aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)}>
                <Icon size={19} aria-hidden="true" /> <span>{label}</span>
              </button>
            ))}
          </div>
          {profileQuery.isPending ? <p className="md-aaa-notice" role="status">Consultando perfil do duelista…</p> : profileQuery.isError ? <p className="md-aaa-notice" role="alert">Não foi possível consultar o perfil. <button type="button" className="btn btn-outline" onClick={() => void profileQuery.refetch()}>Tentar novamente</button></p> : null}
          <div role="tabpanel" id="profile-panel-overview" aria-labelledby="profile-tab-overview" tabIndex={0} hidden={activeTab !== 'overview'} className="md-aaa-tab-panel">
            <div className="md-aaa-section-title"><Swords size={20} /><h2>Trajetória ranqueada</h2><span>Histórico acumulado de PvP</span></div>
            <section
              className="profile-summary-strip panel"
              aria-label="Resumo histórico de partidas ranqueadas"
            >
              <div className="profile-summary-stat">
                <span>PARTIDAS RANQUEADAS</span>
                <strong id="profile-header-games">{games.toLocaleString('pt-BR')}</strong>
              </div>
              <div className="profile-summary-stat">
                <span>VITÓRIAS</span>
                <strong id="profile-header-wins">{wins.toLocaleString('pt-BR')}</strong>
              </div>
              <div className="profile-summary-stat loss">
                <span>DERROTAS</span>
                <strong id="profile-header-losses">{losses.toLocaleString('pt-BR')}</strong>
              </div>
              <div className="profile-summary-stat highlight">
                <span>TAXA DE VITÓRIA</span>
                <strong id="profile-header-winrate">
                  {winRate.toLocaleString('pt-BR', {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}
                  %
                </strong>
              </div>
            </section>

            <section className="profile-overview-grid">
              <article className="panel profile-overview-panel profile-collection-panel">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">COLEÇÃO / PROGRESSÃO</div>
                    <h2>Vitrine de cartas</h2>
                  </div>
                  <span className="panel-ornament">✦</span>
                </div>
                <div className="profile-collection-progress-head">
                  <span>Cartas coletadas</span>
                  <strong id="profile-collection-progress-label">
                    {(collection?.uniqueCards ?? 0).toLocaleString('pt-BR')} /{' '}
                    {(collection?.catalogTotal ?? 0).toLocaleString('pt-BR')} cartas
                  </strong>
                </div>
                <div className="profile-collection-progress-track">
                  <span
                    id="profile-collection-progress-fill"
                    className={`pct-${Math.round(collectionPct / 5) * 5}`}
                  />
                </div>
                <div className="profile-collection-showcase" id="profile-collection-showcase">
                  {collection?.featuredCards?.length ? (
                    collection.featuredCards.slice(0, 8).map((c) => (
                      <figure key={c.id} className="profile-showcase-card">
                        <img
                          src={c.imageUrl || '/assets/metaduel-emblem.svg'}
                          alt={c.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      </figure>
                    ))
                  ) : (
                    <div className="profile-collection-empty">Sem cartas em destaque ainda.</div>
                  )}
                </div>
                <div className="profile-collection-mini-stats">
                  <div>
                    <strong id="profile-stat-cards">
                      {(collection?.totalCopies ?? 0).toLocaleString('pt-BR')}
                    </strong>
                    <span>Cópias</span>
                  </div>
                  <div>
                    <strong id="profile-collection-unique">
                      {(collection?.uniqueCards ?? 0).toLocaleString('pt-BR')}
                    </strong>
                    <span>Únicas</span>
                  </div>
                  <div>
                    <strong id="profile-stat-decks">
                      {(collection?.decksCount ?? 0).toLocaleString('pt-BR')}
                    </strong>
                    <span>Decks</span>
                  </div>
                </div>
                {!isOwnProfile ? (
                  <p className="profile-public-disclosure">
                    Vitrine pública: até oito cartas da coleção. Conteúdo dos decks e dados da conta
                    não são exibidos.
                  </p>
                ) : null}
              </article>

              <article className="panel profile-overview-panel profile-recent-panel">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">ÚLTIMAS PARTIDAS</div>
                    <h2>Atividade recente</h2>
                    <button className="md-aaa-link" type="button" onClick={() => setActiveTab('history')}>Ver histórico →</button>
                  </div>
                  <span className="panel-ornament">✧</span>
                </div>
                <div className="profile-recent-list" id="profile-recent-duels">
                  {duelHistory.length ? (
                    duelHistory.slice(0, 4).map((item) => {
                      const key =
                        item.result === 'win' ? 'win' : item.result === 'loss' ? 'loss' : 'draw';
                      const badge = key === 'win' ? 'V' : key === 'loss' ? 'D' : 'E';
                      const label =
                        key === 'win' ? 'Vitória' : key === 'loss' ? 'Derrota' : 'Empate';
                      const pts = item.pointsChange ?? item.ratingChange;
                      return (
                        <article key={item.id} className={`profile-recent-item ${key}`}>
                          <span className="profile-recent-mark">{badge}</span>
                          <div className="profile-recent-copy">
                            <strong>VS {(item.isBot ?? item.id >= 1000000000000) ? `${item.opponentName} · Bot` : <PlayerName name={item.opponentName || 'Duelista'} userId={item.opponentId} />}</strong>
                            <small>
                              {label} · {item.ranked ? 'Duelo ranqueado' : 'Duelo casual'} ·{' '}
                              {formatDatePt(item.finishedAt)}
                            </small>
                          </div>
                          <div className="profile-recent-meta">
                            <strong
                              className={
                                pts != null ? (pts > 0 ? 'positive' : pts < 0 ? 'negative' : '') : ''
                              }
                            >
                              {item.ranked && pts != null
                                ? `${pts > 0 ? '+' : ''}${pts} PTS`
                                : item.ranked
                                  ? 'RANQUEADO'
                                  : 'CASUAL'}
                            </strong>
                            <span>{item.ranked ? 'Partida valendo pontos' : 'Partida amistosa'}</span>
                          </div>
                        </article>
                      );
                    })
                  ) : (
                    <div className="profile-recent-empty">
                      Nenhum duelo finalizado ainda. Sua trajetória começa na Arena.
                    </div>
                  )}
                </div>

                {isOwnProfile && sessionUser ? (
                  <div className="profile-recent-wallets">
                    <div>
                      <strong id="profile-stat-rating">{rating.toLocaleString('pt-BR')}</strong>
                      <span>Pontos</span>
                    </div>
                    <div>
                      <strong id="profile-stat-coins">
                        {Number(sessionUser.coins ?? 0).toLocaleString('pt-BR')}
                      </strong>
                      <span>Ouro</span>
                    </div>
                    <div>
                      <strong id="profile-stat-diamonds">
                        {Number(sessionUser.diamonds ?? 0).toLocaleString('pt-BR')}
                      </strong>
                      <span>Gemas</span>
                    </div>
                  </div>
                ) : (
                  <p className="profile-public-disclosure">
                    Resultados finais e variações de pontos em partidas ranqueadas, quando
                    confirmados.
                  </p>
                )}
              </article>
              <article className="panel profile-overview-panel md-aaa-highlight-card">
                <div className="panel-heading"><div><div className="eyebrow">HONRARIAS</div><h2>Conquistas em destaque</h2></div><Medal aria-hidden="true" /></div>
                <div className="md-aaa-medals">{(['gold', 'silver', 'bronze'] as const).map((kind) => <div key={kind}><img src={trophyImagePath(kind)} alt="" loading="lazy" /><strong>{num(trophyCounts[kind])}</strong><small>{kind === 'gold' ? 'Ouro' : kind === 'silver' ? 'Prata' : 'Bronze'}</small></div>)}</div>
                <button type="button" className="md-aaa-link" onClick={() => setActiveTab('achievements')}>Ver todas as conquistas →</button>
              </article>
              <article className="panel profile-overview-panel md-aaa-season-preview">
                <div className="panel-heading"><div><div className="eyebrow">CIRCUITO COMPETITIVO</div><h2>Temporada atual</h2></div><Crown aria-hidden="true" /></div>
                <strong>{seasonsQuery.isPending ? 'Consultando…' : seasonsQuery.isError ? 'Indisponível' : seasonsQuery.data?.current?.title || 'Nenhuma temporada ativa'}</strong>
                {seasonsQuery.data?.current ? <p>{formatDatePt(seasonsQuery.data.current.startAt)} – {formatDatePt(seasonsQuery.data.current.endAt)}</p> : null}
                <button type="button" className="md-aaa-link" onClick={() => setActiveTab('season')}>Consultar temporada →</button>
              </article>
            </section>
          </div>
          <div role="tabpanel" id="profile-panel-history" aria-labelledby="profile-tab-history" tabIndex={0} hidden={activeTab !== 'history'} className="md-aaa-tab-panel">
            <section className="panel profile-history-panel">
              <div className="panel-heading profile-history-heading">
                <div>
                  <div className="eyebrow">HISTÓRICO / ADVERSÁRIOS</div>
                  <h2>Histórico de duelos detalhado</h2>
                  <p className="profile-history-subtitle">
                    Até 100 duelos recentes, agrupados por adversário. Não há replays disponíveis.
                  </p>
                </div>
                <label className="profile-history-search">
                  <span className="sr-only">Pesquisar adversário</span>
                  <input
                    id="profile-history-search"
                    type="search"
                    placeholder="Pesquisar adversário"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                  />
                  <span aria-hidden="true">⌕</span>
                </label>
              </div>
              <div className="profile-history-table-wrap">
                <table className="profile-history-table">
                  <thead>
                    <tr>
                      <th>Adversário</th>
                      <th>Partidas (V/D/E)</th>
                      <th>Ranqueadas</th>
                      <th>Último duelo</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody id="profile-history-rows">
                    {groupedOpponents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="profile-history-empty-row">
                          Nenhum duelo finalizado para mostrar.
                        </td>
                      </tr>
                    ) : (
                      groupedOpponents.map((group) => (
                        <tr key={`${group.id ?? "name"}-${group.name}`}>
                          <td>
                            <span className="profile-opponent-identity">
                              <span className="profile-opponent-avatar">
                                {group.name.slice(0, 1).toUpperCase()}
                              </span>
                              <strong>{group.name}</strong>
                            </span>
                          </td>
                          <td>
                            <span className="profile-history-record">
                              <b className="is-win">{group.wins} V</b> /{' '}
                              <b className="is-loss">{group.losses} D</b> /{' '}
                              <b className="is-draw">{group.draws} E</b>
                            </span>
                          </td>
                          <td>
                            {group.ranked.toLocaleString('pt-BR')} /{' '}
                            {group.games.toLocaleString('pt-BR')}
                          </td>
                          <td>{formatDatePt(group.lastFinishedAt)}</td>
                          <td>
                            {group.id ? (
                              <button
                                type="button"
                                className="btn btn-outline btn-small"
                                onClick={() => navigate(`/perfil/${group.id}`)}
                              >
                                Ver perfil ↗
                              </button>
                            ) : (
                              <span className="profile-history-unavailable">{group.isBot ? 'Adversário IA' : 'Perfil indisponível'}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel md-aaa-history-detail" aria-label="Resultados recentes">
              <div className="panel-heading"><div><div className="eyebrow">RESULTADOS CONFIRMADOS</div><h2>Partidas recentes</h2><p className="muted">PvP e partidas ranqueadas contra bots.</p></div><History aria-hidden="true" /></div>
              {isOwnProfile && ownHistoryQuery.isPending ? <p className="muted">Consultando histórico completo…</p> : isOwnProfile && ownHistoryQuery.isError ? <p className="muted">Histórico privado indisponível. Mostrando partidas públicas.</p> : null}
              <div className="profile-recent-list">
                {filteredHistory.length ? filteredHistory.map((item) => {
                  const bot = (item.isBot ?? item.id >= 1000000000000);
                  const points = item.pointsChange ?? item.ratingChange;
                  const result = item.result === 'win' ? 'win' : item.result === 'loss' ? 'loss' : 'draw';
                  return <article key={item.id} className={`profile-recent-item ${result}`}>
                    <span className="profile-recent-mark">{result === 'win' ? 'V' : result === 'loss' ? 'D' : 'E'}</span>
                    <div className="profile-recent-copy"><strong>{bot ? `${item.opponentName} · Bot` : <PlayerName name={item.opponentName} userId={item.opponentId} />}</strong><small>{result === 'win' ? 'Vitória' : result === 'loss' ? 'Derrota' : 'Empate'} · {item.ranked ? 'Ranqueado' : 'Casual'} · {formatDateTimePt(item.finishedAt)}</small></div>
                    <div className="profile-recent-meta"><strong className={points == null ? '' : points > 0 ? 'positive' : points < 0 ? 'negative' : ''}>{item.ranked && points != null ? `${points > 0 ? '+' : ''}${num(points)} PTS` : '—'}</strong>{item.opponentId ? <button type="button" className="md-aaa-link" onClick={() => navigate(`/perfil/${item.opponentId}`)}>Ver perfil</button> : null}</div>
                  </article>;
                }) : <p className="muted">Nenhuma partida encontrada.</p>}
              </div>
            </section>

            {isOwnProfile ? (
              <section
                className="competitive-profile panel"
                aria-labelledby="competitive-profile-heading"
              >
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">DESEMPENHO COMPETITIVO</div>
                    <h3 id="competitive-profile-heading">Registro de partidas PvP e Bots</h3>
                    <p className="muted text-sm">
                      Resultados confirmados pelo servidor, sem informações privadas das cartas.
                    </p>
                  </div>
                </div>
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">REGISTRO DE PARTIDAS</div>
                    <h3>Histórico detalhado de partidas</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      id="competitive-match-mode"
                      disabled={compLoadingMore}
                      className="form-control"
                      style={{ width: 'auto' }}
                      value={compMode}
                      onChange={(e) => setCompMode(e.target.value as 'all' | 'ranked' | 'casual' | 'bot')}
                    >
                      <option value="all">Todos os modos</option>
                      <option value="ranked">Ranqueada</option>
                      <option value="casual">Casual</option>
                      <option value="bot">Contra bots</option>
                    </select>
                    <select
                      id="competitive-match-result"
                      disabled={compLoadingMore}
                      className="form-control"
                      style={{ width: 'auto' }}
                      value={compResult}
                      onChange={(e) =>
                        setCompResult(e.target.value as 'all' | 'win' | 'loss' | 'draw')
                      }
                    >
                      <option value="all">Todos os resultados</option>
                      <option value="win">Vitórias</option>
                      <option value="loss">Derrotas</option>
                      <option value="draw">Empates</option>
                    </select>
                  </div>
                </div>
                <div id="competitive-match-list" className="flex flex-col gap-2">
                  {compMatchesQuery.isError ? (
                    <p className="muted text-sm">Não foi possível consultar as partidas.</p>
                  ) : compMatchesQuery.isPending ? (
                    <p className="muted text-sm">Carregando partidas…</p>
                  ) : compMatches.length === 0 ? (
                    <p className="muted text-sm">Nenhuma partida encontrada para este filtro.</p>
                  ) : (
                    compMatches.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-black/25 text-sm"
                      >
                        <span>
                          <strong>vs {m.isBot ? `${m.opponentName} · Bot` : <PlayerName name={m.opponentName} userId={m.opponentId} />}</strong>{' '}
                          <small className="opacity-70">
                            {m.ranked ? 'Ranqueado' : 'Casual'} · {formatDateTimePt(m.finishedAt)} ·
                            duração{' '}
                            {m.durationMinutes == null ? '—' : `${num(m.durationMinutes)} min`}
                          </small>
                        </span>
                        <span className="flex items-center gap-2">
                          <b
                            className={
                              m.result === 'win'
                                ? 'is-win'
                                : m.result === 'loss'
                                  ? 'is-loss'
                                  : 'is-draw'
                            }
                          >
                            {m.result === 'win'
                              ? 'Vitória'
                              : m.result === 'loss'
                                ? 'Derrota'
                                : 'Empate'}
                          </b>
                          <small>
                            {m.pointsChange == null
                              ? '—'
                              : `${m.pointsChange >= 0 ? '+' : ''}${num(m.pointsChange)} PTS`}
                          </small>
                        </span>
                      </div>
                    ))
                  )}
                </div>
                {compNextCursor ? (
                  <button
                    type="button"
                    id="competitive-match-more"
                    className="btn btn-outline btn-small mt-3"
                    disabled={compLoadingMore}
                    onClick={async () => {
                      setCompLoadingMore(true);
                      try {
                        const res = await fetchMyCompetitiveMatches({
                          mode: compMode,
                          result: compResult,
                          before: compNextCursor,
                        });
                        setCompMatches((prev) => [...prev, ...(res.matches ?? [])]);
                        setCompNextCursor(res.nextCursor ?? null);
                      } catch {
                        toast({ title: 'Não foi possível carregar mais partidas.', variant: 'destructive' });
                      } finally {
                        setCompLoadingMore(false);
                      }
                    }}
                  >
                    {compLoadingMore ? 'Carregando…' : 'Ver mais partidas'}
                  </button>
                ) : null}
              </section>
            ) : null}

          </div>
          <div role="tabpanel" id="profile-panel-season" aria-labelledby="profile-tab-season" tabIndex={0} hidden={activeTab !== 'season'} className="md-aaa-tab-panel">
            <section className="panel md-aaa-season-detail">
              <div className="panel-heading"><div><div className="eyebrow">CIRCUITO COMPETITIVO</div><h2>Desempenho da temporada</h2></div>
                {seasons.length > 0 ? <label className="md-aaa-season-selector"><span>Temporada</span><select className="form-control" value={selectedSeason?.id ?? ''} onChange={(e) => setSelectedSeasonId(Number(e.target.value))}>{seasons.map((season) => <option key={season.id} value={season.id}>{season.title}{season.status === 'active' ? ' · Atual' : ''}</option>)}</select></label> : null}
              </div>
              {seasonsQuery.isPending ? <p>Consultando temporadas…</p> : seasonsQuery.isError ? <p>Temporadas indisponíveis.</p> : !selectedSeason ? <p>Nenhuma temporada cadastrada.</p> : <>
                <div className="md-aaa-season-heading"><h3>{selectedSeason.title}</h3><span>{formatDatePt(selectedSeason.startAt)} – {formatDatePt(selectedSeason.endAt)} · {selectedSeason.status === 'active' ? 'Em andamento' : 'Encerrada'}</span></div>
                {seasonStandingQuery.isPending ? <p>Consultando classificação…</p> : seasonStandingQuery.isError ? <p>Classificação indisponível.</p> : standing ? <div className="md-aaa-season-stats">
                  <div><small>Posição</small><strong>#{num(standing.rank)}</strong></div><div><small>Pontos</small><strong>{num(standing.seasonPoints)}</strong></div><div><small>Partidas</small><strong>{num(standing.games)}</strong></div><div><small>Vitórias</small><strong className="is-win">{num(standing.wins)}</strong></div><div><small>Derrotas</small><strong className="is-loss">{num(standing.losses)}</strong></div><div><small>Taxa de vitória</small><strong>{num(standing.winRate)}%</strong></div>
                </div> : <p>Nenhum resultado classificado nesta temporada.</p>}
                <p className="muted text-sm">Classificação oficial da temporada, incluindo resultados ranqueados contra bots quando contabilizados pelo servidor.</p>
              </>}
            </section>
            <section className="panel competitive-profile" aria-label="Estatísticas históricas PvP"><div className="panel-heading"><div><div className="eyebrow">TODAS AS TEMPORADAS / PVP</div><h3>Estatísticas históricas</h3></div></div><CompetitiveSummary data={competitiveStatsQuery.data} isPending={competitiveStatsQuery.isPending} isError={competitiveStatsQuery.isError} detailed={isOwnProfile} /></section>
          </div>
          <div role="tabpanel" id="profile-panel-achievements" aria-labelledby="profile-tab-achievements" tabIndex={0} hidden={activeTab !== 'achievements'} className="md-aaa-tab-panel">

            <section
              id="self-profile-trophy-showcase"
              className="panel profile-overview-panel profile-public-trophy-section"
              aria-label="Vitrine de troféus"
            >
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">HONRARIAS / PALMARÈS</div>
                  <h2>
                    Vitrine de troféus{' '}
                    <span className="profile-self-trophy-total" id="self-profile-trophy-total">
                      {num(data?.profile?.totalTrophies ?? trophies.length)}
                    </span>
                  </h2>
                  <p className="muted">
                    {isOwnProfile
                      ? 'Suas conquistas entre os três primeiros colocados dos torneios do MetaDuel.'
                      : 'Pódios conquistados em torneios do MetaDuel.'}
                  </p>
                </div>
                <span className="profile-trophy-heading-icon">♛</span>
              </div>

              <div className="profile-trophy-summary" id="self-profile-trophy-summary">
                {(
                  [
                    ['gold', 'Ouro · 1º lugar', trophyCounts.gold],
                    ['silver', 'Prata · 2º lugar', trophyCounts.silver],
                    ['bronze', 'Bronze · 3º lugar', trophyCounts.bronze],
                  ] as const
                ).map(([kind, label, count]) => (
                  <div key={kind} className={`profile-trophy-count profile-trophy-count--${kind}`}>
                    <img src={trophyImagePath(kind)} alt="" aria-hidden="true" />
                    <span>
                      <strong>{Number(count || 0).toLocaleString('pt-BR')}</strong>
                      <small>{label}</small>
                    </span>
                  </div>
                ))}
              </div>

              <div className="profile-trophy-grid" id="self-profile-trophies">
                {trophies.length ? (
                  trophies.map((trophy) => {
                    const kind =
                      trophy.trophy && ['gold', 'silver', 'bronze'].includes(trophy.trophy)
                        ? trophy.trophy
                        : 'gold';
                    return (
                      <article
                        key={trophy.id}
                        className={`profile-trophy-card profile-trophy-card--${kind}`}
                      >
                        <div className="profile-trophy-art">
                          <HonorArt item={{ id: trophy.id, title: trophy.tournamentTitle || 'Torneio MetaDuel', detail: `${trophy.placementLabel || 'Pódio'} · ${formatDatePt(trophy.finishedAt)} · ${num(trophy.coins)} Ouro · ${num(trophy.chips)} chips${trophy.prizeCardName ? ' · Carta: ' + trophy.prizeCardName : ''}`, imageUrl: trophy.trophyImage || trophyImagePath(kind), source: 'tournament' }} />
                        </div>
                        <span className="profile-trophy-placement">
                          {trophy.placementLabel || 'Pódio'}
                        </span>
                        <strong className="profile-trophy-tournament">
                          {trophy.tournamentTitle || 'Torneio MetaDuel'}
                        </strong>
                        <small className="profile-trophy-date">
                          {formatDatePt(trophy.finishedAt)}
                        </small>
                        <div className="profile-trophy-reward">
                          {num(trophy.coins)} Ouro <span>·</span> {num(trophy.chips)} chips
                        </div>
                        {trophy.prizeCardName ? (
                          <small className="profile-trophy-card-prize">
                            Carta exclusiva: {trophy.prizeCardName}
                          </small>
                        ) : null}
                      </article>
                    );
                  })
                ) : (
                  <div className="profile-trophy-empty">
                    <img src="/assets/trophies/trophy-gold.png" alt="" aria-hidden="true" />
                    <strong>Nenhum troféu conquistado ainda</strong>
                    <p>Os pódios dos torneios MD1 aparecerão aqui quando forem concluídos.</p>
                  </div>
                )}
              </div>

              <section className="profile-public-history panel profile-trophy-history-card">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">HISTÓRICO COMPETITIVO</div>
                    <h2>{isOwnProfile ? 'Meus últimos pódios' : 'Últimos pódios'}</h2>
                  </div>
                </div>
                <div
                  id={isOwnProfile ? 'self-profile-history' : 'public-profile-history'}
                  className="profile-tournament-history"
                >
                  {trophies.length ? (
                    <div className="profile-history-list">
                      {trophies.slice(0, 8).map((trophy) => (
                        <div key={trophy.id} className="profile-history-row">
                          <img
                            src={trophy.trophyImage || trophyImagePath(trophy.trophy)}
                            alt=""
                            aria-hidden="true"
                          />
                          <span>
                            <strong>{trophy.tournamentTitle || 'Torneio MetaDuel'}</strong>
                            <small>{formatDatePt(trophy.finishedAt)}</small>
                          </span>
                          <b>{trophy.placementLabel || 'Pódio'}</b>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="profile-history-empty">
                      Ainda não há pódios concluídos para mostrar.
                    </p>
                  )}
                </div>
              </section>
            </section>

            <section className="panel" aria-label="Conquistas do Passe de Batalha">
              <div className="panel-heading"><div><div className="eyebrow">DUEL PASS</div><h3>Troféus e medalhas do passe</h3></div><span>{passAwardsQuery.data?.awards.length ?? '—'}{passAwardsQuery.data?.awards.length === 200 ? ' recentes' : ''}</span></div>
              {passAwardsQuery.isPending ? <p className="muted text-sm">Consultando conquistas…</p> : passAwardsQuery.isError ? <p className="muted text-sm">Conquistas indisponíveis.</p> : !passAwardsQuery.data?.awards.length ? <p className="muted text-sm">Nenhuma conquista do passe ainda.</p> : <div className="profile-history-list">{passAwardsQuery.data.awards.map(a => <div className="profile-history-row" key={a.id}><HonorArt item={{ id: a.id, title: a.title, detail: `${a.passTitle} · Nível ${a.level} · ${a.track === 'free' ? 'Gratuita' : 'Premium'}`, imageUrl: a.imageUrl, source: 'pass' }} /><span><strong>{a.title}</strong><small>{a.passTitle} · {a.track === 'free' ? 'Gratuita' : 'Premium'}</small></span><b>{a.kind === 'medal' ? 'Medalha' : 'Troféu'} · Nível {a.level}</b></div>)}</div>}
            </section>
            <section
              className="panel"
              id={isOwnProfile ? 'md-season-trophies-private' : 'md-season-trophies-public'}
              aria-label="Troféus de temporada"
            >
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">PREMIAÇÕES DE TEMPORADA</div>
                  <h3>Troféus de Temporada</h3>
                </div>
                <span>{seasonAwardsQuery.isSuccess ? `${seasonAwardsQuery.data.awards.length} conquista(s)` : '—'}</span>
              </div>
              {seasonAwardsQuery.isPending ? (
                <p className="muted text-sm">Consultando premiações…</p>
              ) : seasonAwardsQuery.isError ? (
                <p className="muted text-sm">Conquistas indisponíveis.</p>
              ) : (seasonAwardsQuery.data?.awards ?? []).length === 0 ? (
                <p className="muted text-sm">Nenhuma conquista de temporada ainda.</p>
              ) : (
                <SeasonTrophyList awards={seasonAwardsQuery.data?.awards ?? []} />
              )}
            </section>

          </div>

          {dialogs}
        </div>
      </div>
    </section>
  );
}
