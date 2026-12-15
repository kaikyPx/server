import { PlayerName } from '@/components/shared/player-name/PlayerName';
import type { CSSProperties } from 'react';
import type { DuelCard } from '@/features/duel/types/duel.types';
import type { MirrorSide, MirrorSlot } from '@/features/duel/utils/choiceFieldLayout';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { SleeveBack } from '@/features/duel/components/board/DuelSleeves';

const ZONE_NAME = { monster: 'Monstros', spell: 'Magias/Armadilhas', fieldSpell: 'Zona de Campo' } as const;

interface MirrorProps {
  sides: MirrorSide[];
  selectedIds: string[];
  onPick: (choiceId: string) => void;
  onInfo: (card: Partial<DuelCard>) => void;
}

/** O que o jogador pode ver da carta: oculta só a do oponente virada para baixo. */
function visibility(slot: MirrorSlot, isViewer: boolean) {
  const card = slot.card;
  const faceDown = Boolean(card?.faceDown || card?.hidden || slot.candidate?.hidden);
  const known = Boolean(card?.imageUrl) && !card?.hidden && !slot.candidate?.hidden && (!faceDown || isViewer);
  return { faceDown, known };
}

function MirrorZoneSlot({
  slot,
  side,
  selected,
  onPick,
  onInfo,
}: {
  slot: MirrorSlot;
  side: MirrorSide;
  selected: boolean;
  onPick: (choiceId: string) => void;
  onInfo: (card: Partial<DuelCard>) => void;
}) {
  const cardNames = useCardNames();
  const { card, candidate } = slot;
  const { faceDown, known } = visibility(slot, side.isViewer);
  const isDefense = slot.zone === 'monster' && card?.position === 'defense';
  const name = known ? cardNames.name(card) || 'Carta' : faceDown ? 'Carta virada para baixo' : 'Carta';
  const where = slot.zone === 'fieldSpell' ? ZONE_NAME.fieldSpell : `${ZONE_NAME[slot.zone]} · zona ${slot.slot + 1}`;
  const classes = [
    'md-tm-zone',
    `is-${slot.zone}`,
    card ? 'is-occupied' : 'is-empty',
    candidate ? 'is-candidate' : card ? 'is-context' : '',
    selected ? 'is-selected' : '',
    isDefense ? 'is-defense' : '',
    faceDown ? 'is-face-down' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const art = !card ? (
    <span className="md-tm-placeholder" aria-hidden="true">✧</span>
  ) : (
    <span className="md-tm-card">
      {known ? <img className="md-tm-art" src={card.imageUrl ?? ''} alt="" referrerPolicy="no-referrer" draggable={false} /> : null}
      {faceDown ? <SleeveBack side={side.isViewer ? "own" : "opponent"} className={`md-tm-back${known ? ' is-peek' : ''}`} alt="" draggable={false} /> : null}
      {!known && !faceDown ? <span className="md-tm-noart">✧</span> : null}
    </span>
  );

  return (
    <div className={classes}>
      {candidate ? (
        <button
          type="button"
          className="md-tm-hit"
          aria-pressed={selected}
          aria-label={`${selected ? 'Selecionada: ' : 'Escolher '}${name} — ${where} de ${side.playerName}`}
          title={`${name} · ${where}`}
          onClick={() => onPick(String(candidate.choiceId))}
        >
          {art}
        </button>
      ) : (
        <span className="md-tm-hit" aria-label={card ? `${name} — ${where} (não é alvo)` : `${where} vazia`}>
          {art}
        </span>
      )}
      {card && known && slot.zone === 'monster' && !faceDown ? (
        <span className="md-tm-stat" aria-hidden="true">
          {isDefense ? `DEF ${Number(card.def ?? 0)}` : `ATK ${Number(card.atk ?? 0)}`}
        </span>
      ) : null}
      {selected ? <span className="md-tm-check" aria-hidden="true">✓</span> : null}
      {card && known ? (
        <button
          type="button"
          className="md-tm-info"
          aria-label={`Ver detalhes de ${name}`}
          title="Ver detalhes da carta"
          onClick={(event) => {
            event.stopPropagation();
            onInfo(card);
          }}
        >
          i
        </button>
      ) : null}
    </div>
  );
}

/** Recorte do campo de cada duelista com as zonas na mesma posição do tabuleiro. */
export function ChoiceFieldMirror({ sides, selectedIds, onPick, onInfo }: MirrorProps) {
  return (
    <div className={`md-tm-mirror${sides.length > 1 ? ' has-both-sides' : ''}`}>
      {sides.map((side) => {
        const hasField = Boolean(side.fieldSpell);
        return (
          <section
            key={side.ownerId}
            className={`md-tm-side ${side.isViewer ? 'is-own' : 'is-opponent'}`}
            style={{ '--tm-cols': hasField ? 6 : 5 } as CSSProperties}
            aria-label={side.isViewer ? 'Seu campo' : `Campo de ${side.playerName}`}
          >
            <header className="md-tm-side-label">
              <span>{side.isViewer ? 'SEU CAMPO' : <>CAMPO DE <PlayerName name={side.playerName} userId={side.ownerId}/></>}</span>
            </header>
            <div className="md-tm-grid">
              {side.rows.map((row) => (
                <div key={row.zone} className={`md-tm-row is-${row.zone}`}>
                  {hasField ? (
                    row.zone === 'spell' && side.fieldSpell ? (
                      <MirrorZoneSlot
                        slot={side.fieldSpell}
                        side={side}
                        selected={Boolean(side.fieldSpell.candidate && selectedIds.includes(String(side.fieldSpell.candidate.choiceId)))}
                        onPick={onPick}
                        onInfo={onInfo}
                      />
                    ) : (
                      <span className="md-tm-gap" aria-hidden="true" />
                    )
                  ) : null}
                  {row.slots.map((slot) => (
                    <MirrorZoneSlot
                      key={`${row.zone}-${slot.slot}`}
                      slot={slot}
                      side={side}
                      selected={Boolean(slot.candidate && selectedIds.includes(String(slot.candidate.choiceId)))}
                      onPick={onPick}
                      onInfo={onInfo}
                    />
                  ))}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
