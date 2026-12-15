import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { entryFeeLabel } from '@/features/tournaments/utils/entryFee';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { TournamentBracketAAA, activeRound, roundTitle } from './TournamentBracketAAA';
import { RANK_TIERS } from '@/lib/rankTiers';
import { attributeLabel } from '@/features/tournaments/utils/attributes';
import { useMemo, useState } from 'react';
import type { DeckDetailResponse, DeckSummary } from '@/features/decks/services/decks.service';
import type {
  BanlistStatus,
  TournamentBanlistEntry,
  TournamentCardOption,
  TournamentDetailResponse,
  TournamentDuelProgressPayload,
  TournamentMatch,
} from '@/features/tournaments/types/tournaments.types';
import { validateDeckForTournament } from '@/features/tournaments/utils/deckValidation';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const CATEGORY_LABELS: Record<string, string> = {
  weekly: 'Torneio Semanal',
  monthly: 'Torneio Mensal',
  flash: 'Modo Blitz',
  special: 'Torneio Especial',
};

const MATCH_STATUS_LABELS: Record<string, string> = {
  pending: 'Aguardando rodada anterior',
  ready: 'Aguardando jogadores conectarem',
  starting: 'Preparando duelo',
  active: 'Duelo ao vivo',
  completed: 'Finalizado',
  bye: 'Avanço automático',
  forfeit: 'W.O. / ausência',
  cancelled: 'Cancelado',
};

const PARTICIPANT_STATUS_LABELS: Record<string, string> = {
  registered: 'Inscrito',
  active: 'Na disputa',
  eliminated: 'Eliminado',
  champion: 'Campeão',
  runner_up: 'Vice-campeão',
  third_place: '3º lugar',
  no_show: 'Ausente',
};

const BANLIST_LABELS: Record<BanlistStatus, string> = {
  forbidden: 'Proibida',
  limited: 'Limitada',
  'semi-limited': 'Semi-limitada',
};

const BANLIST_SYMBOLS: Record<BanlistStatus, string> = {
  forbidden: '/assets/icons/banlist-forbidden.svg',
  limited: '/assets/icons/banlist-limited.svg',
  'semi-limited': '/assets/icons/banlist-semi-limited.svg',
};

function formatDateFull(raw?: string | null): string {
  if (!raw) return 'A definir';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'A definir';
  return d.toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatNumber(value?: number | null): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

function statusLabelPt(status: string): string {
  if (status === 'scheduled') return 'Inscrições abertas';
  if (status === 'live') return 'Ao vivo';
  if (status === 'completed') return 'Finalizado';
  if (status === 'cancelled') return 'Cancelado';
  return status;
}

function tournamentCardImage(cardId: number, fullSize = false): string | null {
  if (!Number.isSafeInteger(cardId) || cardId <= 0) return null;
  return `https://images.ygoprodeck.com/images/${fullSize ? 'cards' : 'cards_small'}/${cardId}.jpg`;
}

function trophyImageFor(placement: number, prizes: TournamentDetailResponse['prizes']): string {
  const item = prizes.find((p) => Number(p.placement) === Number(placement));
  const url = String(item?.trophyImage || '');
  if (
    /^\/(?:uploads\/tournament-trophies\/[a-f0-9]{32}\.(?:png|jpg|webp)|assets\/trophies\/trophy-(?:gold|silver|bronze)\.png)$/.test(
      url,
    )
  ) {
    return url;
  }
  const fallback = ({ 1: 'gold', 2: 'silver', 3: 'bronze' } as Record<number, string>)[placement] || 'bronze';
  return `/assets/trophies/trophy-${fallback}.png`;
}

function trophyNameFor(placement: number): string {
  return (
    ({ 1: 'Troféu de Ouro', 2: 'Troféu de Prata', 3: 'Troféu de Bronze' } as Record<number, string>)[
      placement
    ] || 'Troféu do MetaDuel'
  );
}

interface TournamentDetailPanelProps {
  detail: TournamentDetailResponse;
  generalRules?: string;
  banlistEntries: TournamentBanlistEntry[];
  banlistLoadError?: boolean;
  initialBanlistOpen?: boolean;
  decks: DeckSummary[];
  selectedDeckId: string;
  onSelectDeckId: (deckId: string) => void;
  selectedDeckDetail?: DeckDetailResponse;
  isLoadingDeckDetail: boolean;
  tournamentCards?: TournamentCardOption[];
  liveProgressByMatch: Map<number, TournamentDuelProgressPayload>;
  isRegistering: boolean;
  isUpdatingDeck: boolean;
  isCheckingIn: boolean;
  isUnregistering: boolean;
  onRegister: () => void;
  onSaveDeck: () => void;
  onCheckIn: () => void;
  onUnregister: () => void;
  onBack: () => void;
  onOpenDecks: () => void;
}

export function TournamentDetailPanel({
  detail,
  generalRules,
  banlistEntries,
  banlistLoadError,
  initialBanlistOpen = false,
  decks,
  selectedDeckId,
  onSelectDeckId,
  selectedDeckDetail,
  isLoadingDeckDetail,
  tournamentCards,
  liveProgressByMatch,
  isRegistering,
  isUpdatingDeck,
  isCheckingIn,
  isUnregistering,
  onRegister,
  onSaveDeck,
  onCheckIn,
  onUnregister,
  onBack,
  onOpenDecks,
}: TournamentDetailPanelProps) {
  const cardNames = useCardNames();
  const [banlistCollapsed, setBanlistCollapsed] = useState(!initialBanlistOpen);
  const [banlistSearch, setBanlistSearch] = useState('');
  const [banlistFilter, setBanlistFilter] = useState<'all' | BanlistStatus>('all');

  const t = detail.tournament;
  const registered = Boolean(detail.viewer?.registered ?? t.isRegistered);
  const requiredPatent = RANK_TIERS.find(tier => tier.color === t.requiredPatent);
  const patentBlocked = Boolean(t.requiredPatent && t.patentEligible !== true && !registered);
  const checkedIn = Boolean(detail.viewer?.checkedIn ?? t.checkedIn);
  const currentRegisteredDeckId = detail.viewer?.deckId ?? t.myDeckId ?? null;
  const selectedDeckNum = Number(selectedDeckId || 0);
  const selectedDeckSummary = useMemo(
    () => decks.find((d) => d.id === selectedDeckNum) ?? null,
    [decks, selectedDeckNum],
  );

  const deckValidation = useMemo(() => {
    if (t.status !== 'scheduled' || selectedDeckNum <= 0) return null;
    if (isLoadingDeckDetail && !selectedDeckDetail) return null;
    return validateDeckForTournament({
      deckSummary: selectedDeckSummary,
      deckDetail: selectedDeckDetail ?? null,
      banlistEntries,
      tournamentCards,
      requiredAttribute: t.requiredAttribute,
    });
  }, [
    t.status,
    t.requiredAttribute,
    selectedDeckNum,
    isLoadingDeckDetail,
    selectedDeckDetail,
    selectedDeckSummary,
    banlistEntries,
    tournamentCards,
  ]);

  const banlistCounts = useMemo(() => {
    const counts = { forbidden: 0, limited: 0, 'semi-limited': 0 };
    for (const entry of banlistEntries) {
      counts[entry.status] += 1;
    }
    return counts;
  }, [banlistEntries]);

  const filteredBanlist = useMemo(() => {
    const needle = banlistSearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    return banlistEntries.filter((entry) => {
      if (banlistFilter !== 'all' && entry.status !== banlistFilter) return false;
      if (!needle) return true;
      return cardNames.matches({id:entry.cardId,name:entry.name},needle) || String(entry.cardId).includes(needle);
    });
  }, [banlistEntries, banlistFilter, banlistSearch, cardNames]);

  const mainMatches = useMemo(
    () => detail.matches.filter((m) => (m.bracketType ?? 'main') !== 'third_place'),
    [detail.matches],
  );
  const mainRounds = useMemo(
    () => [...new Set(mainMatches.map((m) => Number(m.round)).filter(Boolean))].sort((a, b) => a - b),
    [mainMatches],
  );
  const thirdMatch = useMemo(
    () => detail.matches.find((m) => m.bracketType === 'third_place') ?? null,
    [detail.matches],
  );

  const liveCount = detail.matches.filter((m) => ['active', 'starting'].includes(m.status)).length;
  const concludedCount = detail.matches.filter((m) =>
    ['completed', 'bye', 'forfeit'].includes(m.status),
  ).length;
  const pendingCount = detail.matches.filter((m) => ['ready', 'pending'].includes(m.status)).length;
  const checkedCount = detail.participants.filter((p) => p.checkedIn).length;
  const currentRound = activeRound(mainMatches);
  const currentMatches = mainMatches.filter(m => m.round === currentRound);
  const roundLive = currentMatches.filter(m => ['active', 'starting'].includes(m.status)).length;
  const roundDone = currentMatches.filter(m => ['completed', 'bye', 'forfeit'].includes(m.status)).length;
  const roundWaiting = currentMatches.filter(m => ['pending', 'ready'].includes(m.status)).length;

  const championName =
    detail.participants.find((p) => p.status === 'champion')?.username || 'A definir';

  const checkinText = !t.checkinRequired
    ? 'Check-in não obrigatório neste evento.'
    : checkedIn
      ? '✓ Presença confirmada. Você está apto ao sorteio.'
      : t.checkinOpen
        ? 'Check-in aberto! Confirme sua presença antes do início.'
        : 'Check-in abrirá 30 minutos antes do início do torneio.';

  const deckInvalid = deckValidation !== null && !deckValidation.valid;
  const deckUnchanged =
    registered && currentRegisteredDeckId != null && selectedDeckNum === currentRegisteredDeckId;

  function renderMatchCard(match: TournamentMatch) {
    const live = ['active', 'starting'].includes(match.status);
    const done = ['completed', 'bye', 'forfeit'].includes(match.status);
    const winnerId = Number(match.winnerId || 0);
    const p1Winner = Boolean(winnerId && match.player1Id && winnerId === Number(match.player1Id));
    const p2Winner = Boolean(winnerId && match.player2Id && winnerId === Number(match.player2Id));

    const liveProgress = liveProgressByMatch.get(Number(match.id));
    const liveP1 = liveProgress?.players?.find((p) => Number(p.id) === Number(match.player1Id));
    const liveP2 = liveProgress?.players?.find((p) => Number(p.id) === Number(match.player2Id));

    const p1Label = match.player1 || (match.player1Resolved ? 'Sem jogador' : 'A definir');
    const p2Label = match.player2 || (match.player2Resolved ? 'Sem jogador' : 'A definir');

    const p1 = detail.participants.find(p => p.id === match.player1Id);
    const p2 = detail.participants.find(p => p.id === match.player2Id);
    return (
      <article
        key={match.id}
        className={`tournament-match ${live ? 'match-live' : ''} ${done ? 'match-done' : ''}`}
      >
        <div className={`tournament-match-player ${p1Winner ? 'match-winner' : ''}`}>
          <img className="ta-player-avatar" src={p1?.avatarUrl || '/assets/game-icons/perfil.webp'} alt="" loading="lazy"/>
          <span className="match-player-seed">{p1?.seed ? `#${p1.seed}` : '—'}</span>
          <strong>{<PlayerName name={p1Label} userId={match.player1Id}/>}</strong>{p1Winner && <span className="ta-match-winner" aria-label="Vencedor">✓</span>}
        </div>
        <div className={`tournament-match-player ${p2Winner ? 'match-winner' : ''}`}>
          <img className="ta-player-avatar" src={p2?.avatarUrl || '/assets/game-icons/perfil.webp'} alt="" loading="lazy"/>
          <span className="match-player-seed">{p2?.seed ? `#${p2.seed}` : '—'}</span>
          <strong>{<PlayerName name={p2Label} userId={match.player2Id}/>}</strong>{p2Winner && <span className="ta-match-winner" aria-label="Vencedor">✓</span>}
        </div>
        <div className="tournament-match-foot">
          <span className={`match-status ${live ? 'live' : ''}`}>
            {MATCH_STATUS_LABELS[match.status] || match.status}
          </span>
          {match.duelId ? <small className="tournament-duel-ref">Duelo #{match.duelId}</small> : null}
        </div>
        {live && liveProgress ? (
          <div className="tournament-live-metrics">
            <span>
              Turno {formatNumber(liveProgress.turn)} ·{' '}
              {liveProgress.phaseLabel || liveProgress.phase || 'Duelo em andamento'}
            </span>
            <span>
              {formatNumber(liveP1?.lifePoints)} LP — {formatNumber(liveP2?.lifePoints)} LP
            </span>
          </div>
        ) : null}
        {match.resultNote ? <p className="tournament-match-note">{match.resultNote}</p> : null}
      </article>
    );
  }

  const bracketBoard = (
        <div className="tournament-detail-main-grid">
          <div className="tournament-detail-board">
            <div className="tournament-bracket-heading">
              <div className="eyebrow">ELIMINATÓRIAS · ATUALIZAÇÃO AO VIVO</div>
              <h3>Chaveamento do torneio</h3>
              <p>Confrontos, classificados e resultados oficiais.</p>
            </div>

            {mainRounds.length > 0 ? (
              <TournamentBracketAAA matches={mainMatches} renderMatch={renderMatchCard} champion={championName} trophy={trophyImageFor(1, detail.prizes)} live={t.status === 'live'}/>
            ) : (
              <div className="tournament-no-bracket">
                <span>◈</span>
                <strong>Chaveamento aguardando sorteio</strong>
                <p>
                  Os confrontos serão sorteados no início do torneio. Os jogadores inscritos não têm
                  adversários definidos antes disso.
                </p>
              </div>
            )}

            {thirdMatch ? (
              <section className="tournament-third-place">
                <div className="tournament-round-heading">
                  <span>DISPUTA DE PÓDIO</span>
                  <h4>3º lugar</h4>
                </div>
                {renderMatchCard(thirdMatch)}
              </section>
            ) : null}
          </div>
          <aside className="ta-event-rail" aria-label="Acompanhamento competitivo">
            <section><h3>Detalhes do torneio</h3><p>{t.title}</p><small>{t.format || 'MD1'} · Eliminação simples</small><small>{formatDateFull(t.startsAt)}</small><strong>{detail.participants.length} duelistas</strong></section>
            <section><h3>Status da rodada</h3><strong>{mainRounds.length ? roundTitle(activeRound(mainMatches), Math.max(...mainRounds)) : 'Aguardando sorteio'}</strong><small>{roundDone}/{currentMatches.length} concluídos · {roundLive} ao vivo · {roundWaiting} aguardando</small></section>
            <section><h3>Premiação do pódio</h3>{detail.prizes.length ? detail.prizes.map(prize => <div className="ta-mini-prize" key={prize.placement}><img src={trophyImageFor(prize.placement, detail.prizes)} alt={trophyNameFor(prize.placement)}/><div><strong>{prize.placement}º lugar</strong><small>{formatNumber(prize.coins)} ouro · {formatNumber(prize.diamonds)} diamantes · {formatNumber(prize.chips)} fichas</small>{prize.cardName && <small>{prize.cardName}</small>}</div></div>) : <p>Nenhuma premiação cadastrada.</p>}</section>
            <section><h3>Partidas ao vivo</h3>{detail.matches.filter(m => ['active','starting'].includes(m.status)).slice(0,5).map(m => <div key={m.id} className="ta-live-row"><strong>{m.player1 || 'A definir'} × {m.player2 || 'A definir'}</strong><small>{MATCH_STATUS_LABELS[m.status]} · Rodada {m.round}</small></div>)}{!liveCount && <p>Nenhuma partida ao vivo.</p>}</section>
            <section><h3>Últimos resultados</h3>{detail.matches.filter(m => ['completed','forfeit','bye'].includes(m.status)).sort((a,b) => String(b.finishedAt || '').localeCompare(String(a.finishedAt || ''))).slice(0,4).map(m => <div className="ta-result-row" key={m.id}><strong>{<PlayerName name={m.winner || detail.participants.find(p=>p.id===m.winnerId)?.username || 'Resultado registrado'} userId={m.winnerId}/>}</strong><small>{MATCH_STATUS_LABELS[m.status]} · Rodada {m.round}</small></div>)}{!concludedCount && <p>Nenhum resultado registrado.</p>}</section>
          </aside>
        </div>

  );

  return (
    <section
      id="tournament-detail"
      className="tournament-surface tournament-detail-panel"
      aria-live="polite"
    >
      <div className="tournament-detail-stage">
        <div className="tournament-detail-heading ta-event-heading">
          <img className="ta-detail-cover" src={t.bannerUrl || '/assets/section-heroes/central-torneios.webp'} alt=""/>
          <div>
            <div className="eyebrow">
              {t.status === 'live' ? 'TORNEIO EM ANDAMENTO · CHAVE PRINCIPAL' : 'VISÃO DETALHADA DO EVENTO'}
            </div>
            <h2>{t.title}</h2>
            <p>{t.description || 'Torneio no formato MD1.'}</p>
            <div className="tc-detail-category">
              {CATEGORY_LABELS[t.category || 'weekly'] || 'Torneio Semanal'}{t.requiredAttribute ? ` · ${attributeLabel(t.requiredAttribute)}` : ''}
            </div>
            <div className="tournament-detail-meta">
              <span className={t.status === 'live' ? 'ta-live-badge' : ''}>{statusLabelPt(t.status)}</span><span>⚔ {t.format || 'MD1'} · Eliminação simples</span>
              <span>Início: {formatDateFull(t.startsAt)}</span>
              <span>
                {detail.participants.length}/{t.maxPlayers} jogadores
              </span>
              {t.organizer ? <span>Organização: {t.organizer}</span> : null}
            </div>
          </div>
          <button
            className="btn btn-outline tournament-detail-close"
            type="button"
            id="tournament-detail-close"
            aria-label="Voltar à central de torneios"
            onClick={onBack}
          >
            ← Voltar à central
          </button>
        </div>

        <div className="tournament-135-live-panel" aria-label="Acompanhamento do torneio">
          <span>⚔ {liveCount} ao vivo</span>
          <span>✓ {concludedCount} concluídos</span>
          <span>◷ {pendingCount} aguardando</span>
          {t.checkinRequired ? <span>☑ {checkedCount} check-ins</span> : null}
        </div>

        {t.status !== 'scheduled' && bracketBoard}

        <section className="tc-detail-rules">
          <h3>Regulamento deste torneio</h3>
          {t.requiredAttribute && <p><strong>Atributo obrigatório: {attributeLabel(t.requiredAttribute)}.</strong> Todos os monstros do Main, Extra e Side Deck devem ser desse atributo. Magias e armadilhas são permitidas conforme a banlist.</p>}
          <p><strong>Inscrição: {entryFeeLabel(t.entryFee)}.</strong></p>
          {requiredPatent && <p><strong>Patente exigida: {requiredPatent.name}.</strong> Somente duelistas dessa patente podem se inscrever. A patente é verificada na inscrição.</p>}
          <p>{t.rulesText || generalRules || 'Consulte a banlist e as regras de inscrição.'}</p>
        </section>

        <section
          className={`tournament-banlist-panel ${banlistCollapsed ? 'is-collapsed' : ''}`}
          id="tournament-banlist-panel"
          aria-labelledby="tournament-banlist-title"
        >
          <div className="tournament-banlist-header">
            <div>
              <div className="eyebrow">REGRAS DE PARTICIPAÇÃO</div>
              <h3 id="tournament-banlist-title">
                ⚖ Banlist {!detail.banlist?.custom ? 'global aplicada ao torneio' : 'exclusiva do torneio'}
              </h3>
              <p>
                {!detail.banlist?.custom
                  ? 'Este torneio anterior ao sistema de listas exclusivas usa a banlist global atual.'
                  : 'Regras fixadas na criação do evento, independentes das alterações posteriores na banlist global.'}{' '}
                {detail.banlist?.mode === 'unlimited' ? 'Base inicial livre. ' : ''}
                Cada limite soma Main, Extra e Side Deck, incluindo versões alternativas da mesma carta.
              </p>
            </div>
            <div className="tournament-banlist-header-actions">
              <span className="tournament-banlist-total">
                {banlistEntries.length} carta(s) restrita(s)
              </span>
              <button
                type="button"
                className="tournament-banlist-toggle"
                aria-expanded={!banlistCollapsed}
                aria-controls="tournament-banlist-content"
                onClick={() => setBanlistCollapsed((prev) => !prev)}
              >
                {banlistCollapsed ? '▾ Ver banlist completa' : '▴ Minimizar banlist'}
              </button>
            </div>
          </div>

          {!banlistCollapsed ? (
            <div id="tournament-banlist-content" className="tournament-banlist-content">
              <div
                className="tournament-banlist-summary"
                aria-label="Quantidade de cartas por restrição"
              >
                <span className="banlist-forbidden">
                  <img className="banlist-summary-icon" src={BANLIST_SYMBOLS.forbidden} alt="" />{' '}
                  <strong>{banlistCounts.forbidden}</strong> Proibidas
                </span>
                <span className="banlist-limited">
                  <img className="banlist-summary-icon" src={BANLIST_SYMBOLS.limited} alt="" />{' '}
                  <strong>{banlistCounts.limited}</strong> Limitadas
                </span>
                <span className="banlist-semi-limited">
                  <img
                    className="banlist-summary-icon"
                    src={BANLIST_SYMBOLS['semi-limited']}
                    alt=""
                  />{' '}
                  <strong>{banlistCounts['semi-limited']}</strong> Semi-limitadas
                </span>
              </div>

              <div className="tournament-banlist-controls">
                <label className="tournament-banlist-search-label" htmlFor="tournament-banlist-search">
                  Pesquisar carta
                  <input
                    id="tournament-banlist-search"
                    type="search"
                    placeholder="Nome ou ID da carta..."
                    autoComplete="off"
                    value={banlistSearch}
                    onChange={(e) => setBanlistSearch(e.target.value)}
                  />
                </label>
                <div
                  className="tournament-banlist-filters"
                  role="group"
                  aria-label="Filtrar restrições da banlist"
                >
                  {(
                    [
                      ['all', 'Todas'],
                      ['forbidden', 'Proibidas'],
                      ['limited', 'Limitadas'],
                      ['semi-limited', 'Semi-limitadas'],
                    ] as const
                  ).map(([status, label]) => (
                    <button
                      key={status}
                      type="button"
                      className={`tournament-banlist-filter ${banlistFilter === status ? 'active' : ''}`}
                      aria-pressed={banlistFilter === status}
                      onClick={() => setBanlistFilter(status)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tournament-banlist-results-count" aria-live="polite">
                {banlistLoadError
                  ? 'Lista temporariamente indisponível'
                  : `${filteredBanlist.length} carta(s) encontrada(s)`}
              </div>

              <div className="tournament-banlist-results">
                {banlistLoadError ? (
                  <p className="tournament-banlist-empty">
                    Não foi possível carregar a banlist global. Atualize a área de torneios para
                    tentar novamente.
                  </p>
                ) : filteredBanlist.length === 0 ? (
                  <p className="tournament-banlist-empty">
                    {banlistEntries.length > 0
                      ? 'Nenhuma carta corresponde à sua pesquisa ou filtro.'
                      : 'Nenhuma carta restrita. Todas as cartas habilitadas seguem o limite padrão de 3 cópias.'}
                  </p>
                ) : (
                  filteredBanlist.map((entry) => {
                    const small = tournamentCardImage(entry.cardId);
                    const large = tournamentCardImage(entry.cardId, true);
                    return (
                      <article
                        key={`${entry.cardId}-${entry.name}`}
                        className="tournament-banlist-entry tournament-banlist-deck-card"
                      >
                        <div className="tournament-banlist-card-art">
                          {small && large ? (
                            <a
                              className="tournament-banlist-art-link"
                              href={large}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Ampliar imagem de ${entry.name}`}
                            >
                              <img
                                className="tournament-banlist-card-image"
                                src={small}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                              />
                            </a>
                          ) : (
                            <span className="tournament-banlist-art-link image-unavailable">✧</span>
                          )}
                          <span
                            className={`tournament-banlist-deck-limit status-${entry.status}`}
                            title={`${BANLIST_LABELS[entry.status]}: ${entry.maxCopies} cópias`}
                          >
                            <img
                              src={BANLIST_SYMBOLS[entry.status]}
                              alt=""
                              width={28}
                              height={28}
                              loading="lazy"
                            />
                          </span>
                        </div>
                        <div className="tournament-banlist-entry-info">
                          <strong title={entry.name}>{entry.name}</strong>
                          <small>
                            {BANLIST_LABELS[entry.status]} · {entry.maxCopies}{' '}
                            {entry.maxCopies === 1 ? 'cópia' : 'cópias'}
                          </small>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              <div className="tournament-banlist-footer">
                <span>Cartas não listadas: Livres, até 3 cópias por identidade.</span>
                <button type="button" className="btn btn-outline btn-small" onClick={onOpenDecks}>
                  Abrir Deck Lab
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {t.status === 'scheduled' ? (
          <section className="tournament-signup-panel">
            <strong>
              {registered ? 'Sua inscrição está confirmada.' : patentBlocked ? 'Inscrição indisponível para sua patente.' : 'Inscreva-se neste torneio.'}
            </strong>
            <p>
              Selecione o deck que será usado durante todo o torneio.
              {registered && checkedIn
                ? ' Trocar o deck antes do início exige refazer o check-in.'
                : ''}
            </p>
            {requiredPatent && <p className="tournament-checkin-notice" role={patentBlocked ? 'status' : undefined}><img src={requiredPatent.image} alt="" width={28} height={28} style={{display:'inline-block',verticalAlign:'middle',marginRight:6}}/> Patente exigida: <strong>{requiredPatent.name}</strong>{t.viewerPatent ? ` · Sua patente: ${t.viewerPatent}` : ''}.{patentBlocked ? ' Apenas jogadores da patente exigida podem se inscrever.' : ''}</p>}
            <p className="tournament-checkin-notice">Taxa de inscrição: <strong>{entryFeeLabel(t.entryFee)}</strong>{Boolean(t.entryFee?.amount) && (registered ? ' · Taxa já paga. Cancelamento antes do início devolve o valor.' : ' · Cobrada na confirmação. Cancelamento antes do início ou do evento devolve o valor.')}</p>
            <p className="tournament-checkin-notice">{checkinText}</p>

            <div className="tournament-signup-controls">
              <label htmlFor="tournament-deck-select">
                Deck registrado
                <select
                  id="tournament-deck-select"
                  className="form-control"
                  value={selectedDeckId}
                  onChange={(e) => onSelectDeckId(e.target.value)}
                >
                  {decks.length === 0 ? (
                    <option value="">Nenhum deck disponível</option>
                  ) : (
                    <>
                      {!selectedDeckId ? (
                        <option value="">Escolha o deck para inscrição…</option>
                      ) : null}
                      {decks.map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          {d.name} ({d.mainCount} Main){d.isActive ? ' · Ativo' : ''}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </label>

              <div className="tournament-signup-buttons">
                {registered && t.checkinRequired && !checkedIn && t.checkinOpen ? (
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={isCheckingIn}
                    onClick={onCheckIn}
                  >
                    {isCheckingIn ? 'Confirmando…' : '✓ Fazer check-in'}
                  </button>
                ) : null}

                {registered ? (
                  <>
                    <button
                      className="btn btn-outline"
                      type="button"
                      disabled={
                        !selectedDeckId ||
                        isUpdatingDeck ||
                        isLoadingDeckDetail ||
                        deckInvalid ||
                        deckUnchanged
                      }
                      onClick={onSaveDeck}
                    >
                      {isUpdatingDeck ? 'Salvando…' : 'Salvar deck'}
                    </button>
                    <button
                      className="btn btn-quiet"
                      type="button"
                      disabled={isUnregistering}
                      onClick={async () => {
                        if (await confirmDialog(t.entryFee?.amount ? 'Cancelar inscrição e receber o reembolso da taxa?' : 'Cancelar sua inscrição neste torneio?')) {
                          onUnregister();
                        }
                      }}
                    >
                      {isUnregistering ? 'Cancelando…' : 'Cancelar inscrição'}
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={
                      patentBlocked || !selectedDeckId || isRegistering || isLoadingDeckDetail || deckInvalid
                    }
                    onClick={async () => { if (!t.entryFee?.amount || await confirmDialog(`Confirmar inscrição por ${entryFeeLabel(t.entryFee)}?`)) onRegister(); }}
                  >
                    {isRegistering ? 'Inscrevendo…' : t.entryFee?.amount ? `Inscrever-se · ${entryFeeLabel(t.entryFee)}` : 'Confirmar inscrição'}
                  </button>
                )}
              </div>
            </div>

            {selectedDeckNum > 0 ? (
              <div className="mt-3" aria-live="polite">
                {isLoadingDeckDetail && !selectedDeckDetail ? (
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Validando cartas do deck contra a banlist e o pool do torneio…
                  </p>
                ) : deckValidation?.valid ? (
                  <p className="text-xs font-semibold text-emerald-300">
                    ✓ Deck validado contra a banlist do torneio ({deckValidation.mainCount} Main
                    {deckValidation.extraCount ? ` · ${deckValidation.extraCount} Extra` : ''}
                    {deckValidation.sideCount ? ` · ${deckValidation.sideCount} Side` : ''}).
                  </p>
                ) : deckValidation && !deckValidation.valid ? (
                  <div className="rounded-lg border border-red-400/40 bg-red-950/40 p-3 text-xs text-red-100">
                    <strong className="block text-red-200">
                      ⚠ Este deck não atende às regras deste torneio:
                    </strong>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {deckValidation.issues.map((issue, idx) => (
                        <li key={`${issue.code}-${issue.cardId ?? idx}`}>{issue.message}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn btn-outline btn-small mt-2"
                      onClick={onOpenDecks}
                    >
                      Ajustar deck no Deck Lab →
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {t.status === 'scheduled' && bracketBoard}

        {detail.prizes.length > 0 ? (
          <section className="tournament-detail-prizes">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">RECOMPENSAS DO PÓDIO</div>
                <h3>Troféus, cartas exclusivas e recompensas</h3>
              </div>
            </div>
            <div className="tournament-detail-prize-grid">
              {detail.prizes.map((prize) => (
                <article
                  key={prize.placement}
                  className={`tournament-detail-prize tournament-detail-prize--${prize.placement}`}
                >
                  <span>{prize.placement}º LUGAR</span>
                  <div className="tournament-prize-trophy">
                    <img
                      src={trophyImageFor(prize.placement, detail.prizes)}
                      alt={trophyNameFor(prize.placement)}
                      loading="lazy"
                      decoding="async"
                    />
                    <strong>{trophyNameFor(prize.placement)}</strong>
                  </div>
                  <div className="tournament-prize-card">
                    <div className="tournament-prize-card-art">
                      {prize.cardImage ? (
                        <img
                          src={prize.cardImage}
                          alt={`Carta premiada ${prize.cardName || ''}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="tournament-prize-placeholder">✦</div>
                      )}
                    </div>
                    <strong>{prize.cardName || 'Carta exclusiva'}</strong>
                    <em>Carta exclusiva de torneio</em>
                  </div>
                  <small>
                    {formatNumber(prize.coins)} Ouro · {formatNumber(prize.chips)} chips
                    {Number(prize.diamonds || 0) > 0
                      ? ` · ${formatNumber(prize.diamonds)} Diamantes`
                      : ''}
                    {prize.cosmeticKey ? ` · Cosmético: ${prize.cosmeticKey.replaceAll('_', ' ')}` : ''}
                  </small>
                  {prize.rewardedUserId ? (
                    <small className="tournament-prize-paid">✓ Premiação entregue</small>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ) : null}

        <section className="tournament-participants-section" id="tournament-participants-section">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">LISTA DE JOGADORES</div>
              <h3>Participantes ({detail.participants.length})</h3>
            </div>
            <span className="tournament-live-counter">{liveCount} AO VIVO</span>
          </div>
          <ul className="tournament-participant-list">
            {detail.participants.length === 0 ? (
              <li className="tournament-participant-empty">Ainda não há inscritos.</li>
            ) : (
              detail.participants.map((player) => (
                <li key={player.id}>
                  <span className="participant-seed">{player.seed ? `#${player.seed}` : '—'}</span>
                  <span className="participant-name">{<PlayerName name={player.username} userId={player.id}/>}</span>
                  <span className={`participant-status ${player.status}`}>
                    {player.status === 'registered' && t.checkinRequired && player.checkedIn
                      ? 'Confirmado ✓'
                      : PARTICIPANT_STATUS_LABELS[player.status] || player.status}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </section>
  );
}
