import { useEffect, useRef } from 'react';
import type { DuelCard } from '@/features/duel/types/duel.types';
import { useCardNames } from '@/components/shared/card-names/useCardNames';

/** Detalhes de uma carta do recorte, por cima da janela de escolha (o inspetor do tabuleiro fica atrás dela). */
export function ChoiceCardInfo({ card, onClose }: { card: Partial<DuelCard>; onClose: () => void }) {
  const cardNames = useCardNames();
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const isMonster = /monster/i.test(card.type ?? '') || card.atk != null;
  const name = cardNames.name(card) || 'Carta';
  const description = cardNames.description(card);
  const meta = [
    card.type,
    Number(card.level ?? 0) > 0 ? `Nível ${Number(card.level)}` : null,
    card.race,
    card.attribute,
  ].filter(Boolean);

  return (
    <div className="md-tm-info-layer" role="dialog" aria-modal="true" aria-label={`Detalhes de ${name}`} onClick={onClose}>
      <article className="md-tm-info-card" onClick={(event) => event.stopPropagation()}>
        <button ref={closeRef} type="button" className="md-tm-info-close" aria-label="Fechar detalhes" onClick={onClose}>
          ×
        </button>
        <div className="md-tm-info-art">
          {card.imageUrl ? <img src={card.imageUrl} alt={name} referrerPolicy="no-referrer" draggable={false} /> : <span>✧</span>}
        </div>
        <div className="md-tm-info-copy">
          <h3>{name}</h3>
          {meta.length ? <small className="md-tm-info-meta">{meta.join(' · ')}</small> : null}
          {isMonster ? (
            <div className="md-tm-info-stats">
              <span>ATK {card.atk ?? '—'}</span>
              <span>DEF {card.def ?? '—'}</span>
              {card.position ? <span>{card.position === 'defense' ? 'Em Defesa' : 'Em Ataque'}</span> : null}
            </div>
          ) : null}
          <p>{description || 'Sem descrição disponível para esta carta.'}</p>
        </div>
      </article>
    </div>
  );
}
