import { DuelMusicToggle } from '@/features/duel/components/DuelMusicToggle';
import { DuelPresenceOpponent } from '@/features/duel/components/presence/DuelPresenceOpponent';
import type { DuelPresence } from '@/features/duel/types/duel.types';

interface DuelPresencePillProps {
  presence: DuelPresence;
  secondsLeft: number | null;
  onEnter: () => void;
  onExpand: () => void;
}

/** Selo flutuante do overlay minimizado: continua visível até o duelo acabar. */
export function DuelPresencePill({ presence, secondsLeft, onEnter, onExpand }: DuelPresencePillProps) {
  const isJanken = presence.status === 'janken';
  const status = isJanken
    ? secondsLeft != null ? `Jokenpô · ${secondsLeft}s` : 'Jokenpô'
    : 'Duelo em andamento';

  return (
    <aside className={`md-presence-pill${isJanken ? ' is-janken' : ' is-active'}`} aria-label="Duelo em andamento">
      <button type="button" className="md-presence-pill-body" onClick={onExpand} aria-label="Abrir aviso do duelo">
        <DuelPresenceOpponent opponent={presence.opponent} compact />
        <span className="md-presence-pill-status" aria-live="polite">
          <span className="status-dot online" /> {status}
        </span>
      </button>
      <DuelMusicToggle className="md-presence-pill-music" />
      <button type="button" className="md-presence-pill-enter" onClick={onEnter}>
        Entrar
      </button>
    </aside>
  );
}
