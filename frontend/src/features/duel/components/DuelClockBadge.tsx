import { useDuelPresenceCountdown } from '@/features/duel/hooks/useDuelPresenceCountdown';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { Badge } from '@/components/ui/badge';

/**
 * Componente isolado para o cronômetro de turno/resposta.
 * Usa o prazo e o horário do servidor recebidos no snapshot, sem depender do relógio local absoluto.
 */
export function DuelClockBadge() {
  const clock = useDuelStore((s) => s.duelState?.duelClock);
  const offset = useDuelStore((s) => s.duelClockOffset);
  const secondsLeft = useDuelPresenceCountdown(clock?.deadlineAt, offset);

  if (!clock || secondsLeft === null) return null;

  const urgent = secondsLeft <= 15;

  return (
    <Badge
      variant={urgent ? 'destructive' : 'cyan'}
      className="md-duel-clock font-mono text-xs"
      data-urgent={urgent ? 'true' : undefined}
      data-mode={clock.mode}
    >
      <DuelIcon src={DUEL_ARENA_ICONS.clock} className="md-clock-icon" />
      {clock.mode === 'response' ? 'Resp: ' : ''}
      {secondsLeft}s
    </Badge>
  );
}
