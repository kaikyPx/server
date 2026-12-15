import type { DuelCard } from '@/features/duel/types/duel.types';

/** Visual only: compare the current server value with known printed ATK. */
export function attackDisplay(card: DuelCard | null): { color: string; label: string } | null {
  if (!card || card.hidden || card.faceDown) return null;
  const { atk, originalAtk } = card;
  if (typeof atk !== 'number' || typeof originalAtk !== 'number' ||
      !Number.isInteger(atk) || !Number.isInteger(originalAtk) || atk < 0 || originalAtk < 0 || atk === originalAtk) return null;
  const increased = atk > originalAtk;
  return { color: increased ? '#86ef9a' : '#ff8189', label: `ATK ${atk} (${increased ? 'aumentado' : 'reduzido'}; original ${originalAtk})` };
}
