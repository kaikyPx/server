import { memo } from 'react';
import { DuelCounterBadge } from '@/features/duel/components/DuelCounterBadge';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { equalProps } from '@/features/duel/components/board/boardMemo';
import { boardCardArt, onBoardArtError } from '@/features/duel/utils/cardArt';
import type { FieldRef } from '@/features/duel/ocgcore/visual';
import type { DuelCard } from '@/features/duel/types/duel.types';

import { SleeveBack } from './DuelSleeves';

/** Pilhas dos dois lados do campo (o id é o mesmo do elemento no DOM). */
export type PileId =
  | 'opponent-deck-zone'
  | 'opponent-grave-zone'
  | 'opponent-banished-zone'
  | 'opponent-field-zone'
  | 'opponent-extra-zone'
  | 'own-field-zone'
  | 'own-extra-zone'
  | 'own-grave-zone'
  | 'own-banished-zone'
  | 'own-deck-zone';

export interface PileZoneProps {
  id: PileId;
  className: string;
  count: number;
  label: string;
  glyph?: string;
  /** Ícone da pilha: grande quando vazia, selo no canto quando tem carta. */
  icon?: string;
  cardBack?: boolean;
  topCard?: DuelCard | null;
  counterSlot?: FieldRef;
  relationLabel?:string;
  reversed?:boolean;
  onInspect: (id: PileId) => void;
}

function PileZoneView({ id, className, count, label, glyph, icon, cardBack, topCard, counterSlot, relationLabel, reversed, onInspect }: PileZoneProps) {
  const isKnownCard = Boolean(topCard && !topCard.hidden && !topCard.faceDown && !cardBack);
  const showCardBack = (cardBack && count > 0) || (Boolean(topCard) && !isKnownCard);
  const art = isKnownCard ? boardCardArt(topCard?.imageUrl) : null;
  return (
    <button
      type="button"
      className={`arena-special-zone ${className} ${count > 0 || topCard ? 'is-occupied' : 'is-empty'}`}
      id={id}
      data-drop-ref={counterSlot ? `${counterSlot.controller}:${counterSlot.location}:${counterSlot.sequence}` : undefined}
      onClick={() => onInspect(id)}
    >
      <span className={`arena-zone-art ${topCard ? 'has-card' : 'is-empty'}`}>
        {showCardBack ? (
          <SleeveBack side={id.startsWith("opponent-") ? "opponent" : "own"} className="arena-zone-cardback" alt="" draggable={false} />
        ) : art && topCard ? (
          <img className="arena-zone-card-art" src={art} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={(e) => onBoardArtError(e.currentTarget, topCard)} />
        ) : icon ? (
          <DuelIcon src={icon} className="arena-zone-icon" />
        ) : (
          <span className="arena-zone-glyph">{glyph ?? '▤'}</span>
        )}
      </span>
      {icon && (showCardBack || isKnownCard) ? <DuelIcon src={icon} className="arena-zone-badge" /> : null}
      {counterSlot ? <DuelCounterBadge card={topCard} slot={counterSlot} /> : null}
      {relationLabel?<span className="md-visual-relation" aria-label={`Vínculo ${relationLabel}`}>↔ {relationLabel}</span>:null}
      {reversed?<span className="md-visual-deck-reversed" aria-label="Deck invertido">↻</span>:null}
      <span className="arena-zone-count">{count}</span>
      <span className="arena-zone-label">{label}</span>
    </button>
  );
}

/** Pilha do campo (Deck, Extra, Cemitério, Banidas, Zona de Campo). Redesenha só quando muda. */
export const PileZone = memo(PileZoneView, equalProps<PileZoneProps>('topCard', 'counterSlot'));
