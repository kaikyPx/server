import { memo } from 'react';
import { DuelCounterBadge } from '@/features/duel/components/DuelCounterBadge';
import { CardInfoBadge } from '@/features/duel/components/board/CardInfoBadge';
import { equalProps } from '@/features/duel/components/board/boardMemo';
import { boardCardArt, onBoardArtError } from '@/features/duel/utils/cardArt';
import { DUEL_ACTION_ICONS } from '@/features/duel/utils/duelIcons';
import type { FieldRef } from '@/features/duel/ocgcore/visual';
import type { DuelCard } from '@/features/duel/types/duel.types';

import { SleeveBack } from './DuelSleeves';
import { attackDisplay } from './attackDisplay';

export interface BoardZoneButtonProps {
  card: DuelCard | null;
  kind: 'monster' | 'spell';
  index: number;
  isOpponent: boolean;
  /** Classes da zona (ocupada, selecionada, alvo, marcação da decisão) calculadas pelo tabuleiro. */
  className: string;
  dropRef: string;
  /** Zona no formato do OCGCore (contadores e marcação). */
  slot: FieldRef;
  name: string;
  /** Brilho de zona válida na decisão em andamento e a marca por cima dele. */
  glow: boolean;
  mark: 'attack' | 'picked' | null;
  showInfoBadge: boolean;
  blocked?: boolean;
  relationLabel?: string;
  onZoneClick: (kind: 'monster' | 'spell', index: number, isOpponent: boolean) => void;
  onOpenInfo: (card: DuelCard) => void;
}

/**
 * Uma zona de monstro ou de magia/armadilha. Memoizada: só redesenha quando a própria carta ou a
 * marcação dela muda, e não a cada toque em outra parte do tabuleiro.
 */
function BoardZoneButtonView({
  card,
  kind,
  index,
  isOpponent,
  className,
  dropRef,
  slot,
  name,
  glow,
  mark,
  showInfoBadge,
  blocked, relationLabel,
  onZoneClick,
  onOpenInfo,
}: BoardZoneButtonProps) {
  const isHidden = !card || Boolean(card.faceDown) || Boolean(card.hidden);
  const isDefense = kind === 'monster' && card && (card.position || 'attack') === 'defense';
  const art = boardCardArt(card?.imageUrl);
  const attack = kind === 'monster' && !isHidden && !isDefense ? attackDisplay(card) : null;

  return (
    <button
      type="button"
      className={className}
      data-drop-ref={dropRef}
      title={blocked?'Zona bloqueada por efeito':`${card && !isHidden ? name || 'Carta' : card ? 'Carta virada para baixo' : 'Zona vazia'}${relationLabel?' · Vínculo '+relationLabel:''}`}
      onClick={() => onZoneClick(kind, index, isOpponent)}
    >
      {card && !isHidden ? (
        <>
          {art ? (
            <img src={art} alt={name || 'Carta'} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={(e) => onBoardArtError(e.currentTarget, card)} />
          ) : (
            <small>{name}</small>
          )}
          {kind === 'monster' ? (
            <>
              <span className="zone-atk">{isDefense ? `DEF ${Number(card.def ?? 0)}` : attack?.color ? (
                <span style={{ color: attack.color }} title={attack.label} aria-label={attack.label}>{`ATK ${Number(card.atk ?? 0)}`}</span>
              ) : `ATK ${Number(card.atk ?? 0)}`}</span>
              <span className="zone-position">{isDefense ? 'DEFESA' : 'ATAQUE'}</span>
            </>
          ) : null}
          {showInfoBadge ? <CardInfoBadge card={card} label={name} onOpen={onOpenInfo} /> : null}
        </>
      ) : card ? (
        <>
          {!isOpponent && art ? (
            // Sua carta virada para baixo: o verso fica por cima, semitransparente, deixando ver qual é a carta.
            <>
              <img className="zone-own-facedown" src={art} alt={name || 'Sua carta colocada'} referrerPolicy="no-referrer" onError={(e) => onBoardArtError(e.currentTarget, card)} />
              <SleeveBack side="own" className="zone-card-back zone-own-facedown-back" alt="" aria-hidden="true" draggable={false} />
            </>
          ) : (
            <SleeveBack side={isOpponent ? "opponent" : "own"} className="zone-card-back" alt="Carta virada para baixo" draggable={false} />
          )}
          <span className="zone-back-glint" aria-hidden="true">✦</span>
          {!isOpponent && !card.hidden && showInfoBadge ? <CardInfoBadge card={card} label={name} onOpen={onOpenInfo} /> : null}
        </>
      ) : (
        <span className="zone-placeholder">✧</span>
      )}
      {blocked ? <span className="md-visual-zone-lock" aria-label="Zona bloqueada">⊘ <small>Bloqueada</small></span> : null}
      {relationLabel ? <span className="md-visual-relation" aria-label={`Vínculo ${relationLabel}`}>↔ {relationLabel}</span> : null}
      {card && !isHidden ? <DuelCounterBadge card={card} slot={slot} /> : null}
      {glow ? (
        <>
          <span className="md-zone-glow" aria-hidden="true" />
          {mark === 'attack' ? (
            <span className="md-zone-mark is-attack" aria-hidden="true">
              <img src={DUEL_ACTION_ICONS.attack} alt="" draggable={false} />
            </span>
          ) : mark === 'picked' ? (
            <span className="md-zone-mark is-picked" aria-hidden="true">✓</span>
          ) : null}
        </>
      ) : null}
    </button>
  );
}

export const BoardZoneButton = memo(BoardZoneButtonView, equalProps<BoardZoneButtonProps>('card', 'slot'));
