import type { DuelState } from '@/features/duel/types/duel.types';
import { commandChoices, type CardRef, type Seat } from './model';

/** Dados derivados do prompt do OCGCore usados pelo tabuleiro (seguro com estado nulo). */
export function ocgBoardContext(view: DuelState | null) {
  const ocg = view?.engine === 'server';
  const prompt = ocg && view?.status === 'active' ? (view.ocgPrompt ?? null) : null;
  const main = prompt?.kind === 'idle' || prompt?.kind === 'battlePrompt';
  const commands = main && prompt ? commandChoices(prompt) : [];
  const ownSeat = (view && Number(view.playerOrder?.[0]) !== Number(view.viewerId) ? 1 : 0) as Seat;
  const opponentSeat = (1 - ownSeat) as Seat;
  const fieldRef = (kind: 'monster' | 'spell', sequence: number, isOpponent: boolean): CardRef => ({
    controller: isOpponent ? opponentSeat : ownSeat,
    location: kind === 'monster' ? 4 : 8,
    sequence,
  });
  const renderedRefs: CardRef[] = ([false, true] as const).flatMap((rival) => [
    ...Array.from({ length: 5 }, (_, i) => fieldRef('monster', i, rival)),
    ...Array.from({ length: 6 }, (_, i) => fieldRef('spell', i, rival)),
  ]);
  return { ocg, prompt, main, commands, ownSeat, opponentSeat, fieldRef, renderedRefs };
}
