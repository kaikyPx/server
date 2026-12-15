import { PlayerName, usePlayerLabel, formatDuelSystemText } from '@/components/shared/player-name/PlayerName';
import { useEffect, useState } from 'react';
import {useQuery} from '@tanstack/react-query';
import {apiClient} from '@/lib/api';
import { useNavigate } from 'react-router';
import { tierForRating } from '@/lib/rankTiers';
import { useSession } from '@/features/auth/hooks/useSession';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { usePlayerAppearance } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { DuelDeckboxArt } from './DuelDeckboxArt';
import { isExodiaWin } from '../utils/resultCondition';

import { EXODIA_PIECES } from '../utils/terminalPresentation';
import '../styles/exodia-assembly.css';

export { isExodiaWin } from '../utils/resultCondition';

export function DuelResultCeremony() {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const duelState = useDuelStore((s) => s.duelState);
  const resetToLobby = useDuelStore((s) => s.resetToLobby);
  const [exodiaDismissedForId, setExodiaDismissedForId] = useState<number | null>(null);
  const [countdown, setCountdown] = useState(10);

  const duelId = Number(duelState?.duelId ?? 0);
  const botReceiptId=duelState?.resultReward?.receiptId;
  const pantheonResult = useQuery({queryKey:['pantheon','duel',duelId,botReceiptId,user?.id],queryFn:()=>apiClient.get<{result:{title:string;delta:number}|null}>(botReceiptId?`/api/pantheon/bot/${encodeURIComponent(botReceiptId)}`:`/api/pantheon/duel/${duelId}`,{silentError:true}),enabled:duelId>0&&!!duelState?.resultReward?.applied&&!duelState?.aiPractice&&(!duelState?.aiRanked||!!botReceiptId),retry:false,staleTime:60000});
  const showExodiaOverlay = Boolean(duelState && isExodiaWin(duelState) && exodiaDismissedForId !== duelId);

  useEffect(() => {
    if (!showExodiaOverlay || !duelId) return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setExodiaDismissedForId(duelId), reducedMotion ? 4200 : 9000);
    return () => window.clearTimeout(timer);
  }, [showExodiaOverlay, duelId]);

  useEffect(() => {
    if (showExodiaOverlay) return;
    setCountdown(10);
    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          resetToLobby();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [duelState?.duelId, resetToLobby, showExodiaOverlay]);

  // A aparência já veio do estado público do duelo (semeada pelo tabuleiro): sem requisição nova.
  const resultPlayers = Object.values(duelState?.players ?? {});
  const meLook = usePlayerAppearance(resultPlayers.find((p) => p.isMe)?.id);
  const rivalLook = usePlayerAppearance(resultPlayers.find((p) => !p.isMe)?.id);

  const ownResult=resultPlayers.find(p=>p.isMe);
  const rivalResult=resultPlayers.find(p=>!p.isMe);
  const ownLabel=usePlayerLabel(ownResult?.username || '',ownResult?.id);
  const rivalLabel=usePlayerLabel(rivalResult?.username || '',rivalResult?.id);
  if (!duelState) return null;

  if (showExodiaOverlay) {
    const revealed = Array.isArray(duelState.exodiaReveal) ? duelState.exodiaReveal : [];
    const cardsById = new Map(revealed.map((card) => [Number(card.id), card]));
    const winner =
      duelState.players[String(duelState.winnerId)] ??
      Object.values(duelState.players).find((p) => Number(p.id) === Number(duelState.winnerId));
    return (
      <div
        id="exodia-win-overlay"
        className="exodia-win-overlay is-active md-exodia-assembly"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exodia-win-title"
        aria-describedby="exodia-win-subtitle"
        aria-live="assertive"
      >
        <section className="exodia-win-panel">
          <span className="exodia-win-kicker">CONDIÇÃO DE VITÓRIA ESPECIAL</span>
          <div id="exodia-pieces-stage" className="md-exodia-stage" aria-label="As cinco peças de Exodia se juntam">
            {EXODIA_PIECES.map((piece, index) => {
              const card = cardsById.get(piece.id);
              const fallback = `/api/deck-share-art/${piece.id}`;
              return (
                <figure key={piece.id} className={`md-exodia-card md-exodia-card--${piece.slot}`} data-piece={piece.slot} data-card-id={piece.id} data-step={index + 1} title={piece.label}>
                  <div className="md-exodia-fallback" aria-hidden="true">✦<small>{piece.label}</small></div>
                  <img src={card?.imageUrl || fallback} alt={piece.label} draggable={false} referrerPolicy="no-referrer"
                    onError={event => {
                      const img = event.currentTarget;
                      if (img.getAttribute('src') !== fallback) img.src = fallback;
                      else img.hidden = true;
                    }} />
                </figure>
              );
            })}
          </div>
          <div className="md-exodia-copy">
            <h2 id="exodia-win-title">EXODIA</h2>
            <p id="exodia-win-subtitle">AS CINCO PEÇAS SE UNIRAM</p>
            <p id="exodia-win-winner" className="exodia-win-winner">
              {<PlayerName name={winner?.username || 'O duelista vencedor'} userId={winner?.id}/>} reuniu as cinco peças e venceu o duelo!
            </p>
            <button
              type="button"
              id="exodia-win-continue"
              className="exodia-win-continue"
              onClick={() => setExodiaDismissedForId(duelId)}
            >
              CONTINUAR
            </button>
          </div>
        </section>
      </div>
    );
  }

  const players = Object.values(duelState.players);
  const me = players.find((p) => p.isMe);
  const opponent = players.find((p) => !p.isMe);
  const won = Boolean(me && Number(duelState.winnerId) === Number(me.id));
  const ratingChange = duelState.resultReward?.ratingChange ?? duelState.ratingChange ?? null;
  const tier = tierForRating(duelState.ratingAfter ?? user?.rating ?? 0);

  return (
    <div
      className={`duel-result-backdrop ${won ? 'is-victory' : 'is-defeat'}`}
      id="duel-result-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duel-result-title"
      aria-describedby="duel-result-opponent"
    >
      <section className="duel-result-panel">
        <button
          type="button"
          className="duel-result-close"
          id="duel-result-close"
          aria-label="Fechar painel de resultado"
          onClick={resetToLobby}
        >
          ×
        </button>

        <div className="duel-result-emblem" aria-hidden="true">
          <span>✦</span>
        </div>
        <span className="duel-result-kicker" id="duel-result-kicker">
          {duelState.aiPractice ? 'TREINO CONTRA IA — SEM PREMIAÇÃO' : duelState.aiRanked ? 'RANQUEADA CONTRA IA' : 'RECOMPENSAS DA ARENA'}
        </span>
        <h2 id="duel-result-title">{(duelState.aiPractice || duelState.aiRanked) && duelState.winnerId == null ? (duelState.winCondition === 'ENGINE_ABORT' ? 'Treino interrompido' : 'Empate') : won ? 'Vitória!' : 'Derrota'}</h2>
        <p className="duel-result-opponent" id="duel-result-opponent">
          {formatDuelSystemText(duelState.finishReason || 'Resultado da partida',[{username:ownResult?.username || '',label:ownLabel},{username:rivalResult?.username || '',label:rivalLabel}])}
        </p>

        <div className="duel-result-matchup" aria-label="Jogadores e deckboxes da partida">
          <article className="duel-result-duelist duel-result-duelist-me">
            <div className="duel-result-duelist-visual">
              <div className="duel-result-duelist-avatar" id="duel-result-me-avatar">
                <span className="md-avatar-portrait" data-md-frame={meLook?.frame_key || undefined}>
                  {me?.avatarUrl ? (
                    <img className="avatar-image" src={me.avatarUrl} alt={me.username} />
                  ) : (
                    (me?.username || 'D').slice(0, 1).toUpperCase()
                  )}
                </span>
              </div>
              <div className="duel-result-duelist-deckbox">
                <DuelDeckboxArt deckboxKey={me?.cosmetics?.deckbox_key} fallbackId="duel-result-me-deckbox-default" />
              </div>
            </div>
            <strong id="duel-result-me-name">
              <span data-md-cosmetic-color={meLook?.nickname_color || undefined}>{<PlayerName name={me?.username || 'Duelista'} userId={me?.id}/>}</span>
            </strong>
            <small id="duel-result-me-status">{(duelState.aiPractice || duelState.aiRanked) && duelState.winnerId == null ? 'SEM VENCEDOR' : won ? 'VENCEDOR' : 'DERROTADO'}</small>
          </article>

          <span className="duel-result-versus" aria-hidden="true">
            VS
          </span>

          <article className="duel-result-duelist duel-result-duelist-rival">
            <div className="duel-result-duelist-visual">
              <div className="duel-result-duelist-avatar" id="duel-result-opponent-avatar">
                <span className="md-avatar-portrait" data-md-frame={rivalLook?.frame_key || undefined}>
                  {opponent?.avatarUrl ? (
                    <img className="avatar-image" src={opponent.avatarUrl} alt={opponent.username} />
                  ) : (
                    (opponent?.username || 'A').slice(0, 1).toUpperCase()
                  )}
                </span>
              </div>
              <div className="duel-result-duelist-deckbox">
                <DuelDeckboxArt deckboxKey={opponent?.cosmetics?.deckbox_key} fallbackId="duel-result-opponent-deckbox-default" />
              </div>
            </div>
            <strong id="duel-result-opponent-name">
              <span data-md-cosmetic-color={rivalLook?.nickname_color || undefined}>
                {<PlayerName name={opponent?.username || 'Adversário'} userId={opponent?.id}/>}
              </span>
            </strong>
            <small id="duel-result-opponent-status">{(duelState.aiPractice || duelState.aiRanked) && duelState.winnerId == null ? 'SEM VENCEDOR' : won ? 'DERROTADO' : 'VENCEDOR'}</small>
          </article>
        </div>

        <div className="duel-result-divider" aria-hidden="true">
          <span>✧</span>
        </div>

        <div className="duel-result-rewards">
          <article className="duel-result-reward-card duel-result-rank-card">
            <span className="duel-result-reward-icon" aria-hidden="true">
              ♛
            </span>
            <small>PONTOS DE RANK</small>
            <strong id="duel-result-rank-value">
              {ratingChange != null ? `${ratingChange > 0 ? '+' : ''}${ratingChange} pts` : '0 pts'}
            </strong>
            <p id="duel-result-rank-note">{duelState.aiPractice ? 'Sem pontos no treino' : duelState.resultPersistenceError ? 'Registro pendente' : duelState.aiRanked && !duelState.resultReward ? 'Sem pontos nesta partida' : 'Rating atualizado'}</p>
          </article>

          <article className="duel-result-reward-card duel-result-patent-card" id="duel-result-patent-card">
            <img
              id="duel-result-patent-emblem"
              className="duel-result-reward-icon rank-emblem rank-emblem--large"
              src={tier.image}
              alt={`Emblema da patente ${tier.name}`}
              loading="lazy"
              decoding="async"
            />
            <small>PATENTE ATUAL</small>
            <strong id="duel-result-patent-value">{tier.name}</strong>
            <p id="duel-result-patent-note">Patente atual</p>
          </article>

          <article className="duel-result-reward-card duel-result-coins-card">
            <img
              className="duel-result-reward-icon currency-icon"
              src="/assets/game-icons/ouro.webp"
              alt=""
              aria-hidden="true"
            />
            <small>OURO RECEBIDO</small>
            <strong id="duel-result-coins-value">
              +{Number(duelState.resultReward?.coinsEarned ?? 0).toLocaleString('pt-BR')} ◈
            </strong>
            <p id="duel-result-coins-note">{duelState.aiPractice ? 'Sem ouro no treino' : duelState.resultPersistenceError ? 'Crédito pendente' : duelState.aiRanked && !duelState.resultReward ? 'Sem ouro nesta partida' : 'Saldo atualizado'}</p>
          </article>
        </div>

        {pantheonResult.data?.result&&<p className="duel-result-opponent"><strong>Reino dos Duelistas: {pantheonResult.data.result.delta>0?`+${pantheonResult.data.result.delta}`:pantheonResult.data.result.delta<0?`−${Math.abs(pantheonResult.data.result.delta)}`:'0'} {Math.abs(pantheonResult.data.result.delta)===1?'ponto':'pontos'}{pantheonResult.data.result.delta<0?' (mín. 0)':''}</strong> · {pantheonResult.data.result.title}</p>}
        <div className="duel-result-return" role="status" aria-live="off">
          <span id="duel-result-return-label">Voltando à aba Duelos em {countdown}s</span>
          <span className="duel-result-return-bar" aria-hidden="true">
            <span id="duel-result-return-track" />
          </span>
        </div>

        <div className="duel-result-actions">
          <button
            type="button"
            className="duel-result-primary"
            id="duel-result-continue"
            onClick={resetToLobby}
          >
            VOLTAR A DUELOS AGORA
          </button>
          <button
            type="button"
            className="duel-result-secondary"
            id="duel-result-ranking"
            onClick={() => {
              resetToLobby();
              navigate('/ranking');
            }}
          >
            VER CLASSIFICAÇÃO
          </button>
        </div>
      </section>
    </div>
  );
}
