import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { DuelDeckboxArt } from './DuelDeckboxArt';
import { useDuelPresenceCountdown } from '@/features/duel/hooks/useDuelPresenceCountdown';
import './jankenCountdown.css';
import { useHtmlClass } from '@/lib/legacyStyles';
import { tierForRating } from '@/lib/rankTiers';
import { useSession } from '@/features/auth/hooks/useSession';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { usePlayerAppearance } from '@/components/shared/cosmetics/cosmeticAppearance.store';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DuelMusicToggle } from '@/features/duel/components/DuelMusicToggle';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';

interface JankenViewProps {
  onChoose: (choice: 'rock' | 'paper' | 'scissors') => void;
  onChooseTurnOrder: (goFirst: boolean) => void;
  onCancel: () => void;
}

export function JankenView({ onChoose, onChooseTurnOrder, onCancel }: JankenViewProps) {
  // Marca o <html> enquanto o jokenpô está na tela (o CSS mobile usava html:has(#janken-view)).
  useHtmlClass('md-janken-mounted');
  const janken = useDuelStore((s) => s.janken);
  const clockOffset = useDuelStore((s) => s.jankenClockOffset);
  const secondsLeft = useDuelPresenceCountdown(janken?.firstPlayerId != null ? null : janken?.deadlineAt, clockOffset);
  const { data: user } = useSession();
  // Molduras e nomes usam a aparência global; a deckbox vem do deck escolhido no pareamento.
  const meLook = usePlayerAppearance(janken?.me?.id ?? user?.id);
  const rivalLook = usePlayerAppearance(janken?.opponent?.id);

  if (!janken) return null;

  const me = janken.me;
  const rival = janken.opponent;
  const myId = Number(me?.id ?? user?.id ?? 0);
  const myRating = Number(me?.rating ?? user?.rating ?? 0);
  const myTier = tierForRating(myRating);
  const rivalTier = tierForRating(Number(rival?.rating ?? 0));
  const decided = janken.firstPlayerId != null;
  const iWon = janken.winnerId != null && Number(janken.winnerId) === myId;
  const deciding = janken.winnerId != null && !decided;
  const canChooseTurnOrder = deciding && iWon;
  const myStatus = decided
    ? Number(janken.firstPlayerId) === myId ? 'COMEÇA' : 'SEGUNDO'
    : janken.winnerId != null ? (iWon ? 'VENCEDOR' : 'DERROTA')
      : janken.myChoiceSubmitted ? 'ESCOLHA FEITA' : 'ESCOLHA PENDENTE';
  const rivalStatus = decided
    ? Number(janken.firstPlayerId) === myId ? 'SEGUNDO' : 'COMEÇA'
    : janken.winnerId != null ? (iWon ? 'DERROTA' : 'VENCEDOR')
      : janken.opponentReady ? 'PRONTO' : 'AGUARDANDO';

  return (
    <section id="janken-view" className="janken-stage" aria-labelledby="janken-title">
      <div className="janken-backdrop-sigil" aria-hidden="true">
        ✦
      </div>

      <header className="janken-heading">
        <span className="janken-kicker">
          <span className="status-dot online" /> PRELÚDIO DO DUELO
        </span>
        <DuelMusicToggle className="janken-music-toggle" />
        <h2 id="janken-title">
          Duelo de <span>destinos.</span>
        </h2>
        <p>
          Pedra, papel ou tesoura. As escolhas ficam ocultas até os dois duelistas confirmarem.
        </p>
        <div className="janken-timebar md-janken-countdown">
          <strong id="janken-clock" role="timer" aria-live="off"
            className={secondsLeft !== null && secondsLeft <= 10 ? 'md-janken-clock-urgent' : undefined}>
            {decided ? '✓' : secondsLeft === null ? '—' : `${secondsLeft}s`}
          </strong>
          <span id="janken-clock-caption">
            {decided ? 'Ordem do duelo definida'
              : secondsLeft === 0 ? 'Tempo encerrado · aguardando servidor'
              : deciding ? 'Tempo para definir quem inicia o duelo'
              : janken.myChoiceSubmitted ? 'Aguardando a escolha do adversário'
              : 'Confirme sua jogada antes do tempo limite'}
          </span>
        </div>
      </header>

      <div className="janken-duelists">
        <article className="janken-player-card janken-player-self">
          <div className="janken-player-avatar" id="janken-me-avatar">
            <span className="md-avatar-portrait" data-md-frame={meLook?.frame_key || undefined}>
              {me?.avatarUrl || user?.avatarUrl ? (
                <img
                  className="avatar-image"
                  src={(me?.avatarUrl || user?.avatarUrl) ?? ''}
                  alt={me?.username || user?.username || 'Você'}
                />
              ) : (
                (me?.username || user?.username || 'D').slice(0, 1).toUpperCase()
              )}
            </span>
          </div>
          <div className="janken-player-deckbox" aria-label="Deckbox do seu deck">
            <DuelDeckboxArt deckboxKey={me?.deckboxKey} fallbackId="janken-me-deckbox-default" />
          </div>
          <img
            id="janken-me-rank-emblem"
            className="rank-emblem rank-emblem--janken"
            src={myTier.image}
            alt={`Emblema da patente ${myTier.name}`}
            loading="lazy"
            decoding="async"
          />
          <div className="janken-player-details">
            <span>SEU DUELISTA</span>
            <strong id="janken-me-name">
              <span data-md-cosmetic-color={meLook?.nickname_color || undefined}>
                {<PlayerName name={me?.username || user?.username || 'Você'} userId={me?.id || user?.id}/>}
              </span>
            </strong>
            <small id="janken-me-rating">
              PONTOS {myRating.toLocaleString('pt-BR')}
            </small>
          </div>
          <span className="janken-player-ready" id="janken-me-ready">
            {myStatus}
          </span>
        </article>

        <div className="janken-vs-seal">
          <span>VS</span>
          <small>JOKENPÔ</small>
        </div>

        <article className="janken-player-card janken-player-rival">
          <div className="janken-player-avatar" id="janken-opponent-avatar">
            <span className="md-avatar-portrait" data-md-frame={rivalLook?.frame_key || undefined}>
              {rival?.avatarUrl ? (
                <img className="avatar-image" src={rival.avatarUrl} alt={rival.username} />
              ) : (
                (rival?.username || 'O').slice(0, 1).toUpperCase()
              )}
            </span>
          </div>
          <div className="janken-player-deckbox" aria-label="Deckbox do adversário">
            <DuelDeckboxArt deckboxKey={rival?.deckboxKey} fallbackId="janken-opponent-deckbox-default" />
          </div>
          <img
            id="janken-opponent-rank-emblem"
            className="rank-emblem rank-emblem--janken"
            src={rivalTier.image}
            alt={`Emblema da patente ${rivalTier.name}`}
            loading="lazy"
            decoding="async"
          />
          <div className="janken-player-details">
            <span>DUELISTA RIVAL</span>
            <strong id="janken-opponent-name">
              <span data-md-cosmetic-color={rivalLook?.nickname_color || undefined}>
                {<PlayerName name={rival?.username || 'Oponente'} userId={rival?.id}/>}
              </span>
            </strong>
            <small id="janken-opponent-rating">
              {rival?.rating != null ? `PONTOS ${Number(rival.rating).toLocaleString('pt-BR')}` : 'ARENA ONLINE'}
            </small>
          </div>
          <span className="janken-player-ready" id="janken-opponent-ready">
            {rivalStatus}
          </span>
        </article>
      </div>

      <div className="janken-choice-panel">
        <div className="janken-choice-label">
          <span>FAÇA SUA ESCOLHA</span>
          <small>1 · ESCOLHA EM SEGREDO &nbsp; 2 · REVELEM JUNTOS</small>
        </div>

        {!deciding && !decided ? (
          <div id="janken-choice-buttons" className="janken-choice-buttons">
            <button
              type="button"
              className="janken-choice-button"
              data-janken-choice="rock"
              disabled={Boolean(janken.myChoiceSubmitted)}
              onClick={() => onChoose('rock')}
            >
              <span className="janken-choice-symbol" aria-hidden="true">
                <DuelIcon src={DUEL_ARENA_ICONS.rock} className="janken-choice-icon" />
              </span>
              <strong>Pedra</strong>
              <small>Quebra tesoura</small>
            </button>
            <button
              type="button"
              className="janken-choice-button"
              data-janken-choice="paper"
              disabled={Boolean(janken.myChoiceSubmitted)}
              onClick={() => onChoose('paper')}
            >
              <span className="janken-choice-symbol" aria-hidden="true">
                <DuelIcon src={DUEL_ARENA_ICONS.paper} className="janken-choice-icon" />
              </span>
              <strong>Papel</strong>
              <small>Cobre pedra</small>
            </button>
            <button
              type="button"
              className="janken-choice-button"
              data-janken-choice="scissors"
              disabled={Boolean(janken.myChoiceSubmitted)}
              onClick={() => onChoose('scissors')}
            >
              <span className="janken-choice-symbol" aria-hidden="true">
                <DuelIcon src={DUEL_ARENA_ICONS.scissors} className="janken-choice-icon" />
              </span>
              <strong>Tesoura</strong>
              <small>Corta papel</small>
            </button>
          </div>
        ) : canChooseTurnOrder ? (
          <div id="janken-turn-decision" className="janken-turn-decision" aria-live="polite">
            <strong id="janken-turn-decision-heading">VOCÊ VENCEU O JOKENPÔ!</strong>
            <p id="janken-turn-decision-description">Escolha quem terá o primeiro turno.</p>
            <div className="janken-turn-actions" id="janken-turn-actions">
              <button type="button" onClick={() => onChooseTurnOrder(true)}>
                ⚔ Começar o duelo
              </button>
              <button type="button" onClick={() => onChooseTurnOrder(false)}>
                ◈ Jogar em segundo
              </button>
            </div>
          </div>
        ) : null}

        <div id="janken-status" className="janken-status" role="status" aria-live="polite">
          {janken.message ||
            (janken.myChoiceSubmitted
              ? 'Escolha confirmada. Aguardando o oponente…'
              : 'Escolha um símbolo para definir a ordem do primeiro turno.')}
        </div>

        <button
          type="button"
          className="btn btn-outline janken-cancel-button"
          id="cancel-janken-btn"
          onClick={onCancel}
        >
          Sair da disputa
        </button>
      </div>

      <footer className="janken-footer">
        <span>✦</span> O vencedor do jokenpô escolhe começar ou jogar em segundo. Em caso de
        empate, vocês jogam novamente. <span>✦</span>
      </footer>
    </section>
  );
}
