import { useEffect, useRef } from 'react';
import { DuelMusicToggle } from '@/features/duel/components/DuelMusicToggle';
import { DuelPresenceOpponent } from '@/features/duel/components/presence/DuelPresenceOpponent';
import { presenceModeLabel } from '@/features/duel/components/presence/presenceLabels';
import type { DuelPresence } from '@/features/duel/types/duel.types';

interface DuelPresenceCardProps {
  presence: DuelPresence;
  secondsLeft: number | null;
  onEnter: () => void;
  onMinimize: () => void;
}

/** Janela central: aviso de jokenpô/duelo em andamento. Não fecha, só minimiza. */
export function DuelPresenceCard({ presence, secondsLeft, onEnter, onMinimize }: DuelPresenceCardProps) {
  const enterRef = useRef<HTMLButtonElement>(null);
  const isJanken = presence.status === 'janken';

  useEffect(() => {
    enterRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMinimize();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onMinimize]);

  return (
    <div className="md-presence-backdrop">
      <section
        className={`md-presence-card${isJanken ? ' is-janken' : ' is-active'}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="md-presence-title"
        aria-describedby="md-presence-desc"
      >
        <div className="md-presence-sigil" aria-hidden="true">✦</div>
        <header className="md-presence-head">
          <span className="md-presence-kicker">
            <span className="status-dot online" /> {isJanken ? 'ADVERSÁRIO ENCONTRADO' : 'DUELO EM ANDAMENTO'}
          </span>
          <DuelMusicToggle className="md-presence-music" />
        </header>

        <h2 id="md-presence-title">
          {isJanken ? (
            <>O prelúdio <span>começou.</span></>
          ) : (
            <>Sua arena <span>aguarda.</span></>
          )}
        </h2>
        <span className="md-presence-mode">{presenceModeLabel(presence)}</span>

        <DuelPresenceOpponent opponent={presence.opponent} />

        <p id="md-presence-desc" className="md-presence-desc" aria-live="polite">
          {isJanken
            ? secondsLeft != null
              ? <>O jokenpô termina em <strong>{secondsLeft}s</strong>. Sem escolha, o servidor decide por você.</>
              : 'Entre para escolher pedra, papel ou tesoura.'
            : 'O relógio do turno continua correndo enquanto você está fora da arena.'}
        </p>

        <div className="md-presence-actions">
          <button ref={enterRef} type="button" className="md-presence-enter" onClick={onEnter}>
            Entrar no duelo
          </button>
          <button type="button" className="md-presence-minimize" onClick={onMinimize}>
            Minimizar
          </button>
        </div>
      </section>
    </div>
  );
}
