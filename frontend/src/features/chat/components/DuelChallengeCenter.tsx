import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { connectSocket } from '@/lib/socket';
import { toast } from '@/lib/toast';
import { fetchMyDecks } from '@/features/decks/services/decks.service';
import { isDuelReadyDeck, pickDefaultDeck } from '@/features/decks/utils/deckReadiness';
import {
  CHALLENGE_EVENTS,
  acceptDuelChallenge,
  declineDuelChallenge,
  type ChallengeReceivedPayload,
  type ChallengeStatusPayload,
} from '@/features/chat/services/duelChallenge.socket';

const STATUS_TOASTS: Record<string, { title: string; variant: 'default' | 'warning' | 'destructive' }> = {
  declined: { title: 'O duelo foi recusado.', variant: 'warning' },
  expired: { title: 'O prazo do desafio terminou.', variant: 'warning' },
  failed: { title: 'O desafio não pôde ser iniciado.', variant: 'destructive' },
};

/**
 * Desafios casuais chegam em qualquer tela (como no legado), não só no Chat.
 * Quando o servidor prepara a partida (`match:ready`), o overlay de presença avisa e
 * o jogador entra na arena pelo botão; lá o `duel:resume` reanexa o jokenpô.
 */
export function DuelChallengeCenter() {

  const [incoming, setIncomingState] = useState<ChallengeReceivedPayload | null>(null);
  // O ref responde na hora aos eventos do socket, sem esperar o próximo render.
  const incomingRef = useRef<ChallengeReceivedPayload | null>(null);
  const setIncoming = useCallback((value: ChallengeReceivedPayload | null) => {
    incomingRef.current = value;
    setIncomingState(value);
  }, []);
  const [deckChoice, setDeckChoice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const decksQuery = useQuery({
    queryKey: queryKeys.decks.mine,
    queryFn: fetchMyDecks,
    enabled: Boolean(incoming),
    staleTime: CACHE_TIMES.USER.staleTime,
  });
  const readyDecks = useMemo(
    () => (decksQuery.data?.data ?? []).filter(isDuelReadyDeck),
    [decksQuery.data],
  );
  const selectedDeckId = deckChoice || String(pickDefaultDeck(readyDecks)?.id ?? '');

  useEffect(() => {
    const socket = connectSocket();

    const onReceived = (payload: ChallengeReceivedPayload) => {
      if (!payload?.id || !Number.isSafeInteger(Number(payload.fromUserId))) return;
      // Um desafio por vez: o segundo é recusado na hora, como no legado.
      if (incomingRef.current) {
        void declineDuelChallenge(payload.id).catch(() => {});
        return;
      }
      setDeckChoice('');
      setIncoming(payload);
    };

    const onStatus = (payload: ChallengeStatusPayload) => {
      if (payload?.id && payload.id === incomingRef.current?.id) setIncoming(null);
      const info = STATUS_TOASTS[payload?.status];
      if (info) toast({ title: info.title, variant: info.variant });
    };

    // Partida pronta: só fecha o convite. Fora de /duelo quem leva à arena é o
    // overlay de presença (botão "Entrar no duelo"), nunca uma navegação automática.
    const onMatchReady = () => {
      setIncoming(null);
    };

    socket.on(CHALLENGE_EVENTS.received, onReceived);
    socket.on(CHALLENGE_EVENTS.status, onStatus);
    socket.on('match:ready', onMatchReady);
    return () => {
      socket.off(CHALLENGE_EVENTS.received, onReceived);
      socket.off(CHALLENGE_EVENTS.status, onStatus);
      socket.off('match:ready', onMatchReady);
    };
  }, [setIncoming]);

  if (!incoming) return null;

  const accept = async () => {
    if (!selectedDeckId || submitting) return;
    setSubmitting(true);
    try {
      await acceptDuelChallenge(incoming.id, Number(selectedDeckId));
      setIncoming(null);
      toast({ title: 'Desafio aceito! Preparando duelo casual.', variant: 'success' });
    } catch (error) {
      toast({
        title: 'Não foi possível aceitar',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const decline = () => {
    const invite = incoming;
    setIncoming(null);
    void declineDuelChallenge(invite.id).catch(() => {});
  };

  return (
    <div className="modal-backdrop" id="md-chat-incoming-dialog" role="dialog" aria-modal="true" aria-labelledby="md-chat-incoming-title">
      <div className="modal-card panel" style={{ maxWidth: 440, width: '92vw' }}>
        <div className="eyebrow">DESAFIO RECEBIDO</div>
        <h3 id="md-chat-incoming-title">{<PlayerName name={incoming.fromName || 'Um duelista'} userId={incoming.fromUserId}/>} desafiou você!</h3>
        <p id="md-chat-incoming-description">
          {<PlayerName name={incoming.fromName || 'Um duelista'} userId={incoming.fromUserId}/>} quer desafiar você para um duelo casual (sem pontos de ranking).
          Aceitará o confronto?
        </p>
        <label className="block my-3">
          <span>Selecione seu deck para aceitar</span>
          <select
            className="form-control mt-1"
            id="md-chat-incoming-deck"
            value={selectedDeckId}
            disabled={decksQuery.isPending || !readyDecks.length}
            onChange={(e) => setDeckChoice(e.target.value)}
          >
            {decksQuery.isPending ? (
              <option value="">Carregando decks…</option>
            ) : readyDecks.length ? (
              readyDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.mainCount} Main)
                </option>
              ))
            ) : (
              <option value="">Prepare um deck válido de 40 a 60 cartas</option>
            )}
          </select>
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-primary flex-1"
            id="md-chat-incoming-accept"
            disabled={!selectedDeckId || submitting}
            onClick={() => void accept()}
          >
            {submitting ? 'Preparando…' : 'Aceitar duelo ⚔'}
          </button>
          <button type="button" className="btn btn-outline" id="md-chat-incoming-decline" onClick={decline}>
            Recusar
          </button>
        </div>
      </div>
    </div>
  );
}
