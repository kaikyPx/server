import { connectSocket } from '@/lib/socket';

/**
 * Contrato do desafio casual pelo chat (src/sockets/duel.socket.js).
 * O servidor decide tudo; o cliente só envia a intenção e reage aos eventos.
 */
export const CHALLENGE_EVENTS = {
  send: 'chat:challenge:send',
  respond: 'chat:challenge:respond',
  received: 'chat:challenge:received',
  status: 'chat:challenge:status',
} as const;

export interface ChallengeReceivedPayload {
  id: string;
  fromUserId: number;
  fromName: string;
  expiresAt: number;
}

export type ChallengeStatus = 'accepted' | 'declined' | 'expired' | 'failed';

export interface ChallengeStatusPayload {
  id: string;
  status: ChallengeStatus;
}

interface ChallengeAck {
  ok?: boolean;
  id?: string;
  error?: string;
}

const ACK_TIMEOUT_MS = 10000;

function emitWithAck(event: string, payload: Record<string, unknown>, fallbackError: string) {
  return new Promise<ChallengeAck>((resolve, reject) => {
    const socket = connectSocket();
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err: Error | null, ack?: ChallengeAck) => {
      if (err) return reject(new Error('A arena não respondeu. Verifique sua conexão.'));
      if (!ack?.ok) return reject(new Error(ack?.error || fallbackError));
      resolve(ack);
    });
  });
}

export function sendDuelChallenge(userId: number, deckId: number) {
  return emitWithAck(CHALLENGE_EVENTS.send, { userId, deckId }, 'Não foi possível enviar o desafio.');
}

export function acceptDuelChallenge(id: string, deckId: number) {
  return emitWithAck(
    CHALLENGE_EVENTS.respond,
    { id, decision: 'accept', deckId },
    'Não foi possível aceitar o desafio.',
  );
}

export function declineDuelChallenge(id: string) {
  return emitWithAck(
    CHALLENGE_EVENTS.respond,
    { id, decision: 'decline' },
    'Não foi possível recusar o desafio.',
  );
}
