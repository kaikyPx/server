import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { connectSocket } from '@/lib/socket';
import { useDuelStore } from '@/features/duel/store/duel.store';
import type { DuelPresence } from '@/features/duel/types/duel.types';

const DUEL_PATH = '/duelo';

/**
 * Mantém `presence` do store sincronizada com o servidor em qualquer tela.
 * Só escuta e consulta (`duel:presence:get`): quem assume o duelo nesta guia
 * continua sendo o `duel:resume` da página /duelo.
 */
export function useDuelPresence(enabled: boolean): void {
  const { pathname } = useLocation();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    if (!enabled) return undefined;
    const socket = connectSocket();
    const store = useDuelStore.getState;

    const onPresence = (presence: DuelPresence) => {
      if (!presence || typeof presence.status !== 'string') return;
      const previous = store().presence;
      store().setPresence(presence);
      // Fora da arena os eventos de busca/cancelamento não são ouvidos: se a disputa
      // acabou longe de /duelo, a fase local não pode continuar presa em "buscando".
      const ended = previous && previous.status !== 'none' && presence.status === 'none';
      if (ended && pathnameRef.current !== DUEL_PATH && store().phase !== 'lobby') {
        store().resetToLobby();
      }
    };
    const requestPresence = () => {
      socket.emit('duel:presence:get', {}, onPresence);
    };

    socket.on('duel:presence', onPresence);
    socket.on('connect', requestPresence);
    // O push da conexão pode ter chegado antes deste listener (socket aberto pelo chat).
    if (socket.connected) requestPresence();

    return () => {
      socket.off('duel:presence', onPresence);
      socket.off('connect', requestPresence);
    };
  }, [enabled]);
}
