import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronRight, Crown, History, Layers, Pencil, Play, RotateCcw, Shield, Swords, Trophy, X } from 'lucide-react';
import { MagicCircle } from './MagicCircle';
import './duel-lobby-aaa.css';
import './duel-lobby-v2.css';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { tierForRating } from '@/lib/rankTiers';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { connectSocket } from '@/lib/socket';
import { useSession } from '@/features/auth/hooks/useSession';
import { fetchMyDecks } from '@/features/decks/services/decks.service';
import { pickDefaultDeck } from '@/features/decks/utils/deckReadiness';
import { fetchDuelHistory } from '@/features/duel/services/duel.service';
import type { DuelHistoryEntry } from '@/features/duel/types/duel.types';
import { fetchSeasonRanking } from '@/features/ranking/services/ranking.service';
import { useDuelStore } from '@/features/duel/store/duel.store';

interface DuelLobbyViewProps {
  onFindMatch: (deckId: number, ranked: boolean) => void;
  onCancelMatch: () => void;
}

export function DuelLobbyView({ onFindMatch, onCancelMatch }: DuelLobbyViewProps) {
  const phase = useDuelStore(s => s.phase);
  const searchMessage = useDuelStore(s => s.searchMessage);
  const rankedBotAvailable = useDuelStore(s => s.rankedBotAvailable);
  return <DuelLobbyContent onFindMatch={onFindMatch} onCancelMatch={onCancelMatch} searching={phase === 'searching'} searchMessage={searchMessage} rankedBotAvailable={rankedBotAvailable}/>;
}

export function DuelLobbyContent({onFindMatch,onCancelMatch,searching,searchMessage,rankedBotAvailable,demoHistory,initialSearchMode}: DuelLobbyViewProps & {searching:boolean;searchMessage:string;rankedBotAvailable:boolean;demoHistory?:DuelHistoryEntry[];initialSearchMode?:'ranked'|'casual'}) {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const [deckChoice, setDeckChoice] = useState<string>('');
  const [searchMode, setSearchMode] = useState<'ranked' | 'casual' | null>(initialSearchMode ?? null);

  useEffect(() => {
    if (!searching) setSearchMode(null);
    else if (initialSearchMode && !searchMode) setSearchMode(initialSearchMode);
  }, [searching, initialSearchMode, searchMode]);

  const decksQuery = useQuery({
    queryKey: queryKeys.decks.mine,
    queryFn: fetchMyDecks,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  // Prefixo ['duel', 'lobby']: o fim de um duelo (useDuelArena) já invalida esta query.
  const historyQuery = useQuery({
    queryKey: ['duel', 'lobby', 'history'],
    queryFn: fetchDuelHistory,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const leadersQuery = useQuery({
    queryKey: ['ranking', 'active'],
    queryFn: () => fetchSeasonRanking(),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const decks = decksQuery.data?.data ?? [];
  const selectedDeckId =
    deckChoice && decks.some((d) => String(d.id) === deckChoice)
      ? deckChoice
      : String(pickDefaultDeck(decks)?.id ?? '');

  const rating = Number(user?.rating ?? 0);
  const tier = tierForRating(rating);
  const recentHistory = demoHistory ?? historyQuery.data?.history?.slice(0, 5) ?? [];
  const season = leadersQuery.data?.season;
  const selectedDeck = decks.find(d => String(d.id) === selectedDeckId);
  // O componente pode remontar quando a busca começa e perder o searchMode;
  // a mensagem do servidor ("...modo casual") mantém a faixa no card certo.
  const casualSearch = searchMode === 'casual' || /casual/i.test(searchMessage);
  const isSearchingRanked = searching && !casualSearch;
  const isSearchingCasual = searching && casualSearch;
  const pct = Math.max(0, Math.min(100, Math.round(tier.progress)));

  return (
    <div id="duel-lobby" className="da2" aria-label="Central de duelos">
      <header className="da2-banner">
        <Swords size={22} aria-hidden="true" />
        <h1>Arena dos Duelos</h1>
      </header>

      <div className="da2-topbar" id="duel-resume-banner">
        <span className="da2-topbar-left">
          <RotateCcw size={15} aria-hidden="true" />
          <span id="queue-message" role="status">
            {searching ? (searchMessage || 'Procurando adversário na arena…') : 'Arena pronta para pareamento. Escolha seu deck e o modo de jogo.'}
          </span>
        </span>
        <div className="da2-topbar-actions">
          {season?.title ? (
            <button type="button" className="da2-chip-btn" onClick={() => navigate('/ranking')}>
              <Trophy size={14} aria-hidden="true" /> {season.title}
            </button>
          ) : null}
          <button type="button" id="return-active-duel-btn" className="da2-chip-btn" onClick={() => connectSocket().emit('duel:rejoin')}>
            Retomar duelo ativo <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="da2-card-frame da2-ranked-frame">
        <article className="da2-card-inner da2-ranked" aria-labelledby="arena-duel-ranked-title">
          <div className="da2-ranked-top">
            <div className="da2-ranked-head-row">
              <Crown size={44} className="da2-crown" aria-hidden="true" />
              <div className="da2-ranked-head-text">
                <h2 id="arena-duel-ranked-title">DUELO RANQUEADO</h2>
                <p>Dispute pontos, suba no Ranking e conquiste sua classe!</p>
              </div>
            </div>
            <span className="da2-ranked-head-flare" aria-hidden="true" />
          </div>

          <div className="da2-rank">
            <img id="arena-duel-rank-emblem" src={tier.image} alt={`Emblema da patente ${tier.name}`} />
            <strong id="arena-duel-rank-name">{tier.name}</strong>
            <div className="da2-bar" role="progressbar" aria-label="Progresso até a próxima patente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <small>
              Pontos: <b id="arena-duel-rating">{rating.toLocaleString('pt-BR')}</b>
              {tier.next ? ` / ${tier.next.toLocaleString('pt-BR')}` : ' (Máximo)'}
            </small>
          </div>

          <div className="da2-center-col">
            <MagicCircle color="red" size={206} searching={isSearchingRanked} />
          </div>

          <div className="da2-action">
            <div className="da2-deck-box">
              <label htmlFor="duel-deck-select">Selecione seu Deck</label>
              <div className="da2-deck-row">
                {selectedDeck?.deckboxImageUrl ? (
                  <img className="da2-deck-icon" src={selectedDeck.deckboxImageUrl} alt="" loading="lazy" />
                ) : (
                  <span className="da2-deck-icon" aria-hidden="true"><Layers size={18} /></span>
                )}
                <select id="duel-deck-select" value={selectedDeckId} disabled={searching} onChange={e => setDeckChoice(e.target.value)}>
                  {decks.length === 0 ? (
                    <option value="">{decksQuery.isPending ? 'Carregando decks…' : decksQuery.isError ? 'Não foi possível carregar decks' : 'Nenhum deck disponível'}</option>
                  ) : (
                    decks.map(d => <option key={d.id} value={d.id}>{d.name} ({d.mainCount} Main / {d.extraCount} Extra)</option>)
                  )}
                </select>
                <button type="button" className="da2-deck-edit" title="Preparar meus decks" aria-label="Abrir Deckbuild" onClick={() => navigate('/decks')}>
                  <Pencil size={16} />
                </button>
              </div>
            </div>

            {isSearchingRanked ? (
              <SearchingStrip
                message={searchMessage}
                rankedBotAvailable={rankedBotAvailable}
                onCancelMatch={onCancelMatch}
              />
            ) : (
              <button
                type="button"
                id="find-match-btn"
                className="da2-btn-red"
                disabled={!selectedDeckId || searching}
                onClick={() => { setSearchMode('ranked'); onFindMatch(Number(selectedDeckId), true); }}
              >
                <Swords size={20} /> BUSCAR DUELO
              </button>
            )}
          </div>
        </article>
      </div>

      <div className="da2-casual-wrap">
        <div className="da2-card-frame da2-casual-frame">
          <article className="da2-card-inner da2-casual" aria-labelledby="arena-duel-casual-title">
            <div className="da2-casual-info">
              <Swords size={34} aria-hidden="true" />
              <div>
                <h2 id="arena-duel-casual-title">DUELO CASUAL</h2>
                <p>Duelo livre, sem impacto no Ranking!</p>
              </div>
            </div>

            <div className="da2-casual-portal-slot">
              <MagicCircle color="blue" size={118} searching={isSearchingCasual} />
            </div>

            <div className="da2-casual-right">
              {isSearchingCasual ? (
                <SearchingStrip
                  compact
                  message={searchMessage}
                  rankedBotAvailable={false}
                  onCancelMatch={onCancelMatch}
                />
              ) : (
                <button
                  type="button"
                  id="duel-casual-queue-btn"
                  className="da2-btn-blue"
                  disabled={!selectedDeckId || searching}
                  onClick={() => { setSearchMode('casual'); onFindMatch(Number(selectedDeckId), false); }}
                >
                  BUSCAR DUELO
                </button>
              )}
            </div>
          </article>
        </div>
      </div>

      <div className="da2-card-frame">
        <section className="da2-card-inner da2-history" aria-labelledby="arena-duel-history-title">
          <header className="da2-history-head">
            <h3 id="arena-duel-history-title"><History size={18} /> HISTÓRICO DE DUELOS</h3>
            <button type="button" className="da2-chip-btn" onClick={() => navigate('/perfil')}>
              Ver Completo <ChevronRight size={14} />
            </button>
          </header>
          <div id="arena-duel-recent-history" className="da2-history-grid" aria-live="polite">
            {!demoHistory && historyQuery.isPending ? (
              <p className="da2-empty">Sincronizando resultados…</p>
            ) : !demoHistory && historyQuery.isError ? (
              <p className="da2-empty">Não foi possível carregar o histórico.</p>
            ) : !recentHistory.length ? (
              <p className="da2-empty">Nenhuma partida finalizada ainda.</p>
            ) : (
              <>
                <div className="da2-grid-head" aria-hidden="true">
                  <span />
                  <span>Modo</span>
                  <span>Resultado</span>
                  <span>Pontos</span>
                  <span>Data / Hora</span>
                  <span />
                </div>
                {recentHistory.map(item => <DuelHistoryRow key={item.id} item={item} onView={() => navigate(item.opponentId ? `/perfil/${item.opponentId}` : '/perfil')} />)}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function seasonTimeLabel(endAt: string, now: number): string {
  const remaining = Date.parse(endAt) - now;
  if (!Number.isFinite(remaining)) return 'Prazo indisponível';
  if (remaining <= 0) return 'Prazo encerrado';
  if (remaining < 86400000) return 'Menos de 1 dia restante';
  const days = Math.ceil(remaining / 86400000);
  return days === 1 ? '1 dia restante' : `${days} dias restantes`;
}
/* Relógio com ponteiros correndo (equivalente animado ao GIF, sem arquivo binário) */
function RunningClock() {
  return (
    <svg className="da2-timer-clock" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="da2-clock-face" cx="50" cy="50" r="44" />
      <circle className="da2-clock-ring" cx="50" cy="50" r="37" />
      {Array.from({ length: 12 }, (_, i) => {
        const angle = (i * 30 * Math.PI) / 180;
        const inner = i % 3 === 0 ? 31 : 34;
        return (
          <line
            key={i}
            className="da2-clock-tick"
            x1={50 + Math.sin(angle) * inner}
            y1={50 - Math.cos(angle) * inner}
            x2={50 + Math.sin(angle) * 38}
            y2={50 - Math.cos(angle) * 38}
          />
        );
      })}
      <line className="da2-clock-hand da2-clock-hand--hour" x1="50" y1="50" x2="50" y2="30" />
      <line className="da2-clock-hand da2-clock-hand--minute" x1="50" y1="50" x2="50" y2="22" />
      <line className="da2-clock-hand da2-clock-hand--second" x1="50" y1="56" x2="50" y2="18" />
      <circle className="da2-clock-pin" cx="50" cy="50" r="4.5" />
    </svg>
  );
}

export function SearchingStrip({rankedBotAvailable,onCancelMatch,compact}: {message?:string;rankedBotAvailable:boolean;onCancelMatch:()=>void;compact?:boolean}) {
  const [elapsed,setElapsed] = useState(0);
  const [requestingBot,setRequestingBot] = useState(false);
  const [botError,setBotError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.max(0,Math.floor((Date.now()-start)/1000))),1000);
    return () => {mounted.current=false;clearInterval(timer);};
  },[]);
  const requestBot = () => {
    if (pending.current || !rankedBotAvailable || useDuelStore.getState().phase !== 'searching' || !useDuelStore.getState().rankedBotAvailable) return;
    pending.current=true;setRequestingBot(true);setBotError('');
    connectSocket().timeout(15000).emit('match:ranked-bot',{},(err:Error|null,res?:{ok?:boolean;error?:string})=>{
      pending.current=false;
      if(!mounted.current)return;
      setRequestingBot(false);
      if(err||!res?.ok)setBotError(res?.error||'Não foi possível solicitar o bot. Continue buscando.');
    });
  };
  const h = String(Math.floor(elapsed/3600)).padStart(2,'0');
  const m = String(Math.floor((elapsed%3600)/60)).padStart(2,'0');
  const s = String(elapsed%60).padStart(2,'0');
  const time = `${h}:${m}:${s}`;
  return (
    <div className={`da2-search-status${compact ? ' da2-search-status--casual' : ''}`} aria-label="Busca de adversário">
      <strong>BUSCANDO<br />OPONENTE...</strong>
      <span className="da2-search-flare" aria-hidden="true" />
      <div className="da2-timer">
        <RunningClock />
        <span>{time}</span>
      </div>
      {botError ? <small className="da2-error" role="alert">{botError}</small> : null}
      {rankedBotAvailable && !compact ? (
        <>
          <button type="button" className="da2-btn-bot" disabled={requestingBot} onClick={requestBot}>
            <Bot size={18} /> {requestingBot ? 'PREPARANDO IA…' : 'JOGAR CONTRA BOT'}
          </button>
          <small className="da2-bot-hint">Vitória +10 pts / 200 ouro · Derrota −20 pts / 100 ouro</small>
        </>
      ) : null}
      <button type="button" id="cancel-match-btn" className={compact ? 'da2-btn-blue' : 'da2-btn-red'} onClick={onCancelMatch}>
        <X size={18} /> CANCELAR BUSCA
      </button>
    </div>
  );
}

const RESULT_LABELS = { win: 'VITÓRIA', loss:'DERROTA', draw:'EMPATE' } as const;
function formatHistoryDateTime(value: string | null): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.valueOf())) return 'Sem data';
  return `${date.toLocaleDateString('pt-BR')} - ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}
function DuelHistoryRow({item, onView}: {item:DuelHistoryEntry; onView: () => void}) {
  const result = item.result === 'win' || item.result === 'loss' ? item.result : 'draw';
  const points = Number(item.pointsChange);
  const hasPoints = item.ranked && item.pointsChange != null && Number.isFinite(points);
  const pointsText = hasPoints ? `${points>0?'+':''}${points}` : '—';
  return (
    <div className="da2-grid-row">
      <div className="da2-opp">
        <span className="da2-opp-av">{item.opponentAvatarUrl ? <img src={item.opponentAvatarUrl} alt="" loading="lazy" /> : <Swords size={15} />}</span>
        <strong>{item.isBot ? `${item.opponentName} · Bot` : <PlayerName name={item.opponentName || 'Duelista'} userId={item.opponentId} />}</strong>
      </div>
      <div>
        <span className={`da2-mode-badge ${item.ranked ? 'is-ranked' : 'is-casual'}`}>
          {item.ranked ? <Swords size={13} /> : <Shield size={13} />}
          {item.ranked ? 'Ranqueado' : 'Casual'}
        </span>
      </div>
      <div><span className={`da2-badge ${result}`}>{RESULT_LABELS[result]}</span></div>
      <div className={`da2-pts ${hasPoints ? (points > 0 ? 'pos' : points < 0 ? 'neg' : '') : ''}`}>{pointsText}</div>
      <div>{formatHistoryDateTime(item.finishedAt)}</div>
      <div>
        <button type="button" className="da2-play-btn" title="Ver detalhes" aria-label="Ver detalhes" onClick={onView}>
          <Play size={13} />
        </button>
      </div>
    </div>
  );
}
