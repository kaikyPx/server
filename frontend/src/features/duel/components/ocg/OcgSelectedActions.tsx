import type { DuelCard } from '@/features/duel/types/duel.types';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { ActionPrompt } from '@/features/duel/components/ActionPrompt';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ACTION_ICONS } from '@/features/duel/utils/duelIcons';
import { choiceArt, tileChoices, type Action, type CardRef, type Prompt, type Seat } from '@/features/duel/ocgcore/model';
import { actionIconSrc, describeChoice, noActionHint, type OcgChoice } from '@/features/duel/ocgcore/ocgActions';
import type { Names } from '@/features/duel/ocgcore/PromptPanel';

export type OcgSelection = { kind: 'hand' | 'monster' | 'spell'; card: DuelCard | null; ref: CardRef } | null;

/**
 * Botões da carta selecionada (ícones e textos da arena antiga) nas fases de ação.
 * Sem faixas: o que se resolve no campo é só marcado nas zonas.
 */
export function OcgSelectedActions({
  prompt,
  selection,
  offboard,
  names,
  opponentHasMonsters,
  isMyTurn,
  phase,
  ownSeat,
  send,
  choose,
}: {
  prompt: Prompt | null;
  selection: OcgSelection;
  offboard: OcgChoice[];
  names: Names;
  opponentHasMonsters: boolean;
  isMyTurn: boolean;
  phase: string;
  ownSeat: Seat;
  send: (action: Action) => void;
  choose: (choice: OcgChoice, card: DuelCard | null) => void;
}) {
  const cardNames = useCardNames();
  if (prompt?.kind !== 'idle' && prompt?.kind !== 'battlePrompt') return null;

  const actions = selection ? tileChoices(prompt, selection.ref) : [];
  const activations = actions.filter((c) => c.action.command === 'activate').length;
  const buttons = actions.map((choice, i) => {
    const look = describeChoice(choice, selection?.card ?? null, opponentHasMonsters, activations);
    return (
      <button
        key={i}
        type="button"
        className={`btn ${look.primary ? 'btn-primary' : 'btn-outline'} btn-small md-ocg-action`}
        data-ocg-command={String(choice.action.command)}
        title={look.hint}
        onClick={() => choose(choice, selection?.card ?? null)}
      >
        <DuelIcon src={actionIconSrc(look.icon)} className="md-action-icon" />
        <span className="md-ocg-action-copy">
          {look.label}
          {look.hint ? <small>{look.hint}</small> : null}
        </span>
      </button>
    );
  });

  const others = offboard.map((choice, i) => {
    const code = choice.option?.code ?? 0;
    const look = describeChoice(choice, null, opponentHasMonsters);
    return (
      <button key={`other-${i}`} type="button" className="btn btn-secondary btn-small md-offboard-action" onClick={() => send(choice.action)}>
        <img src={choiceArt(code, names)} alt="" referrerPolicy="no-referrer" />
        {choice.option?.label && choice.option.label !== 'Ativar efeito' ? choice.option.label : look.label} ·{' '}
        {cardNames.name(names[code]) || names[code]?.name || 'Carta'}
      </button>
    );
  });

  if (selection && !actions.length && selection.card && !(selection.card.hidden && selection.ref.controller !== ownSeat)) {
    const hint = noActionHint(selection.card, selection.kind, { isMyTurn, phase });
    return (
      <div className="ocg-context-actions">
        <ActionPrompt icon={DUEL_ACTION_ICONS.activateSpellTrap} tone="muted" title={hint.title} detail={hint.detail} />
        {others}
      </div>
    );
  }
  if (!buttons.length && !others.length) return null;
  return (
    <div className="ocg-context-actions">
      {buttons}
      {others}
    </div>
  );
}
