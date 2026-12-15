import { usePlayerLabel } from '@/components/shared/player-name/PlayerName';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { applyArtFallback } from '@/features/duel/ocgcore/model';
import { boardCardArt, onBoardArtError } from '@/features/duel/utils/cardArt';
import { isFusionMonster } from '@/features/duel/utils/duelRules';
import type { DuelCard, DuelPlayerState, DuelTargetRef } from '@/features/duel/types/duel.types';

import { SleeveBack } from './DuelSleeves';

export type PileKind = 'graveyard' | 'banished' | 'extra' | 'field';

export interface PileModalState {
  owner: 'me' | 'opponent';
  kind: PileKind;
  inspectedIndex: number | null;
}

/** Painel de uma pilha (Cemitério, Banidas, Extra Deck, Zona de Campo) com o dossiê da carta. */
export function ArenaPileModal({
  pileModal,
  me,
  opponent,
  targets = [],
  onClose,
  onInspectIndex,
}: {
  pileModal: PileModalState | null;
  me: DuelPlayerState;
  opponent: DuelPlayerState;
  targets?: DuelTargetRef[];
  onClose: () => void;
  onInspectIndex: (index: number | null) => void;
}) {
  const cardNames = useCardNames();
  const playerLabel = usePlayerLabel(opponent.username, opponent.id);
  if (!pileModal) return null;
  const isMe = pileModal.owner === 'me';
  const player = isMe ? me : opponent;
  const kind = pileModal.kind;

  let title = '';
  let subtitle = '';
  let cards: DuelCard[] = [];

  if (kind === 'graveyard') {
    title = isMe ? 'Seu Cemitério' : `Cemitério de ${playerLabel}`;
    cards = Array.isArray(player.graveyard) ? player.graveyard.slice().reverse() : [];
    subtitle = `${cards.length} carta(s) no Cemitério. As cartas estão organizadas da mais recente para a mais antiga.`;
  } else if (kind === 'banished') {
    title = isMe ? 'Suas cartas banidas' : `Cartas banidas de ${playerLabel}`;
    cards = Array.isArray(player.banished) ? player.banished.slice().reverse() : [];
    subtitle = `${Number(player.banishedCount ?? cards.length)} carta(s) banida(s). Cartas banidas com a face para baixo pelo adversário permanecem ocultas.`;
  } else if (kind === 'extra') {
    title = isMe ? 'Seu Extra Deck' : `Extra Deck de ${playerLabel}`;
    if (!isMe) {
      subtitle = `${Number(player.extraDeckCount || 0)} carta(s) no Extra Deck. As cartas do Extra Deck rival permanecem ocultas.`;
      cards = [];
    } else {
      cards = Array.isArray(player.extraDeck) ? player.extraDeck : [];
      subtitle = `${cards.length} carta(s) no Extra Deck. Selecione uma carta para ver seus detalhes.`;
    }
  } else if (kind === 'field') {
    title = isMe ? 'Sua Zona de Campo' : `Zona de Campo de ${playerLabel}`;
    cards = player.field.fieldSpell ? [player.field.fieldSpell] : [];
    subtitle = cards.length ? 'Carta presente na Zona de Campo.' : 'A Zona de Campo está vazia.';
  }

  const candidateCard = pileModal.inspectedIndex != null ? (cards[pileModal.inspectedIndex] ?? null) : null;
  const inspected = candidateCard && !candidateCard.hidden && !(candidateCard.faceDown && !isMe) ? candidateCard : null;

  return (
    <div
      className="arena-pile-modal"
      id="arena-pile-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arena-pile-title"
      aria-describedby="arena-pile-subtitle"
    >
      <button type="button" className="arena-pile-backdrop" id="arena-pile-backdrop" aria-label="Fechar painel de zona" onClick={onClose} />
      <section className="arena-pile-panel">
        <header className="arena-pile-header">
          <div>
            <span className="eyebrow">METADUEL · ZONA DE JOGO</span>
            <h2 id="arena-pile-title">{title}</h2>
            <p id="arena-pile-subtitle">{subtitle}</p>
          </div>
          <button type="button" id="close-arena-pile" className="arena-pile-close" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="arena-pile-layout">
          <div id="arena-pile-grid" className="arena-pile-grid" data-pile-kind={kind} data-pile-owner={String(player.id)} aria-label="Cartas da zona">
            {kind === 'extra' && !isMe ? (
              <div className="arena-pile-empty">
                <span>◇</span>
                <strong>Extra Deck oculto</strong>
                <p>O adversário possui {Number(player.extraDeckCount || 0)} carta(s) nesta zona.</p>
              </div>
            ) : !cards.length ? (
              <div className="arena-pile-empty">
                <span>{kind === 'banished' ? '⦸' : kind === 'graveyard' ? '✥' : kind === 'field' ? '✦' : '◇'}</span>
                <strong>{kind === 'field' ? 'Zona de Campo vazia' : 'Nenhuma carta nesta zona'}</strong>
                <p>{kind === 'extra' ? 'Adicione monstros de Fusão ao seu Extra Deck pelo Deck Lab.' : 'As cartas aparecerão aqui durante a partida.'}</p>
              </div>
            ) : (
              cards.map((card, index) => {
                const hidden = Boolean(card.hidden || (card.faceDown && !isMe));
                const isExtra = kind === 'extra';
                const canSelect = isExtra && isFusionMonster(card);
                const label = hidden ? 'Carta colocada' : cardNames.name(card) || 'Carta sem nome';
                const isInspected = !hidden && pileModal.inspectedIndex === index;
                const targeted = kind === 'graveyard' && !hidden && Number.isInteger(card.index) && targets.some(t=>t.zone==='graveyard'&&t.ownerId===player.id&&t.slot===card.index);
                return (
                  <div key={`${card.instanceId ?? card.id ?? 'hidden'}-${index}`} className="arena-pile-entry">
                    <button
                      type="button"
                      className={`arena-pile-card${isExtra ? ' is-extra-card' : ''}${isExtra && !canSelect ? ' is-unavailable' : ''}${isInspected ? ' is-inspected' : ''}${targeted ? ' md-grave-target' : ''}`}
                      data-arena-inspect-index={!hidden ? index : undefined}
                      disabled={hidden}
                      aria-disabled={hidden || undefined}
                      title={targeted ? `${label} · Alvo do efeito` : label}
                      onClick={() => {
                        if (!hidden) onInspectIndex(index);
                      }}
                    >
                      <span className="arena-pile-card-art">
                        {hidden ? (
                          <SleeveBack side={isMe ? "own" : "opponent"} alt="Carta oculta" />
                        ) : card.imageUrl ? (
                          <img src={boardCardArt(card.imageUrl) ?? card.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => onBoardArtError(e.currentTarget, card)} />
                        ) : (
                          <span>✧</span>
                        )}
                      </span>
                      <span className="arena-pile-card-copy">
                        <strong>{label}</strong>
                        {targeted ? <small className="md-grave-target-label">ALVO DO EFEITO</small> : null}
                        {hidden ? (
                          <span>Informações ocultas</span>
                        ) : /monster/i.test(card.type ?? '') ? (
                          <span>
                            ATK {Number(card.atk ?? 0)} · DEF {Number(card.def ?? 0)}
                          </span>
                        ) : (
                          <span>{card.type || 'Carta'}</span>
                        )}
                        {isExtra ? <small>{canSelect ? 'Monstro de Fusão' : 'Apenas para inspeção'}</small> : null}
                      </span>
                    </button>
                    {isExtra && !hidden ? (
                      <button
                        type="button"
                        className="arena-pile-entry-info"
                        data-arena-inspect-index={index}
                        aria-label={`Ver informações de ${label}`}
                        onClick={() => onInspectIndex(index)}
                      >
                        ⓘ Detalhes
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
          <aside id="arena-pile-info" className="arena-pile-info" aria-live="polite">
            {!inspected ? (
              <div className="arena-pile-info-empty">
                <span aria-hidden="true">✧</span>
                <strong>Informações da carta</strong>
                <p>Clique em uma carta visível para ver sua imagem, atributos e efeito.</p>
              </div>
            ) : (
              <>
                <span className="arena-pile-info-kicker">DOSSIÊ DA CARTA</span>
                <div className="arena-pile-info-art">
                  {inspected.imageUrl ? (
                    <img src={inspected.imageUrl} alt={cardNames.name(inspected) || 'Carta'} loading="lazy" referrerPolicy="no-referrer" onError={e=>applyArtFallback(e.currentTarget,inspected.fallbackImageUrl)} />
                  ) : (
                    <span>✧</span>
                  )}
                </div>
                <h3>{cardNames.name(inspected) || 'Carta'}</h3>
                <div className="arena-pile-info-stats">
                  <span>ATK {inspected.atk == null ? '—' : Number(inspected.atk)}</span>
                  <span>DEF {inspected.def == null ? '—' : Number(inspected.def)}</span>
                </div>
                <div className="arena-pile-info-type">
                  {[inspected.attribute, inspected.race, inspected.type].filter(Boolean).join(' / ') || 'Carta'}
                </div>
                <p>{inspected.description || 'Esta carta não possui descrição disponível.'}</p>
              </>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
