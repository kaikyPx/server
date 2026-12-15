import { cachedPlayerLabel } from '@/components/shared/player-name/PlayerName';
import { useEffect } from 'react';
import { presenceModeLabel } from '@/features/duel/components/presence/presenceLabels';
import { showDuelNotification } from '@/features/duel/utils/duelNotifications';
import type { DuelPresence } from '@/features/duel/types/duel.types';

/**
 * Notificação do sistema para cada nova disputa (`alertKey`) que chega com a aba oculta.
 * Fecha sozinha ao voltar para a aba ou quando a disputa acaba.
 */
export function useDuelSystemNotification(alertKey: string | null, presence: DuelPresence | null): void {
  useEffect(() => {
    if (!alertKey || !presence || presence.status === 'none') return undefined;
    const rival = cachedPlayerLabel(presence.opponent?.username || 'um duelista',presence.opponent?.id);
    const close = showDuelNotification({
      tag: `metaduel-presence-${alertKey}`,
      title: presence.status === 'janken' ? '⚔ Duelo encontrado!' : '⚔ Duelo em andamento',
      body: `${presenceModeLabel(presence)} contra ${rival}. Volte ao MetaDuel para entrar no duelo.`,
    });
    if (!close) return undefined;
    const onVisible = () => {
      if (!document.hidden) close();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      close();
    };
    // Só uma notificação por disputa: o restante da presença (prazo) não reabre.
  }, [alertKey]);
}
