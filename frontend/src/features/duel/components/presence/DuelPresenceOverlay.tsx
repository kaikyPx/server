import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { useDuelPresence } from '@/features/duel/hooks/useDuelPresence';
import { useDuelPreludeMusic } from '@/features/duel/hooks/useDuelPreludeMusic';
import { useDuelPresenceCountdown } from '@/features/duel/hooks/useDuelPresenceCountdown';
import { useDuelTabAlert } from '@/features/duel/hooks/useDuelTabAlert';
import { useDuelSystemNotification } from '@/features/duel/hooks/useDuelSystemNotification';
import { duelAudio } from '@/features/duel/utils/duelAudio';
import { DuelPresenceCard } from '@/features/duel/components/presence/DuelPresenceCard';
import { DuelPresencePill } from '@/features/duel/components/presence/DuelPresencePill';
import './duelPresence.css';

const DUEL_PATH = '/duelo';

/**
 * Aviso global de jokenpô/duelo em andamento na conta, fora de /duelo.
 * Minimizar vira um selo flutuante; uma nova disputa (ou o início do duelo) reabre.
 */
export function DuelPresenceOverlay() {
  useDuelPresence(true);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const presence = useDuelStore((s) => s.presence);
  const clockOffset = useDuelStore((s) => s.presenceClockOffset);
  const [minimizedKey, setMinimizedKey] = useState<string | null>(null);

  const key =
    presence && presence.status !== 'none'
      ? `${presence.status}:${presence.matchId ?? presence.duelId ?? ''}`
      : null;
  const visible = key !== null && pathname !== DUEL_PATH;
  const secondsLeft = useDuelPresenceCountdown(
    visible && presence?.status === 'janken' ? presence.deadlineAt : null,
    clockOffset,
  );

  useDuelPreludeMusic('presence-overlay', visible);
  // Vale também em /duelo: quem buscou e trocou de aba precisa ver o aviso no título.
  useDuelTabAlert(key, presence?.status === 'janken' ? '⚔ Duelo encontrado!' : '⚔ Duelo em andamento');
  useDuelSystemNotification(key, presence);

  // Som de "adversário encontrado" a cada nova disputa exibida (respeita a preferência de efeitos).
  const announcedKey = useRef<string | null>(null);
  useEffect(() => {
    if (!visible || !key || announcedKey.current === key) return;
    announcedKey.current = key;
    duelAudio.playEffect('confirm', { allowOutsideArena: true });
  }, [visible, key]);

  const enter = useCallback(() => navigate(DUEL_PATH), [navigate]);
  const minimize = useCallback(() => setMinimizedKey(key), [key]);
  const expand = useCallback(() => setMinimizedKey(null), []);

  if (!visible || !presence) return null;

  return minimizedKey === key ? (
    <DuelPresencePill presence={presence} secondsLeft={secondsLeft} onEnter={enter} onExpand={expand} />
  ) : (
    <DuelPresenceCard presence={presence} secondsLeft={secondsLeft} onEnter={enter} onMinimize={minimize} />
  );
}
