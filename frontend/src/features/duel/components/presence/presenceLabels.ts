import type { DuelPresence } from '@/features/duel/types/duel.types';

export function presenceModeLabel(presence: DuelPresence): string {
  if (presence.tournament) return 'Torneio';
  return presence.ranked ? 'Ranqueada' : 'Casual';
}
