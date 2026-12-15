import type { DuelChoiceCandidate } from '@/features/duel/types/duel.types';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { CardArt } from '@/features/duel/components/decision/DecisionShell';

interface ListProps {
  candidates: DuelChoiceCandidate[];
  viewerId: number;
  selectedIds: string[];
  /** Escolha com seleção (várias cartas, ou junto do recorte do campo): o botão marca em vez de resolver. */
  selectable: boolean;
  isPosition: boolean;
  onClick: (candidate: DuelChoiceCandidate) => void;
}

/** Lista de cartas da escolha (mão, deck, cemitério, posições, ataque direto…). */
export function ChoiceCandidateList({ candidates, viewerId, selectedIds, selectable, isPosition, onClick }: ListProps) {
  const cardNames = useCardNames();
  return (
    <div className="card-choice-grid">
      {candidates.map((candidate) => {
        const card = candidate.card ?? {};
        const id = String(candidate.choiceId);
        const selected = selectedIds.includes(id);
        const position = isPosition ? String(candidate.option || candidate.choiceId).toLowerCase() : '';
        const label = candidate.label || (candidate.hidden ? 'Carta colocada' : cardNames.name(card) || 'Carta');
        const statLine = candidate.hidden
          ? 'Informações ocultas'
          : /monster/i.test(card.type ?? '')
            ? `ATK ${Number(card.atk ?? 0)} · DEF ${Number(card.def ?? 0)}`
            : card.type || 'Carta';
        const owner =
          candidate.ownerLabel || (Number(candidate.ownerId) === viewerId ? 'SUA CARTA' : 'CARTA DO OPONENTE');
        return (
          <button
            key={id}
            type="button"
            className={[
              'card-choice-option',
              candidate.hidden ? 'is-hidden-card' : '',
              selected ? 'is-selected' : '',
              position === 'defense' ? 'is-position-defense' : position === 'attack' ? 'is-position-attack' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={selectable ? selected : undefined}
            title={`${owner} · ${label}`}
            onClick={() => onClick(candidate)}
          >
            <span className="card-choice-art">
              <CardArt card={card} hidden={candidate.hidden} />
            </span>
            <span className="card-choice-copy">
              <small className="card-choice-owner">{owner}</small>
              <strong>{label}</strong>
              <small>{statLine}</small>
              {!candidate.hidden && Number(card.level ?? 0) > 0 ? <small>Nível {Number(card.level)}</small> : null}
            </span>
            <span className="card-choice-pick">
              {selectable
                ? selected
                  ? '✓ Selecionada'
                  : 'Selecionar'
                : isPosition
                  ? position === 'defense'
                    ? 'Em Defesa'
                    : 'Em Ataque'
                  : 'Escolher esta'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
