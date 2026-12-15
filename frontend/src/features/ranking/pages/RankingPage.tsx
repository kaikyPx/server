import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import {
  Award,
  CalendarDays,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Crown,
  Gift,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { tierForRating } from '@/lib/rankTiers';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { useSectionHero } from '@/lib/useSectionHero';
import { useSession } from '@/features/auth/hooks/useSession';
import { usePlayerAppearances } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { fetchProfileSeasonStanding } from '@/features/profile/services/profile.service';
import { fetchClansRanking, type ClanSummaryItem } from '@/features/clans/services/clans.service';
import {
  fetchCompetitiveSeasons,
  fetchSeasonPrizes,
  fetchSeasonRanking,
  type RankingPlayerRow,
} from '@/features/ranking/services/ranking.service';
import './ranking-aaa.css';

const PAGE_SIZE = 20;
const num = (v: number) => Number(v).toLocaleString('pt-BR');
const idOf = (p: RankingPlayerRow) => p.id ?? p.userId;
const score = (p: RankingPlayerRow) =>
  Math.max(0, Number(p.generalPoints ?? p.seasonPoints ?? p.rating ?? 0));

export function countdown(date: string | undefined, now: number): string {
  const delta = Date.parse(date ?? '') - now;
  if (!Number.isFinite(delta)) return 'Prazo indisponível';
  if (delta <= 0) return 'Prazo encerrado';
  const hours = Math.floor(delta / 3_600_000);
  return `${Math.floor(hours / 24)}d ${hours % 24}h restantes`;
}
function dateLabel(date: string | undefined) {
  const t = Date.parse(date ?? '');
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('pt-BR') : '—';
}
export function orderedRanking(players: RankingPlayerRow[]) {
  return [...players].sort(
    (a, b) =>
      Number(a.rank ?? a.position ?? 9999) - Number(b.rank ?? b.position ?? 9999) ||
      score(b) - score(a),
  );
}

export function orderedClansRanking(clans: ClanSummaryItem[]) {
  return [...clans].sort(
    (a, b) =>
      Number(a.rank ?? 9999) - Number(b.rank ?? 9999) ||
      Number(b.ratingPoints ?? 0) - Number(a.ratingPoints ?? 0),
  );
}

function Avatar({
  name,
  url,
  frame,
}: {
  name: string;
  url?: string | null;
  frame?: string | null;
}) {
  return (
    <span className="ra-avatar">
      <span className="md-avatar-portrait" data-md-frame={frame || undefined}>
        {url ? (
          <img className="avatar-image" src={url} alt="" loading="lazy" />
        ) : (
          name.slice(0, 1).toUpperCase()
        )}
      </span>
    </span>
  );
}

export default function RankingPage() {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const hero = useSectionHero('ranking');
  const [searchParams, setSearchParams] = useSearchParams();
  const isClans = searchParams.get('mode') === 'clans';
  const selected = searchParams.get('season');
  const isGeneral = !isClans && selected === 'general';
  const selectedSeasonId = isGeneral
    ? 'general'
    : selected && /^[1-9]\d{0,14}$/.test(selected)
      ? Number(selected)
      : undefined;

  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const seasonsQuery = useQuery({
    queryKey: ['competitive', 'seasons'],
    queryFn: fetchCompetitiveSeasons,
    enabled: !isClans,
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const rankingQuery = useQuery({
    queryKey: isGeneral
      ? ['ranking', 'general', user?.id ?? null]
      : ['ranking', selectedSeasonId ?? 'active'],
    queryFn: () =>
      fetchSeasonRanking(
        selectedSeasonId,
        isGeneral && user?.id ? Number(user.id) : undefined,
      ),
    enabled: !isClans,
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const clansQuery = useQuery({
    queryKey: queryKeys.clans.list,
    queryFn: fetchClansRanking,
    enabled: isClans,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const seasons = seasonsQuery.data?.seasons ?? [];
  const data = rankingQuery.data;
  const activeSeason =
    isClans || isGeneral
      ? null
      : data
        ? data.season
        : (selectedSeasonId
            ? seasons.find((s) => s.id === selectedSeasonId)
            : seasonsQuery.data?.current) ?? null;

  const isActive = activeSeason?.status === 'active';
  const [now, setNow] = useState(Date.now);
  useEffect(()=>{if(!isActive)return;setNow(Date.now());const timer=window.setInterval(()=>setNow(Date.now()),60_000);return()=>window.clearInterval(timer);},[isActive]);
  const sorted = useMemo(() => orderedRanking(data?.players ?? []), [data?.players]);
  const sortedClans = useMemo(
    () => orderedClansRanking(clansQuery.data?.clans ?? []),
    [clansQuery.data?.clans],
  );

  const activeTotalLoaded = isClans ? sortedClans.length : sorted.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalLoaded / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const offset = showAll ? 0 : (safePage - 1) * PAGE_SIZE;

  const playerPodium = [sorted[1], sorted[0], sorted[2]];
  const clanPodium = [sortedClans[1], sortedClans[0], sortedClans[2]];
  const rows = showAll ? sorted : sorted.slice(offset, offset + PAGE_SIZE);
  const clanRows = showAll
    ? sortedClans
    : sortedClans.slice(offset, offset + PAGE_SIZE);

  const rankedMe = user ? sorted.find(p=>Number(idOf(p))===Number(user.id)) : undefined;
  const standingQuery = useQuery({queryKey:['profile','season-standing',user?.id,activeSeason?.id],queryFn:()=>fetchProfileSeasonStanding(Number(user!.id),Number(activeSeason!.id)),enabled:Boolean(!isClans && user?.id && activeSeason?.id && !rankedMe),staleTime:CACHE_TIMES.USER.staleTime});
  const standing = rankedMe ?? (isGeneral?data?.standing:standingQuery.data?.standing);
  const myScore = isGeneral ? data?.standing?.generalPoints ?? rankedMe?.generalPoints : standing?.seasonPoints;
  const tier = tierForRating(user?.rating);
  const seasonReady = Boolean((isGeneral ? data?.ranking==='geral' : activeSeason && data?.season) && !rankingQuery.isError);
  const looks = usePlayerAppearances(
    isClans
      ? []
      : [
          ...playerPodium.filter(Boolean).map((p) => idOf(p)),
          ...rows.map(idOf),
          user?.id,
        ],
  );

  const prizesQuery = useQuery({
    queryKey: ['competitive', 'season-prizes', activeSeason?.id ?? 0],
    queryFn: () => fetchSeasonPrizes(Number(activeSeason!.id)),
    enabled: !isClans && Boolean(activeSeason?.id),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const prizes = prizesQuery.data?.prizes ?? [];
  const total = isClans ? sortedClans.length : (data?.totalPlayers ?? sorted.length);
  const isPending = isClans ? clansQuery.isPending : rankingQuery.isPending;
  const isError = isClans ? clansQuery.isError : rankingQuery.isError;
  const isFetching = isClans ? clansQuery.isFetching : rankingQuery.isFetching;

  const changeMode = (nextMode: 'player' | 'clans') => {
    setSearchParams((old) => {
      const next = new URLSearchParams(old);
      if (nextMode === 'clans') next.set('mode', 'clans');
      else next.delete('mode');
      return next;
    });
    setPage(1);
    setShowAll(false);
  };

  const changeSeason = (value: string) => {
    setSearchParams((old) => {
      const next = new URLSearchParams(old);
      if (value) next.set('season', value);
      else next.delete('season');
      return next;
    });
    setPage(1);
    setShowAll(false);
  };

  const refresh = () => {
    if (isClans) {
      void clansQuery.refetch();
      return;
    }
    void rankingQuery.refetch();
    void seasonsQuery.refetch();
    if(user?.id && activeSeason?.id && !rankedMe) void standingQuery.refetch();
    if (activeSeason?.id) void prizesQuery.refetch();
  };

  const renderName = (p: RankingPlayerRow) => (
    <button
      type="button"
      className="ra-name player-profile-link"
      data-md-cosmetic-color={looks[Number(idOf(p))]?.nickname_color || undefined}
      disabled={!idOf(p)}
      onClick={() => navigate(`/perfil/${idOf(p)}`)}
    >
      <PlayerName name={p.username} userId={idOf(p)} />
    </button>
  );

  return (
    <section id="view-ranking" className="view active md-ranking-aaa">
      <div className="ra-shell">
        <header className="ra-hall" aria-labelledby="ranking-podium-heading">
          {!isClans && <img className="ra-cover" src={hero.imageUrl || '/assets/section-heroes/central-torneios.webp'} data-focus={hero.imageFocus} alt="" aria-hidden="true" decoding="async"/>}
          <div className="ra-heading">
            <span className="ra-kicker">
              {hero.eyebrow || 'METADUEL / HALL DOS CAMPEÕES'}
            </span>
            <h1>
              {isClans ? (
                <>
                  Ranking de <em>clãs</em>
                </>
              ) : (
                <>
                  {isGeneral
                    ? 'Ranking'
                    : hero.titlePrefix != null
                      ? hero.titlePrefix
                      : 'Ranking de'}{' '}
                  <em>{isGeneral ? 'geral' : hero.titleAccent || 'temporada'}</em>
                </>
              )}
            </h1>
            {!isClans && <p>{hero.description || 'Conquiste o topo da arena e escreva seu legado.'}</p>}
            {!isClans && !isGeneral && activeSeason?.title && (
              <p className="ra-season-subtitle">{activeSeason.title}</p>
            )}
          </div>

          <div className="ra-toolbar">
            <div
              className="ra-count"
              title={isClans ? 'Clãs classificados' : 'Duelistas classificados'}
            >
              <Users aria-hidden="true" />
              <span>
                <strong id="ranking-total-players">
                  {isPending || isError ? '—' : num(total)}
                </strong>
                <small>classificados</small>
              </span>
            </div>

            <div
              className="ra-mode-switch"
              role="group"
              aria-label="Escolher entre Ranking de Clãs ou Player"
            >
              <button
                id="ranking-mode-player"
                type="button"
                className={`ra-mode-btn${!isClans ? ' is-active' : ''}`}
                aria-pressed={!isClans}
                onClick={() => changeMode('player')}
              >
                <User aria-hidden="true" /> Player
              </button>
              <button
                id="ranking-mode-clans"
                type="button"
                className={`ra-mode-btn${isClans ? ' is-active' : ''}`}
                aria-pressed={isClans}
                onClick={() => changeMode('clans')}
              >
                <Shield aria-hidden="true" /> Clãs
              </button>
            </div>

            {!isClans && (
              <select
                id="competitive-season-select"
                aria-label="Escolher classificação ou temporada"
                value={selectedSeasonId ?? ''}
                onChange={(e) => changeSeason(e.target.value)}
              >
                <option value="">Temporada atual</option>
                <option value="general">Geral</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.status === 'active' ? 'Ativa' : 'Encerrada'})
                  </option>
                ))}
              </select>
            )}

            <button
              id="ranking-refresh-btn"
              type="button"
              className="ra-button"
              disabled={isFetching}
              onClick={refresh}
            >
              <RefreshCw /> Atualizar
            </button>

            <button
              type="button"
              className="ra-button"
              onClick={() => navigate('/pantheon')}
            >
              Reino dos Duelistas
            </button>

            <button
              className="ra-gold ra-arena"
              type="button"
              onClick={() => navigate('/duelo')}
            >
              <Swords /> Entrar na arena
            </button>
          </div>

          <h2 id="ranking-podium-heading" className="ra-podium-title">
            <Trophy />{' '}
            {isClans
              ? 'O pódio dos clãs'
              : isGeneral
                ? 'O pódio geral'
                : 'O pódio da temporada'}
          </h2>

          {isPending ? (
            <p className="ra-empty">Sincronizando classificação…</p>
          ) : isError ? (
            <p className="ra-empty" role="alert">
              Classificação indisponível. Tente atualizar.
            </p>
          ) : isClans ? (
            !sortedClans.length ? (
              <p className="ra-empty">Ainda não há clãs classificados.</p>
            ) : (
              <div id="ranking-podium" className="ra-podium">
                {clanPodium.map((c, i) => {
                  const pos = [2, 1, 3][i];
                  if (!c) {
                    return (
                      <div
                        className={`ra-podium-placeholder ra-place-${pos}`}
                        key={pos}
                      >
                        —<small>{pos}º lugar</small>
                      </div>
                    );
                  }
                  return (
                    <article className={`ra-podium-card ra-place-${pos}`} key={pos}>
                      <div className="ra-medal" aria-hidden="true">
                        {pos === 1 ? <Crown /> : <Award />}
                      </div>
                      <Avatar name={c.name} url={c.logoUrl} />
                      <span className="ra-place-number">{c.rank ?? pos}</span>
                      <div className="ra-podium-base">
                        <button
                          type="button"
                          className="ra-name"
                          onClick={() => navigate('/clans')}
                        >
                          {c.name}
                        </button>
                        <span className="ra-clan-tag">[{c.tag}]</span>
                        <strong>
                          {num(c.ratingPoints ?? 0)} <small>PTS</small>
                        </strong>
                        <div className="ra-record">
                          <span>
                            {num(c.memberCount)}/{num(c.capacity)} membros
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : !sorted.length ? (
            <p className="ra-empty">Ainda não há duelistas classificados.</p>
          ) : (
            <div id="ranking-podium" className="ra-podium">
              {playerPodium.map((p, i) => {
                const pos = [2, 1, 3][i];
                if (!p) {
                  return (
                    <div
                      className={`ra-podium-placeholder ra-place-${pos}`}
                      key={pos}
                    >
                      —<small>{pos}º lugar</small>
                    </div>
                  );
                }
                const pTier = tierForRating(p.rating);
                return (
                  <article className={`ra-podium-card ra-place-${pos}`} key={pos}>
                    <div className="ra-medal" aria-hidden="true">
                      {pos === 1 ? <Crown /> : <Award />}
                    </div>
                    <Avatar
                      name={p.username}
                      url={p.avatarUrl}
                      frame={looks[Number(idOf(p))]?.frame_key}
                    />
                    <span className="ra-place-number">
                      {p.rank ?? p.position ?? pos}
                    </span>
                    <div className="ra-podium-base">
                      {renderName(p)}
                      <span className="ra-patent">
                        <img src={pTier.image} alt="" />
                        {pTier.name}
                      </span>
                      <strong>
                        {num(score(p))} <small>PTS</small>
                      </strong>
                      <div className="ra-record">
                        <span className="ra-win">{num(p.wins ?? 0)} V</span>
                        <span className="ra-loss">{num(p.losses ?? 0)} D</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </header>

        {!isClans && <details className="ra-disclosure ra-personal-disclosure"><summary><Award/> Minha classificação e temporada</summary><div className="ra-personal-grid">
        <section className="ra-panel ra-season" id="ranking-season-details">
          <Crown className="ra-crown" aria-hidden="true"/><span className="ra-kicker">{isGeneral?'CLASSIFICAÇÃO HISTÓRICA':'TEMPORADA COMPETITIVA'}</span>
          <h2 id="md-season-title">{isGeneral?'Ranking geral':activeSeason?.title || 'Temporada'}</h2>
          {activeSeason ? <><p id="md-season-description">{activeSeason.description || 'Conquiste seu lugar entre os campeões.'}</p><div id="md-season-meta" className="ra-meta"><span><CalendarDays/>{dateLabel(activeSeason.startAt)} — {dateLabel(activeSeason.endAt)}</span><span id="md-season-countdown"><Clock/>{isActive?countdown(activeSeason.endAt,now):'Temporada encerrada'}</span></div></> : <p>{isGeneral?'Pontos líquidos acumulados em todas as ranqueadas, sem bônus de reinício.':rankingQuery.isPending?'Consultando temporada…':'Sem temporada cadastrada.'}</p>}
        </section>
        <section className="ra-panel ra-personal">
          <h3><Award/> Minha patente</h3>
          {user ? <><div className="ra-person"><Avatar name={user.username} url={user.avatarUrl} frame={looks[Number(user.id)]?.frame_key}/><div><strong>{<PlayerName name={user.username} userId={user.id}/>}</strong><span className="ra-patent"><img id="ranking-tier-emblem" src={tier.image} alt=""/><b id="ranking-tier-name">{tier.name}</b></span><small>{num(tier.points)} PTS · patente atual</small></div></div>
          <progress id="ranking-tier-progress" value={tier.progress} max={100} aria-label="Progresso da patente"/><p id="ranking-tier-summary">{tier.next?`Faltam ${num(tier.remaining)} pontos para ${tier.nextName}.`:'Você alcançou o topo da hierarquia.'}</p>
          <div className="ra-my-stats"><div><small>{isGeneral?'Posição geral':'Posição na temporada'}</small><strong>{standing?.rank != null || rankedMe?.position != null ? `#${num(Number(standing?.rank ?? rankedMe?.position))}` : '—'}</strong></div><div><small>{isGeneral?'Pontos acumulados':'Pontos na temporada'}</small><strong id="ranking-my-rating">{myScore != null?num(Math.max(0,myScore)):'—'}</strong></div></div><p id="ranking-my-record">{standing?`${standing.wins ?? 0}V · ${standing.losses ?? 0}D · ${num(standing.winRate ?? 0)}% de aproveitamento`:!seasonReady?'Classificação indisponível':isGeneral?'Sem duelos ranqueados registrados':standingQuery.isError?'Posição indisponível':standingQuery.isPending?'Consultando posição…':'Sem duelos ranqueados nesta temporada'}</p></> : <p>Entre para acompanhar sua campanha.</p>}
        </section>
        </div></details>}
        <section
          className="ra-panel ra-table-panel"
          aria-label="Tabela de classificação"
        >
          <div
            className="ra-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Tabela de classificação, deslize para ver todas as colunas"
          >
            {isClans ? (
              <table className="ra-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Clã</th>
                    <th scope="col">Líder</th>
                    <th scope="col">Membros</th>
                    <th scope="col">Pontuação</th>
                  </tr>
                </thead>
                <tbody id="ranking-rows">
                  {isPending || isError || !clanRows.length ? (
                    <tr>
                      <td colSpan={5} className="ra-empty">
                        {isPending
                          ? 'Carregando classificação…'
                          : isError
                            ? 'Classificação indisponível.'
                            : 'Nenhum clã encontrado.'}
                      </td>
                    </tr>
                  ) : (
                    clanRows.map((c, i) => {
                      const pos = c.rank ?? offset + i + 1;
                      return (
                        <tr key={c.id}>
                          <td>{pos}</td>
                          <td>
                            <div className="ra-player">
                              <Avatar name={c.name} url={c.logoUrl} />
                              <span>
                                <button
                                  type="button"
                                  className="ra-name"
                                  onClick={() => navigate('/clans')}
                                >
                                  {c.name}
                                </button>
                                <small className="ra-clan-tag">[{c.tag}]</small>
                              </span>
                            </div>
                          </td>
                          <td>{c.leaderName || '—'}</td>
                          <td>
                            {num(c.memberCount)}/{num(c.capacity)}
                          </td>
                          <td className="ra-score">{num(c.ratingPoints ?? 0)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              <table className="ra-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Duelista</th>
                    <th scope="col">Patente</th>
                    <th scope="col">Pontuação</th>
                    <th scope="col">Partidas</th>
                    <th scope="col">Vitórias</th>
                    <th scope="col">Derrotas</th>
                    <th scope="col">Aproveitamento</th>
                  </tr>
                </thead>
                <tbody id="ranking-rows">
                  {isPending || isError || !rows.length ? (
                    <tr>
                      <td colSpan={8} className="ra-empty">
                        {isPending
                          ? 'Carregando classificação…'
                          : isError
                            ? 'Classificação indisponível.'
                            : 'Nenhum duelista encontrado.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((p, i) => {
                      const pos = p.rank ?? p.position ?? offset + i + 1;
                      const me = Boolean(user && Number(idOf(p)) === Number(user.id));
                      const pt = tierForRating(p.rating);
                      const wins = Number(p.wins ?? 0);
                      const losses = Number(p.losses ?? 0);
                      const games = Number(p.games ?? wins + losses);
                      const rate =
                        p.winRate != null
                          ? Math.max(0, Math.min(100, Number(p.winRate)))
                          : games
                            ? (100 * wins) / games
                            : 0;
                      return (
                        <tr
                          key={`${idOf(p) ?? p.username}-${pos}`}
                          className={me ? 'ra-self' : undefined}
                        >
                          <td>{pos}</td>
                          <td>
                            <div className="ra-player">
                              <Avatar
                                name={p.username}
                                url={p.avatarUrl}
                                frame={looks[Number(idOf(p))]?.frame_key}
                              />
                              <span>
                                {renderName(p)}
                                {me && <small className="ra-you">VOCÊ</small>}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span className="ra-patent">
                              <img src={pt.image} alt="" loading="lazy" />
                              {pt.name}
                            </span>
                          </td>
                          <td className="ra-score">{num(score(p))}</td>
                          <td>{num(games)}</td>
                          <td className="ra-win">{num(wins)}</td>
                          <td className="ra-loss">{num(losses)}</td>
                          <td>{num(Math.round(rate * 10) / 10)}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          <footer className="ra-footer">
            <small>
              {isError
                ? ''
                : `${num(activeTotalLoaded)} de ${num(total)} ${isClans ? 'clãs' : 'duelistas'} carregados`}
              {isFetching && !isPending ? ' · Atualizando…' : ''}
            </small>

            {activeTotalLoaded > PAGE_SIZE && (
              <button
                id="ranking-more-bottom"
                type="button"
                className="ra-button"
                onClick={() => {
                  setShowAll((v) => !v);
                  setPage(1);
                }}
              >
                {showAll
                  ? 'Mostrar paginado'
                  : `Ver todos (${activeTotalLoaded})`}
              </button>
            )}

            {!showAll && totalPages > 1 && (
              <nav className="ra-pagination" aria-label="Paginação do ranking">
                <button
                  type="button"
                  aria-label="Primeira página"
                  disabled={safePage === 1}
                  onClick={() => setPage(1)}
                >
                  <ChevronsLeft />
                </button>
                <button
                  type="button"
                  aria-label="Página anterior"
                  disabled={safePage === 1}
                  onClick={() => setPage(safePage - 1)}
                >
                  <ChevronLeft />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    type="button"
                    key={n}
                    aria-current={safePage === n ? 'page' : undefined}
                    onClick={() => setPage(n)}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Próxima página"
                  disabled={safePage === totalPages}
                  onClick={() => setPage(safePage + 1)}
                >
                  <ChevronRight />
                </button>
                <button
                  type="button"
                  aria-label="Última página"
                  disabled={safePage === totalPages}
                  onClick={() => setPage(totalPages)}
                >
                  <ChevronsRight />
                </button>
              </nav>
            )}
          </footer>
        </section>

        {!isClans && (
          <div className="ra-disclosures">
            <details className="ra-disclosure" id="ranking-points-rule">
              <summary>
                <Swords /> Regras de pontuação
              </summary>
              <div className="ra-disclosure-body ra-rules">
                <dl>
                  <div>
                    <dt>Vitória PvP</dt>
                    <dd className="ra-win">+{data?.pointsPerWin ?? 30} PTS</dd>
                  </div>
                  <div>
                    <dt>Derrota PvP</dt>
                    <dd className="ra-loss">
                      −{Math.abs(data?.pointsPerLoss ?? 20)} PTS
                    </dd>
                  </div>
                  <div>
                    <dt>Vitória contra bot*</dt>
                    <dd className="ra-win">+10 PTS</dd>
                  </div>
                  <div>
                    <dt>Derrota contra bot*</dt>
                    <dd className="ra-loss">−20 PTS</dd>
                  </div>
                  <div>
                    <dt>Duelo casual</dt>
                    <dd>0 PTS</dd>
                  </div>
                </dl>
                <p>*Quando habilitado na ranqueada. O saldo nunca fica abaixo de zero.</p>
              </div>
            </details>

            {!isGeneral && (
              <details className="ra-disclosure">
                <summary>
                  <Gift /> Premiação da temporada
                </summary>
                <div className="ra-disclosure-body ra-prizes">
                  <p>Top 200 · consulte as recompensas oficiais.</p>
                  <div id="md-season-public-prizes">
                    {!activeSeason ? (
                      'Sem temporada cadastrada.'
                    ) : prizesQuery.isPending ? (
                      'Consultando prêmios…'
                    ) : prizesQuery.isError ? (
                      'Prêmios temporariamente indisponíveis.'
                    ) : !prizes.length ? (
                      'Nenhum prêmio cadastrado.'
                    ) : (
                      prizes.map((p) => (
                        <article key={`${p.code}-${p.from}`} className="ra-prize">
                          {p.trophyImageUrl && (
                            <img src={p.trophyImageUrl} alt="" loading="lazy" />
                          )}
                          <div>
                            <strong>
                              {p.from === p.to
                                ? `${p.from}º`
                                : `${p.from}º–${p.to}º`}{' '}
                              lugar
                            </strong>
                            <small>
                              {num(p.gold)} Ouro · {num(p.diamonds)} Diamantes
                            </small>
                            <small>{p.trophyTitle}</small>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                </div>
              </details>
            )}
          </div>
        )}

        <p className="ra-note">
          {isClans
            ? 'O ranking de clãs classifica as alianças pela pontuação competitiva acumulada (até 100 clãs exibidos).'
            : isGeneral
              ? 'O geral soma os pontos ganhos e perdidos nas partidas ranqueadas confirmadas (PvP e bots), sem os pontos iniciais de cada temporada, com piso zero. A patente atual permanece independente. A tabela exibe até 100 colocados e sua posição individual, mesmo fora desse limite.'
              : 'Somente partidas ranqueadas confirmadas contam para a classificação sazonal. Novas temporadas começam com zero pontos; o histórico mantém a pontuação inicial original; a patente é definida pela pontuação ranqueada. A tabela exibe até 100 colocados e sua posição individual, mesmo fora desse limite.'}
        </p>
      </div>
    </section>
  );
}
