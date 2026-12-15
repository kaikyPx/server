import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useCallback, useMemo, useState } from 'react';
import type { DuelCard, DuelChoiceCandidate, DuelState } from '@/features/duel/types/duel.types';
import { CHOICE_LABELS, MULTI_SELECT_CHOICES } from '@/features/duel/utils/duelRules';
import { buildChoiceLayout } from '@/features/duel/utils/choiceFieldLayout';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { DUEL_ACTION_ICONS, DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';
import { DecisionShell, WaitNotice } from '@/features/duel/components/decision/DecisionShell';
import { ChoiceFieldMirror } from '@/features/duel/components/choice/ChoiceFieldMirror';
import { ChoiceCandidateList } from '@/features/duel/components/choice/ChoiceCandidateList';
import { ChoiceCardInfo } from '@/features/duel/components/choice/ChoiceCardInfo';
import '@/features/duel/styles/choice-field-mirror.css';

type SendAction = (action: Record<string, unknown>) => void;

/** Escolha pendente de cartas: RESOLVE_PENDING_CHOICE (legado: renderPendingChoice). */
export function PendingChoiceWindow({ view, onAction }: { view: DuelState; onAction: SendAction }) {
  const cardNames = useCardNames();
  const choice = view.pendingChoice;
  const [selection, setSelection] = useState<{ id: string; ids: string[] }>({ id: '', ids: [] });
  const [minimized, setMinimized] = useState(false);
  const [info, setInfo] = useState<{ choiceId: string; card: Partial<DuelCard> } | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);
  const candidates = useMemo(() => choice?.candidates ?? [], [choice?.candidates]);
  const layout = useMemo(() => buildChoiceLayout(view, candidates), [view, candidates]);

  if (!choice || view.status === 'finished') return null;

  if (choice.waiting) {
    return (
      <WaitNotice>
        <strong>{<PlayerName name={choice.playerName || 'O oponente'} userId={choice.playerId}/>}</strong> está escolhendo uma carta…
      </WaitNotice>
    );
  }

  // Os detalhes abertos valem só para a escolha atual.
  const infoCard = info?.choiceId === choice.id ? info.card : null;
  const openInfo = (card: Partial<DuelCard>) => setInfo({ choiceId: choice.id, card });
  const selectedIds = selection.id === choice.id ? selection.ids : [];
  const isMulti = MULTI_SELECT_CHOICES.includes(choice.type);
  const isPosition = ['special_summon_position', 'cyber_jar_position'].includes(choice.type);
  const hasMirror = layout.sides.length > 0;
  // Com o recorte do campo o toque só marca a carta; o "Confirmar" resolve (evita toque errado no celular).
  const selectable = isMulti || hasMirror;
  const sourceName = cardNames.name(choice.sourceCard) || (choice.type === 'flip_target' ? 'Efeito de Virar' : 'Efeito de busca');
  const [kicker, titleTemplate] = CHOICE_LABELS[choice.type] ?? ['ESCOLHA DE CARTA', 'Escolha de {source}'];
  const min = Number(choice.minSelect ?? 1);
  const max = isMulti ? Number(choice.maxSelect ?? (candidates.length || 1)) : 1;
  const canConfirm = isMulti
    ? selectedIds.length >= min && selectedIds.length <= max
    : selectedIds.length === 1;

  const pick = (choiceId: string) => {
    const next = selectedIds.includes(choiceId)
      ? selectedIds.filter((id) => id !== choiceId)
      : max === 1
        ? [choiceId]
        : selectedIds.length < max
          ? [...selectedIds, choiceId]
          : selectedIds;
    setSelection({ id: choice.id, ids: next });
  };
  const onListClick = (candidate: DuelChoiceCandidate) =>
    selectable ? pick(String(candidate.choiceId)) : onAction({ type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
  const confirm = () =>
    isMulti
      ? onAction({ type: 'RESOLVE_PENDING_CHOICE', choiceIds: selectedIds })
      : onAction({ type: 'RESOLVE_PENDING_CHOICE', choiceId: candidates.find((c) => String(c.choiceId) === selectedIds[0])?.choiceId });
  const decline = () => onAction({ type: 'RESOLVE_PENDING_CHOICE', decline: true });
  const declineNote =
    choice.type === 'attack_replay'
      ? 'O ataque já foi declarado. Escolha um novo alvo ou cancele sem atacar novamente.'
      : 'Efeito opcional · você pode recusar sem pagar custos.';
  const picked = selectedIds.length === 1 ? candidates.find((c) => String(c.choiceId) === selectedIds[0]) : undefined;
  const pickedLabel = picked ? picked.label || (picked.hidden ? 'Carta colocada' : cardNames.name(picked.card) || 'Carta') : '';

  return (
    <DecisionShell
      id="duel-card-choice-window"
      className={[
        'duel-card-choice-window',
        candidates.length <= 2 && !hasMirror ? 'is-compact-choice' : '',
        hasMirror ? 'is-field-mirror' : '',
        hasMirror && layout.sides.length > 1 ? 'has-both-sides' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      panelClassName="card-choice-window-panel"
      contentClassName="card-choice-window-content"
      minimizeId="minimize-duel-choice"
      icon={isPosition ? DUEL_ACTION_ICONS.changePosition : DUEL_ARENA_ICONS.cardInfo}
      kicker={kicker}
      title={titleTemplate.replace('{source}', sourceName)}
      subtitle={choice.prompt || 'Selecione uma carta válida para continuar.'}
      minimized={minimized}
      onMinimize={setMinimized}
      overlay={infoCard ? <ChoiceCardInfo card={infoCard} onClose={closeInfo} /> : null}
    >
      {hasMirror ? (
        <ChoiceFieldMirror sides={layout.sides} selectedIds={selectedIds} onPick={pick} onInfo={openInfo} />
      ) : null}
      {layout.others.length ? (
        <>
          {hasMirror ? <p className="md-tm-others-title">Outras opções</p> : null}
          <ChoiceCandidateList
            candidates={layout.others}
            viewerId={Number(view.viewerId)}
            selectedIds={selectedIds}
            selectable={selectable}
            isPosition={isPosition}
            onClick={onListClick}
          />
        </>
      ) : null}
      {!candidates.length ? (
        <div className="arena-pile-empty">
          <strong>Nenhuma carta válida</strong>
          <p>Não há opções para este efeito.</p>
        </div>
      ) : null}

      {selectable && candidates.length ? (
        <div className={`card-choice-footer${hasMirror ? ' md-tm-footer' : ''}`}>
          <span className="card-choice-selected-count md-choice-progress">
            {isMulti ? (
              <>
                <span className="md-prompt-progress" aria-hidden="true">
                  {Array.from({ length: Math.min(max, 10) }, (_, i) => (
                    <span key={i} className={i < selectedIds.length ? 'is-done' : ''} />
                  ))}
                </span>
                <span>
                  Selecionadas <strong>{selectedIds.length}/{max}</strong>
                  {min > 0 && selectedIds.length < min ? ` · escolha pelo menos ${min}` : ''}
                </span>
              </>
            ) : picked ? (
              <span>
                Alvo: <strong>{pickedLabel}</strong>
                {picked.ownerLabel ? <small className="md-tm-picked-zone"> · {picked.ownerLabel.toLocaleLowerCase('pt-BR')}</small> : null}
              </span>
            ) : (
              <span>Toque numa carta destacada para escolher o alvo.</span>
            )}
          </span>
          {choice.canDecline ? (
            <button type="button" className="btn btn-secondary" title={declineNote} onClick={decline}>
              {choice.declineLabel || 'Recusar efeito'}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!canConfirm} onClick={confirm}>
            Confirmar
          </button>
        </div>
      ) : choice.canDecline ? (
        <div className="card-choice-footer">
          <span className="card-choice-selected-count">{declineNote}</span>
          <button type="button" className="btn btn-secondary" onClick={decline}>
            {choice.declineLabel || 'Recusar efeito'}
          </button>
        </div>
      ) : null}
    </DecisionShell>
  );
}
