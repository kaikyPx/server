import type { TournamentEntryFee } from '../types/tournaments.types';
const LABELS = { coins: 'Ouro', diamonds: 'Diamantes', chips: 'Chips' } as const;
export function entryFeeLabel(fee?: TournamentEntryFee): string {
  if (!fee?.currency || !fee.amount) return 'Grátis';
  return `${fee.amount.toLocaleString('pt-BR')} ${LABELS[fee.currency]}`;
}
