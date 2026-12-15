import type { DuelState } from '../types/duel.types';

export const FINAL_FIELD_MS = 2000;

/** Only a confirmed terminal snapshot may delay the result; never delay engine actions. */
export function hasLethalFinalField(view: Pick<DuelState, 'status' | 'players'> | null | undefined): boolean {
  return view?.status === 'finished' && Object.values(view.players ?? {}).some(p =>
    typeof p.lifePoints === 'number' && Number.isFinite(p.lifePoints) && p.lifePoints <= 0);
}

// Assemble from the feet upwards, ending with the head. Anatomical right is viewer-left.
export const EXODIA_PIECES = [
  { id: 8124921, slot: 'right-leg', label: 'Perna Direita do Proibido' },
  { id: 44519536, slot: 'left-leg', label: 'Perna Esquerda do Proibido' },
  { id: 70903634, slot: 'right-arm', label: 'Braço Direito do Proibido' },
  { id: 7902349, slot: 'left-arm', label: 'Braço Esquerdo do Proibido' },
  { id: 33396948, slot: 'head', label: 'Exodia, o Proibido' },
] as const;
