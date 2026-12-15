import { useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { connectSocket } from '@/lib/socket';
import { duelNotice } from '@/features/duel/store/duelNotice.store';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { duelAudio, playDuelAudioTransitions } from '@/features/duel/utils/duelAudio';
import { requestDuelNotificationPermission } from '@/features/duel/utils/duelNotifications';
import { jankenReadyState } from '@/features/duel/utils/jankenCountdown';
import { isExodiaWin } from '@/features/duel/components/DuelResultCeremony';
import type {
  DuelState,
  DuelVisualEvent,
  JankenChoice,
  JankenReady,
  JankenState,
} from '@/features/duel/types/duel.types';

function makeActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

interface SocketAck {
  ok?: boolean;
  error?: string;
  stale?: boolean;
}

export function useDuelArena() {
  const qc = useQueryClient();
  const phase = useDuelStore((s) => s.phase);
  const activeDuelId = useDuelStore((s) => s.duelState?.duelId ?? null);
  const duelStatus = useDuelStore((s) => s.duelState?.status ?? null);

  useEffect(() => {
    const isActiveBoard = phase === 'board' && duelStatus === 'active' && Boolean(activeDuelId);
    duelAudio.setArenaActive(isActiveBoard, activeDuelId);
    return () => {
      duelAudio.setArenaActive(false);
    };
  }, [phase, duelStatus, activeDuelId]);

  useEffect(() => {
    const socket = connectSocket();
    const store = useDuelStore.getState;

    const onWaiting = (payload: { message?: string }) => {
      store().setSearching(payload?.message || 'Buscando adversário…');
    };

    const onMatchReady = (payload: JankenReady) => {
      if (!payload.resumed) duelAudio.playEffect('confirm', { allowOutsideArena: true });
      store().setJanken(jankenReadyState(payload));
    };

    const onJankenUpdate = (payload: Partial<JankenState>) => {
      store().setJanken(payload);
    };

    const onJankenResult = (payload: Partial<JankenState>) => {
      duelAudio.playEffect('confirm', { allowOutsideArena: true });
      // Empate abre nova rodada: as duas escolhas voltam a ficar pendentes.
      store().setJanken(
        payload.tie
          ? {
              ...payload,
              round: Number(payload.round ?? 0) + 1,
              myChoiceSubmitted: false,
              opponentReady: false,
            }
          : payload,
      );
    };

    const onTurnSelected = (payload: Partial<JankenState>) => {
      store().setJanken({ ...payload, deadlineAt: null });
    };

    const onDuelStarted = (payload: { state?: DuelState }) => {
      if (payload?.state) {
        const previous = store().duelState;
        store().setDuelState(payload.state);
        duelAudio.setArenaActive(payload.state.status === 'active', payload.state.duelId);
        playDuelAudioTransitions(previous, payload.state);
      }
    };

    const onDuelState = (state: DuelState) => {
      if (!state) return;
      const previous = store().duelState;
      store().setDuelState(state);
      if (state.status === 'active') {
        duelAudio.setArenaActive(true, state.duelId);
      }
      playDuelAudioTransitions(previous, state);
    };

    const onVisualEvent = (event: DuelVisualEvent) => {
      if (Number(event?.duelId) !== Number(store().duelState?.duelId)) return;
      store().pushVisualEvent(event);
      if (event.type === 'CARD_AUDIO') {
        duelAudio.playEffect(event.audioKind);
      } else if (event.type === 'ATTACK') {
        duelAudio.playEffect('attack');
      } else if (event.type === 'CHAIN_ACTIVATE') {
        duelAudio.playEffect('chainLink');
      } else if (event.type === 'TRIGGER_EFFECT_ACTIVATED') {
        duelAudio.playEffect('cardEffect');
      }
    };

    const onDuelEnded = (state: DuelState) => {
      const previous = store().duelState;
      if (state) {
        store().setDuelEnded(state);
        playDuelAudioTransitions(previous, state);
      }
      duelAudio.setArenaActive(false);
      if (previous?.status === 'active' && isExodiaWin(state)) {
        duelAudio.playExodiaVictory();
      }
      void qc.invalidateQueries({ queryKey: queryKeys.auth.session });
      void qc.invalidateQueries({ queryKey: ['duel', 'lobby'] });
      void qc.invalidateQueries({ queryKey: ['ranking'] });
    };

    const onCancelled = (payload: { message?: string }) => {
      duelAudio.setArenaActive(false);
      store().resetToLobby();
      if (payload?.message) {
        duelNotice({ title: 'Busca encerrada', description: payload.message });
      }
    };

    const onMatchError = (payload: { message?: string }) => {
      duelAudio.playEffect('error', { allowOutsideArena: true });
      duelNotice({
        title: 'Aviso da Arena',
        description: payload?.message || 'Não foi possível iniciar o duelo.',
        variant: 'destructive',
      });
    };

    const onSessionMoved = () => {
      duelAudio.setArenaActive(false);
      duelNotice({
        title: 'Duelo aberto em outra guia',
        description: 'A partida foi transferida para outra janela ativa.',
        variant: 'warning',
      });
    };

    const onBotOffer = (p: {available?: boolean}) => store().setRankedBotAvailable(p?.available===true);
    socket.on('match:bot-offer', onBotOffer);
    socket.on('match:waiting', onWaiting);
    socket.on('match:ready', onMatchReady);
    socket.on('duel:janken:update', onJankenUpdate);
    socket.on('duel:janken:result', onJankenResult);
    socket.on('duel:janken:turn-selected', onTurnSelected);
    socket.on('duel:started', onDuelStarted);
    socket.on('duel:state', onDuelState);
    socket.on('duel:visual-event', onVisualEvent);
    socket.on('duel:ended', onDuelEnded);
    socket.on('match:cancelled', onCancelled);
    socket.on('match:error', onMatchError);
    socket.on('duel:session-moved', onSessionMoved);

    // Tenta reconectar automaticamente em caso de F5 ou retorno à aba
    socket.emit('duel:resume', {}, () => {
      // Estado chega via duel:started ou match:ready se houver partida ativa
    });

    return () => {
      socket.off('match:bot-offer', onBotOffer);
      socket.off('match:waiting', onWaiting);
      socket.off('match:ready', onMatchReady);
      socket.off('duel:janken:update', onJankenUpdate);
      socket.off('duel:janken:result', onJankenResult);
      socket.off('duel:janken:turn-selected', onTurnSelected);
      socket.off('duel:started', onDuelStarted);
      socket.off('duel:state', onDuelState);
      socket.off('duel:visual-event', onVisualEvent);
      socket.off('duel:ended', onDuelEnded);
      socket.off('match:cancelled', onCancelled);
      socket.off('match:error', onMatchError);
      socket.off('duel:session-moved', onSessionMoved);
    };
  }, [qc]);

  const findMatch = useCallback((deckId: number, ranked: boolean) => {
    // Dentro do clique em "Buscar duelo": único momento em que o navegador aceita o pedido.
    requestDuelNotificationPermission();
    const socket = connectSocket();
    socket.emit('match:find', { deckId, ranked }, (res: SocketAck) => {
      if (!res?.ok) {
        duelAudio.playEffect('error', { allowOutsideArena: true });
        duelNotice({
          title: 'Não foi possível entrar na fila',
          description: res?.error || 'Selecione um deck válido.',
          variant: 'destructive',
        });
      }
    });
  }, []);

  const cancelMatch = useCallback(() => {
    const socket = connectSocket();
    socket.emit('match:cancel', () => {
      duelAudio.setArenaActive(false);
      useDuelStore.getState().resetToLobby();
    });
  }, []);

  const chooseJanken = useCallback((choice: JankenChoice) => {
    const janken = useDuelStore.getState().janken;
    if (!janken?.matchId) return;
    const socket = connectSocket();
    duelAudio.playEffect('selectHand', { allowOutsideArena: true });
    socket.emit(
      'duel:janken:choose',
      { matchId: janken.matchId, round: janken.round, choice },
      (res: SocketAck) => {
        if (res?.ok) {
          useDuelStore.getState().setJanken({ matchId: janken.matchId, myChoiceSubmitted: true });
        } else if (res?.error) {
          duelAudio.playEffect('error', { allowOutsideArena: true });
          duelNotice({ title: 'Jokenpô', description: res.error, variant: 'warning' });
        }
      },
    );
  }, []);

  const chooseTurnOrder = useCallback((first: boolean) => {
    const janken = useDuelStore.getState().janken;
    if (!janken?.matchId) return;
    const socket = connectSocket();
    duelAudio.playEffect('confirm', { allowOutsideArena: true });
    socket.emit(
      'duel:janken:turn-order',
      { matchId: janken.matchId, order: first ? 'first' : 'second' },
      (res: SocketAck) => {
        if (!res?.ok && res?.error) {
          duelAudio.playEffect('error', { allowOutsideArena: true });
          duelNotice({ title: 'Ordem de turno', description: res.error, variant: 'warning' });
        }
      },
    );
  }, []);

  const sendAction = useCallback((action: Record<string, unknown>) => {
    const state = useDuelStore.getState().duelState;
    if (!state || state.status !== 'active') return;
    const socket = connectSocket();
    socket.emit(
      'duel:action',
      {
        duelId: state.duelId,
        expectedRevision: state.revision,
        actionId: makeActionId(),
        action,
      },
      (res: SocketAck) => {
        if (res?.ok) {
          const actionType = String(action.type || '');
          if (['RESOLVE_PENDING_CHOICE', 'CHAIN_PASS', 'FINAL_PHASE_PASS'].includes(actionType)) {
            duelAudio.playEffect('confirm');
          }
          return;
        }
        duelAudio.playEffect('error');
        // Revisão desatualizada: o servidor já reenviou duel:state; basta avisar.
        if (res?.stale) {
          duelNotice({ title: 'Duelo atualizado', description: 'O estado mudou antes da jogada. Tente novamente.' });
        } else if (res?.error) {
          duelNotice({ title: 'Jogada não permitida', description: res.error, variant: 'warning' });
        }
      },
    );
  }, []);

  return {
    findMatch,
    cancelMatch,
    chooseJanken,
    chooseTurnOrder,
    sendAction,
  };
}
