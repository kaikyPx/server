import { memo } from 'react';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';

function toggleFullscreen() {
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
  else void document.exitFullscreen?.();
}

/**
 * Menu do duelo (visuais, sons, música, tela cheia, desistir). Lê as preferências direto do store:
 * ligar a música não redesenha o tabuleiro.
 */
function DuelSettingsMenuView({
  open,
  onToggle,
  onClose,
  canSurrender,
  onSurrender,
  onOpenHistory,
  autoFreeResponses=true, onToggleAutoFree,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  canSurrender: boolean;
  onSurrender: () => void;
  onOpenHistory?:()=>void;
  autoFreeResponses?:boolean;
  onToggleAutoFree?:()=>void;
}) {
  const musicEnabled = useDuelStore((s) => s.musicEnabled);
  const effectsEnabled = useDuelStore((s) => s.effectsEnabled);
  const lowFx = useDuelStore((s) => s.lowFx);
  const toggleMusic = useDuelStore((s) => s.toggleMusic);
  const toggleEffects = useDuelStore((s) => s.toggleEffects);
  const toggleLowFx = useDuelStore((s) => s.toggleLowFx);

  return (
    <div id="duel-settings-menu" className="duel-settings-menu">
      <button
        type="button"
        id="duel-menu-toggle"
        className="duel-menu-toggle"
        aria-expanded={open}
        aria-controls="duel-menu-panel"
        onClick={onToggle}
      >
        <span className="duel-menu-glyph" aria-hidden="true">☰</span>
        <span className="duel-menu-title">Menu</span>
      </button>
      <div id="duel-menu-panel" className="duel-menu-panel" hidden={!open}>
        <div className="duel-menu-header">
          <strong>MENU DO DUELO</strong>
          <button type="button" className="duel-menu-close" id="duel-menu-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="duel-menu-options">
          <button
            type="button"
            id="duel-visual-toggle"
            className="duel-audio-button duel-visual-toggle"
            aria-pressed={!lowFx}
            aria-label={lowFx ? 'Ativar animações visuais da arena' : 'Desativar animações visuais da arena'}
            title={lowFx ? 'Ativar animações visuais da arena' : 'Desativar animações visuais da arena'}
            onClick={toggleLowFx}
          >
            <span className="duel-visual-toggle-icon" aria-hidden="true">
              <DuelIcon src={DUEL_ARENA_ICONS.visualEffects} className={`md-menu-icon${lowFx ? ' is-off' : ''}`} />
            </span>
            <span className="duel-visual-toggle-label">{lowFx ? 'Leve (sem animações)' : 'Visuais'}</span>
          </button>
          {onToggleAutoFree ? <button type="button" className="duel-audio-button" aria-pressed={autoFreeResponses} onClick={onToggleAutoFree} title="Essenciais passa respostas rotineiras e repetições já recusadas no mesmo ataque; mantém fim do turno, novas respostas e efeitos específicos">Respostas: {autoFreeResponses?'Essenciais':'Todas'}</button>:null}
          <div className="duel-audio-toolbar" role="group" aria-label="Áudio do duelo">
            <button
              type="button"
              id="duel-sfx-toggle"
              className="duel-audio-button"
              aria-pressed={effectsEnabled}
              aria-label={effectsEnabled ? 'Desativar efeitos sonoros' : 'Ativar efeitos sonoros'}
              title={effectsEnabled ? 'Desativar efeitos' : 'Ativar efeitos'}
              onClick={toggleEffects}
            >
              <span className="duel-audio-icon" aria-hidden="true">
                <DuelIcon src={effectsEnabled ? DUEL_ARENA_ICONS.soundOn : DUEL_ARENA_ICONS.soundOff} className="md-menu-icon" />
              </span>
              <span className="duel-audio-label">Sons</span>
            </button>
            <button
              type="button"
              id="duel-music-toggle"
              className="duel-audio-button"
              aria-pressed={musicEnabled}
              aria-label={musicEnabled ? 'Desativar música do duelo' : 'Ativar música do duelo'}
              title={musicEnabled ? 'Desativar música' : 'Ativar música'}
              onClick={toggleMusic}
            >
              <span className="duel-audio-icon" aria-hidden="true">
                <DuelIcon src={musicEnabled ? DUEL_ARENA_ICONS.musicOn : DUEL_ARENA_ICONS.musicOff} className="md-menu-icon" />
              </span>
              <span className="duel-audio-label">Música</span>
            </button>
          </div>
          {onOpenHistory&&<button type="button" className="duel-audio-button" onClick={onOpenHistory}>Logs do duelo</button>}
          {/* Acesso à tela cheia também no desktop. */}
          <button type="button" className="duel-audio-button duel-menu-fullscreen" onClick={toggleFullscreen}>
            <span className="duel-audio-icon" aria-hidden="true">
              <DuelIcon src={DUEL_ARENA_ICONS.fullscreen} className="md-menu-icon" />
            </span>
            <span className="duel-audio-label">Tela cheia</span>
          </button>
          <button type="button" className="btn btn-danger-quiet btn-small" id="surrender-btn" disabled={!canSurrender} onClick={onSurrender}>
            Desistir
          </button>
        </div>
      </div>
    </div>
  );
}

export const DuelSettingsMenu = memo(DuelSettingsMenuView);
export { toggleFullscreen };
