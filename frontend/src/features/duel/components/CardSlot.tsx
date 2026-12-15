import { memo } from 'react';
import { cn } from '@/lib/utils';
import type { DuelCard } from '@/features/duel/types/duel.types';

interface CardSlotProps {
  card: DuelCard | null;
  zoneKind: 'monster' | 'spell';
  zoneLabel: string;
  isOpponent?: boolean;
  highlighted?: boolean;
  targetable?: boolean;
  onClick?: () => void;
}

/**
 * Slot memoizado no padrão visual 0.16.100 (monstros âmbar neon, magias turquesa neon,
 * proporção real 59/86, ocupadas em ouro, alvos em rosa neon).
 */
export const CardSlot = memo(function CardSlot({
  card,
  zoneKind,
  zoneLabel,
  highlighted = false,
  targetable = false,
  onClick,
}: CardSlotProps) {
  if (!card) {
    return (
      <div
        aria-label={`${zoneLabel} vazio`}
        className={cn(
          'flex aspect-[59/86] w-full items-center justify-center rounded-[4px] text-[9px] font-bold tracking-wider uppercase',
          zoneKind === 'monster' ? 'md-zone-monster text-[#f0c77b]/45' : 'md-zone-spell text-[#7ef7ec]/45',
          highlighted && 'ring-2 ring-[#7ecbff]',
        )}
      >
        {zoneLabel}
      </div>
    );
  }

  const isFaceDown = Boolean(card.faceDown || card.hidden);
  const isDefense = card.position === 'defense';

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex aspect-[59/86] w-full flex-col items-center justify-center overflow-hidden rounded-[4px] bg-[#060c14] p-0 transition-all cursor-pointer',
        targetable ? 'md-zone-targetable' : 'md-zone-occupied',
        highlighted && 'ring-2 ring-[#7cfb88]',
      )}
    >
      {isFaceDown ? (
        <div
          className={cn(
            'flex size-full items-center justify-center bg-gradient-to-br from-[#1f4a43] via-[#0a2024] to-[#061115]',
            isDefense && 'rotate-90 scale-75',
          )}
        >
          <img
            src="/assets/metaduel-emblem.svg"
            alt="Carta virada para baixo"
            className="size-7 opacity-85"
          />
        </div>
      ) : (
        <>
          <img
            src={card.imageUrl || '/assets/metaduel-emblem.svg'}
            alt={card.name || 'Carta'}
            referrerPolicy="no-referrer"
            className={cn(
              'size-full object-fill transition-transform',
              isDefense && 'rotate-90 scale-70',
            )}
          />
          {card.atk != null || card.def != null ? (
            <span className="absolute inset-x-0.5 bottom-0.5 rounded-xs bg-[#040a14]/90 px-1 py-0.5 text-center font-mono text-[9px] font-bold leading-none text-[#ffedb6]">
              {card.atk ?? '?'} / {card.def ?? '?'}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
});
