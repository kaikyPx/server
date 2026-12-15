import { memo } from 'react';
import type { CardNameLookup } from '@/components/shared/card-names/useCardNames';
import { equalProps } from '@/features/duel/components/board/boardMemo';
import { applyArtFallback } from '@/features/duel/ocgcore/model';
import type { DuelCard } from '@/features/duel/types/duel.types';

export interface DuelCardInspectorProps {
  card: DuelCard | null;
  cardNames: CardNameLookup;
  /** Celular/toque: o painel abre pelo "i" e recolhe em vez de fechar. */
  compact: boolean;
  open: boolean;
  onClose: () => void;
}

/** Painel da carta inspecionada (arte grande, ATK/DEF, tipo e efeito). */
function DuelCardInspectorView({ card, cardNames, compact, open, onClose }: DuelCardInspectorProps) {
  const hasCard = Boolean(card);
  const className = [
    'card-inspector',
    hasCard ? 'inspector-has-card' : '',
    compact && hasCard ? (open ? 'mdm-info-open' : 'mdm-info-closed inspector-dismissed') : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <aside
      className={className}
      id="duel-card-inspector"
      data-selection-key={card ? String(card.instanceId ?? card.id) : undefined}
      aria-live="polite"
    >
      <button type="button" id="inspector-mobile-close" aria-label="Fechar informações da carta" title="Fechar informações" onClick={onClose}>
        ×
      </button>
      <div className="inspector-art" id="inspector-art">
        {card?.imageUrl ? (
          <img src={card.imageUrl} alt={cardNames.name(card) || 'Carta'} referrerPolicy="no-referrer" onError={(e) => applyArtFallback(e.currentTarget, card.fallbackImageUrl)} />
        ) : (
          <span>✧</span>
        )}
      </div>
      <div className="inspector-stat-line">
        <span id="inspector-atk">ATK {card?.atk != null ? card.atk : '—'}</span>
        <span id="inspector-def">DEF {card?.def != null ? card.def : '—'}</span>
      </div>
      <div className="inspector-type" id="inspector-type">{card?.type || 'Selecione uma carta'}</div>
      <h3 id="inspector-name">{cardNames.name(card) || 'Painel da carta'}</h3>
      <p id="inspector-description">
        {cardNames.description(card) || 'Selecione uma carta da mão ou do campo para ver sua imagem, atributos e descrição nesta área.'}
      </p>
    </aside>
  );
}

export const DuelCardInspector = memo(DuelCardInspectorView, equalProps<DuelCardInspectorProps>('card'));
