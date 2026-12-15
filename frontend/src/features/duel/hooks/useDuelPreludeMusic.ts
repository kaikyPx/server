import { useEffect } from 'react';
import { duelAudio } from '@/features/duel/utils/duelAudio';

/**
 * Toca a trilha da arena enquanto `active` (overlay de duelo, jokenpô). Cada origem é
 * independente: a música só para quando nenhuma delas pede mais. A preferência de
 * música do jogador continua valendo dentro do controlador.
 */
export function useDuelPreludeMusic(source: string, active: boolean): void {
  useEffect(() => {
    duelAudio.setPreludeActive(source, active);
    return () => duelAudio.setPreludeActive(source, false);
  }, [source, active]);
}
