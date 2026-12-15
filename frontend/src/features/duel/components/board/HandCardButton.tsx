import { memo, type PointerEvent as ReactPointerEvent } from 'react';
import { CardInfoBadge } from '@/features/duel/components/board/CardInfoBadge';
import { equalProps } from '@/features/duel/components/board/boardMemo';
import { boardCardArt, onBoardArtError } from '@/features/duel/utils/cardArt';
import type { DuelCard } from '@/features/duel/types/duel.types';

const EMBLEM = '/assets/metaduel-emblem.svg';

export interface HandCardButtonProps {
  card: DuelCard;
  index: number;
  selected: boolean;
  /** Carta solta numa zona, aguardando a escolha da jogada (fica apagada na mão). */
  dragSource: boolean;
  playable: boolean;
  name: string;
  showInfoBadge: boolean;
  onPointerDown: (index: number, image: string, event: ReactPointerEvent<HTMLElement>) => void;
  onSelect: (index: number) => void;
  onOpenInfo: (card: DuelCard) => void;
}

/** Carta da sua mão. Memoizada: selecionar uma carta redesenha só ela e a que perdeu a seleção. */
function HandCardButtonView({
  card,
  index,
  selected,
  dragSource,
  playable,
  name,
  showInfoBadge,
  onPointerDown,
  onSelect,
  onOpenInfo,
}: HandCardButtonProps) {
  const art = boardCardArt(card.imageUrl) || EMBLEM;
  return (
    <button
      type="button"
      className={`hand-card${selected ? ' selected' : ''}${dragSource ? ' md-drag-source' : ''}${playable ? ' md-playable-card' : ''}`}
      onPointerDown={(event) => onPointerDown(index, art, event)}
      onClick={() => onSelect(index)}
    >
      <img src={art} alt={name || 'Carta'} referrerPolicy="no-referrer" draggable={false} onError={(e) => onBoardArtError(e.currentTarget, card)} />
      {showInfoBadge ? <CardInfoBadge card={card} label={name} onOpen={onOpenInfo} /> : null}
    </button>
  );
}

export const HandCardButton = memo(HandCardButtonView, equalProps<HandCardButtonProps>('card'));
