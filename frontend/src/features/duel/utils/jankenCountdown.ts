import type { JankenReady, JankenState } from '../types/duel.types';

/** Nunca cria um prazo no cliente: o servidor controla ambas as fases. */
export function jankenClockOffset(serverNow: number | undefined, receivedAt: number, previous: number): number {
  return typeof serverNow === 'number' && Number.isFinite(serverNow) ? serverNow - receivedAt : previous;
}

export function remainingSeconds(deadlineAt: number | null | undefined, clockOffset: number, now: number): number | null {
  if (typeof deadlineAt !== 'number' || !Number.isFinite(deadlineAt) || deadlineAt <= 0) return null;
  return Math.max(0, Math.ceil((deadlineAt - (now + clockOffset)) / 1000));
}

/** Na retomada, mantém escolhas, rodada e vencedor confirmados pelo servidor. */
export function jankenReadyState(payload: JankenReady): JankenState {
  const { result, turnChoice, resumed, ...snapshot } = payload;
  return {
    ...snapshot,
    round: snapshot.round ?? 1,
    myChoiceSubmitted: snapshot.myChoiceSubmitted ?? false,
    opponentReady: snapshot.opponentReady ?? false,
    tie: false,
    choices: undefined,
    winnerId: null,
    firstPlayerId: null,
    firstPlayerName: undefined,
    message: undefined,
    ...(resumed ? result : null),
    ...(resumed ? turnChoice : null),
  };
}
