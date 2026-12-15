import { PlayerName, usePlayerLabel, formatDuelSystemText } from '@/components/shared/player-name/PlayerName';
import { memo } from 'react';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { toggleFullscreen } from '@/features/duel/components/board/DuelSettingsMenu';
import { PHASE_TITLES } from '@/features/duel/components/board/duelPhases';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';
import type { DuelState } from '@/features/duel/types/duel.types';

/** Registro do duelo e controle de turno (rodapé do layout desktop). */
function DuelBottomPanelsView({
  log,
  isMyTurn,
  phase,
  opponentName, opponentId, ownName, ownId,
}: {
  log: DuelState['log'];
  isMyTurn: boolean;
  phase: string;
  opponentName: string;
  opponentId?: number;
  ownName?: string;
  ownId?: number;
}) {
  const ownLabel=usePlayerLabel(ownName || '',ownId);
  const rivalLabel=usePlayerLabel(opponentName,opponentId);
  const players=[{username:ownName || '',label:ownLabel},{username:opponentName,label:rivalLabel}];
  const musicEnabled = useDuelStore((s) => s.musicEnabled);
  const effectsEnabled = useDuelStore((s) => s.effectsEnabled);
  const toggleMusic = useDuelStore((s) => s.toggleMusic);
  const toggleEffects = useDuelStore((s) => s.toggleEffects);

  return (
    <div className="duel-bottom-grid">
      <section className="panel duel-log-panel">
        <div className="panel-heading">
          <div>
            <div className="eyebrow">BATTLE HISTORY</div>
            <h2>Registro do duelo</h2>
          </div>
        </div>
        <div id="duel-log" className="duel-log">
          {(log ?? []).slice(-12).map((entry, idx) => (
            <div key={idx} className="log-entry">{formatDuelSystemText(entry.message,players)}</div>
          ))}
        </div>
      </section>

      <section className="panel turn-panel">
        <div className="panel-heading">
          <div>
            <div className="eyebrow">TURN CONTROL</div>
            <h2>Controle de turno</h2>
          </div>
          <span className="panel-ornament">⌁</span>
        </div>
        <p id="turn-hint" className="muted">
          {isMyTurn ? `Seu turno · ${PHASE_TITLES[phase] || phase}` : <>Aguardando jogada de <PlayerName name={opponentName} userId={opponentId}/>…</>}
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" id="duel-fullscreen-toggle" className="btn btn-outline btn-small" onClick={toggleFullscreen}>
            <DuelIcon src={DUEL_ARENA_ICONS.fullscreen} className="md-action-icon" />
            Tela cheia
          </button>
          <button type="button" id="turn-panel-sfx-toggle" className="btn btn-outline btn-small" aria-pressed={effectsEnabled} onClick={toggleEffects}>
            <DuelIcon src={effectsEnabled ? DUEL_ARENA_ICONS.soundOn : DUEL_ARENA_ICONS.soundOff} className="md-action-icon" />
            {effectsEnabled ? 'Efeitos ligados' : 'Efeitos mudos'}
          </button>
          <button type="button" id="turn-panel-music-toggle" className="btn btn-outline btn-small" aria-pressed={musicEnabled} onClick={toggleMusic}>
            <DuelIcon src={musicEnabled ? DUEL_ARENA_ICONS.musicOn : DUEL_ARENA_ICONS.musicOff} className="md-action-icon" />
            {musicEnabled ? 'Música ligada' : 'Música muda'}
          </button>
        </div>
      </section>
    </div>
  );
}

export const DuelBottomPanels = memo(DuelBottomPanelsView);
