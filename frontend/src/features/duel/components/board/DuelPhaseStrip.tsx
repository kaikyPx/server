import { memo, type RefObject } from 'react';
import { PHASE_ORDER, PHASE_SHORT } from '@/features/duel/components/board/duelPhases';

/** Trilho das fases do turno e o botão "Avançar/Encerrar" do celular. */
function DuelPhaseStripView({
  phase,
  selectable,
  nextDisabled,
  nextEndsTurn,
  stripRef,
  onCloseMenu,
  onSelectPhase,
  onNextPhase,
}: {
  phase: string;
  /** Uma letra por fase de PHASE_ORDER: "1" = dá para ir para ela agora (string para o memo valer). */
  selectable: string;
  nextDisabled: boolean;
  nextEndsTurn: boolean;
  stripRef: RefObject<HTMLDivElement | null>;
  onCloseMenu: () => void;
  onSelectPhase: (phase: string) => void;
  onNextPhase: () => void;
}) {
  const currentIndex = PHASE_ORDER.indexOf(phase as (typeof PHASE_ORDER)[number]);
  return (
    <div
      className="phase-strip"
      id="phase-strip"
      aria-label="Fases do turno"
      ref={stripRef}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('.phase-step, .mobile-next-phase-btn')) onCloseMenu();
      }}
    >
      {PHASE_ORDER.map((ph, idx) => {
        const isAuto = ph === 'DRAW' || ph === 'STANDBY' || ph === 'END';
        return (
          <span key={ph} className="contents">
            <button
              type="button"
              className={`phase-step${isAuto ? ' auto-phase' : ''}${ph === phase ? ' active' : ''}${idx < currentIndex ? ' past' : ''}`}
              data-phase-step={ph}
              disabled={selectable[idx] !== '1'}
              onClick={() => onSelectPhase(ph)}
            >
              {PHASE_SHORT[ph]}
            </button>
            {idx < PHASE_ORDER.length - 1 ? <span className="phase-arrow">›</span> : null}
          </span>
        );
      })}
      <button type="button" className="mobile-next-phase-btn" id="mobile-next-phase-btn" disabled={nextDisabled} onClick={onNextPhase}>
        <span className="mobile-next-phase-label">{nextEndsTurn ? 'ENCERRAR' : 'AVANÇAR'}</span>
        <span aria-hidden="true" className="mobile-next-phase-arrow">›</span>
      </button>
    </div>
  );
}

export const DuelPhaseStrip = memo(DuelPhaseStripView);
