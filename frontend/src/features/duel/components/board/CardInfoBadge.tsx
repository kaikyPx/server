import type { DuelCard } from '@/features/duel/types/duel.types';

/** "i" no canto da carta (celular): abre o painel da carta sem selecionar nem jogar. */
export function CardInfoBadge({
  card,
  label,
  onOpen,
}: {
  card: DuelCard;
  label: string;
  onOpen: (card: DuelCard) => void;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      className="md-card-info-badge"
      aria-label={`Ver detalhes de ${label || 'carta'}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onOpen(card);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        onOpen(card);
      }}
    >
      i
    </span>
  );
}
