import type { DuelCard, DuelPlayerState, DuelState } from '@/features/duel/types/duel.types';
import { isFusionMonster, isMonster } from '@/features/duel/utils/duelRules';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ACTION_ICONS } from '@/features/duel/utils/duelIcons';

/** Origem da Magia que abriu o procedimento: mão, zona de Magias/Armadilhas ou Fusion Gate. */
export type SummonSpellSource =
  | { from: 'hand'; index: number }
  | { from: 'spell'; index: number }
  | { from: 'gate' };

export interface SummonWizard {
  type: 'fusion' | 'ritual';
  spell: SummonSpellSource;
  /** Fusão: índice no Extra Deck. Ritual: índice do Monstro de Ritual na mão. */
  targetIndex: number | null;
  /** Chaves `hand:<i>` ou `field:<slot>`. */
  materials: string[];
  position: 'attack' | 'defense';
}

interface SummonWizardWindowProps {
  view: DuelState;
  me: DuelPlayerState;
  wizard: SummonWizard;
  onChange: (wizard: SummonWizard) => void;
  onCancel: () => void;
  onAction: (action: Record<string, unknown>) => void;
}

function materialCard(me: DuelPlayerState, key: string): DuelCard | null {
  const [source, raw] = key.split(':');
  const index = Number(raw);
  if (source === 'hand') return me.hand[index] ?? null;
  if (source === 'field') return me.field.monsters[index] ?? null;
  return null;
}

const toMaterials = (keys: string[]) =>
  keys.map((key) => {
    const [source, index] = key.split(':');
    return { source, index: Number(index) };
  });

/** Assistente de Invocação-Fusão/Ritual (legado: renderSummonWizardActions). */
export function SummonWizardWindow({ view, me, wizard, onChange, onCancel, onAction }: SummonWizardWindowProps) {
  const cardNames = useCardNames();
  const isFusion = wizard.type === 'fusion';
  const hints = view.summonHints;
  const spellCard =
    wizard.spell.from === 'hand'
      ? me.hand[wizard.spell.index]
      : wizard.spell.from === 'spell'
        ? me.field.spells[wizard.spell.index]
        : null;
  const spellName = wizard.spell.from === 'gate' ? 'Fusion Gate' : cardNames.name(spellCard) || 'Magia';

  // Índices da mão reservados: a própria Magia e (no Ritual) o monstro-alvo.
  const reserved = new Set<number>();
  if (wizard.spell.from === 'hand') reserved.add(wizard.spell.index);
  if (!isFusion && wizard.targetIndex != null) reserved.add(wizard.targetIndex);

  const ritualTargetIndexes =
    wizard.spell.from === 'spell'
      ? hints?.ritualSpellSlots[String(wizard.spell.index)]
      : wizard.spell.from === 'hand'
        ? hints?.ritualSpellHand[String(wizard.spell.index)]
        : undefined;
  const targetOptions = isFusion
    ? (me.extraDeck ?? []).map((card, index) => ({ card, index })).filter(({ card }) => isFusionMonster(card))
    : (ritualTargetIndexes ?? [])
        .map((index) => ({ card: me.hand[index], index }))
        .filter((item): item is { card: DuelCard; index: number } => Boolean(item.card));

  const target = wizard.targetIndex == null ? null : targetOptions.find((o) => o.index === wizard.targetIndex)?.card ?? null;
  const fusionRecipe = isFusion && wizard.targetIndex != null ? hints?.fusionMaterials[String(wizard.targetIndex)] : undefined;
  const ritualLevel = !isFusion && target ? Number(target.level ?? 0) : 0;
  const selectedLevels = wizard.materials.reduce((sum, key) => sum + Number(materialCard(me, key)?.level ?? 0), 0);

  const handMaterials = me.hand
    .map((card, index) => ({ card, index }))
    .filter(({ card, index }) => isMonster(card) && !reserved.has(index));
  const fieldMaterials = me.field.monsters
    .map((card, index) => ({ card, index }))
    .filter((item): item is { card: DuelCard; index: number } => Boolean(item.card));

  const materialCount = wizard.materials.length;
  const recipeSatisfied = isFusion
    ? fusionRecipe
      ? fusionRecipe.minimum ? materialCount >= fusionRecipe.count : materialCount === fusionRecipe.count
      : materialCount >= 2
    : materialCount >= 1 && selectedLevels >= ritualLevel;
  const mainPhase = ['MAIN1', 'MAIN2'].includes(view.phase);
  const canConfirm = Boolean(target) && recipeSatisfied && mainPhase && !view.chain;

  const toggleMaterial = (key: string) => {
    const materials = wizard.materials.includes(key)
      ? wizard.materials.filter((item) => item !== key)
      : [...wizard.materials, key].slice(0, 5);
    onChange({ ...wizard, materials });
  };

  const confirm = () => {
    if (isFusion) {
      onAction({
        type: 'FUSION_SUMMON',
        extraIndex: wizard.targetIndex,
        fusionGate: wizard.spell.from === 'gate',
        fusionSpellHandIndex: wizard.spell.from === 'hand' ? wizard.spell.index : undefined,
        fusionSpellSlot: wizard.spell.from === 'spell' ? wizard.spell.index : undefined,
        materials: toMaterials(wizard.materials),
        position: wizard.position,
      });
    } else {
      onAction({
        type: 'RITUAL_SUMMON',
        ritualMonsterHandIndex: wizard.targetIndex,
        ritualSpellHandIndex: wizard.spell.from === 'hand' ? wizard.spell.index : undefined,
        ritualSpellSlot: wizard.spell.from === 'spell' ? wizard.spell.index : undefined,
        materials: toMaterials(wizard.materials),
        position: wizard.position,
      });
    }
  };

  const subtitle = !target
    ? isFusion
      ? `${wizard.spell.from === 'gate' ? 'Fusion Gate está ativo.' : `Você selecionou ${spellName}.`} Escolha um Monstro de Fusão do seu Extra Deck.`
      : `Magia: ${spellName}. Selecione um Monstro de Ritual compatível.`
    : isFusion
      ? `${wizard.spell.from === 'gate' ? 'Portal ativo' : `Magia: ${spellName}`}. Escolha os materiais para Invocar ${cardNames.name(target)}.`
      : `Magia: ${spellName}. Os materiais devem somar pelo menos Nível ${ritualLevel}.`;

  return (
    <div
      id="duel-summon-window"
      className="duel-summon-window"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duel-summon-title"
      aria-describedby="duel-summon-subtitle"
    >
      <section className="activation-window-panel summon-window-panel">
        <header className="activation-window-heading">
          <span className="activation-window-sigil has-icon" aria-hidden="true">
            <DuelIcon src={isFusion ? DUEL_ACTION_ICONS.fusionSummon : DUEL_ACTION_ICONS.ritualSummon} className="md-shell-icon" />
          </span>
          <div className="activation-window-heading-copy">
            <span className="eyebrow" id="duel-summon-kicker">
              {isFusion ? 'MAGIA DE FUSÃO · EXTRA DECK' : 'MAGIA DE RITUAL · MATERIAIS'}
            </span>
            <h2 id="duel-summon-title">{isFusion ? 'Invocação-Fusão' : 'Invocação-Ritual'}</h2>
            <p id="duel-summon-subtitle">{subtitle}</p>
          </div>
          <button type="button" className="summon-window-close" id="close-summon-window" aria-label="Fechar painel de invocação" onClick={onCancel}>
            ×
          </button>
        </header>
        <div className="activation-window-content summon-window-content" id="duel-summon-content">
          <div className="summon-wizard">
            <p>
              {isFusion
                ? wizard.spell.from === 'gate'
                  ? 'Fusion Gate está ativo: os materiais serão BANIDOS e o Campo permanecerá.'
                  : 'A Magia e os materiais só serão enviados ao Cemitério quando você confirmar a invocação.'
                : 'Selecione materiais da mão/campo cuja soma de Níveis seja igual ou superior ao Nível do monstro. A Magia só é consumida ao confirmar.'}
            </p>

            <label className="field-label" htmlFor="summon-target-select">
              {isFusion ? 'MONSTRO DE FUSÃO · SEU EXTRA DECK' : 'MONSTRO DE RITUAL · SUA MÃO'}
            </label>
            <select
              id="summon-target-select"
              className="wizard-select"
              value={wizard.targetIndex ?? ''}
              onChange={(event) =>
                onChange({
                  ...wizard,
                  targetIndex: event.target.value === '' ? null : Number(event.target.value),
                  materials: [],
                })
              }
            >
              <option value="">{isFusion ? 'Selecione um Monstro de Fusão' : 'Selecione o monstro indicado pela Magia'}</option>
              {targetOptions.map(({ card, index }) => (
                <option key={index} value={index}>
                  {isFusion ? `Seu Extra Deck · ${cardNames.name(card)}` : `Sua mão · ${cardNames.name(card)} · Nível ${Number(card.level ?? 0)}`}
                </option>
              ))}
            </select>
            {!targetOptions.length ? (
              <p className="muted">
                {isFusion ? 'Seu Extra Deck não possui Monstros de Fusão.' : 'Não há na mão um Monstro de Ritual compatível com esta Magia.'}
              </p>
            ) : null}

            {target ? (
              <>
                <div className="field-label">
                  {isFusion
                    ? `MATERIAIS · ${materialCount}/${fusionRecipe?.count ?? '?'}${fusionRecipe?.minimum ? '+' : ''} selecionado(s)`
                    : `MATERIAIS · Níveis ${selectedLevels} / ${ritualLevel}`}
                </div>
                <div className="summon-material-list">
                  {handMaterials.length + fieldMaterials.length === 0 ? (
                    <span className="muted">Não há monstros disponíveis para usar como materiais.</span>
                  ) : null}
                  {[
                    ...handMaterials.map(({ card, index }) => ({ key: `hand:${index}`, card, where: 'Sua mão' })),
                    ...fieldMaterials.map(({ card, index }) => ({ key: `field:${index}`, card, where: 'Seu campo' })),
                  ].map(({ key, card, where }) => (
                    <label key={key} className="summon-material-option md-choice-chip">
                      <input type="checkbox" checked={wizard.materials.includes(key)} onChange={() => toggleMaterial(key)} />
                      <span>
                        <strong>{card.faceDown && !card.name ? 'Monstro colocado' : cardNames.name(card)}</strong>
                        <br />
                        <small>Nível {Number(card.level ?? 0)} · {where}</small>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="summon-position-row" role="group" aria-label="Posição de invocação">
                  {(['attack', 'defense'] as const).map((position) => {
                    const selected = wizard.position === position;
                    return (
                      <button
                        key={position}
                        type="button"
                        className={`btn summon-position-btn summon-position-${position} ${
                          selected ? 'btn-primary active is-selected' : 'btn-outline'
                        }`}
                        aria-pressed={selected}
                        onClick={() => onChange({ ...wizard, position })}
                      >
                        <DuelIcon
                          src={position === 'attack' ? DUEL_ACTION_ICONS.summonAttack : DUEL_ACTION_ICONS.summonDefense}
                          className="md-action-icon"
                        />
                        {position === 'attack' ? 'Em Ataque' : 'Em Defesa'}
                        {selected ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}

            <div className="wizard-actions">
              {target ? (
                <button type="button" className="btn btn-primary" disabled={!canConfirm} onClick={confirm}>
                  {isFusion
                    ? wizard.spell.from === 'gate' ? 'Invocar com Fusion Gate' : 'Ativar Magia e Invocar por Fusão'
                    : 'Ativar Magia e Invocar por Ritual'}
                </button>
              ) : null}
              <button type="button" className="btn btn-outline" onClick={onCancel}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
