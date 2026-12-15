import { useDuelStore } from '@/features/duel/store/duel.store';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';

/** Liga/desliga a música do duelo (mesma preferência do menu da arena). */
export function DuelMusicToggle({ className = '' }: { className?: string }) {
  const musicEnabled = useDuelStore((s) => s.musicEnabled);
  const toggleMusic = useDuelStore((s) => s.toggleMusic);

  return (
    <button
      type="button"
      className={`md-duel-music-toggle${className ? ` ${className}` : ''}`}
      aria-pressed={musicEnabled}
      aria-label={musicEnabled ? 'Desativar música do duelo' : 'Ativar música do duelo'}
      title={musicEnabled ? 'Desativar música' : 'Ativar música'}
      onClick={toggleMusic}
    >
      <DuelIcon src={musicEnabled ? DUEL_ARENA_ICONS.musicOn : DUEL_ARENA_ICONS.musicOff} />
    </button>
  );
}
