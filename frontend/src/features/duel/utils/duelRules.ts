// Regras de interface do duelo portadas do legado (public/js/app.js: uiCan*, canUiChainRespond).
// Servem apenas para decidir quais botões mostrar: o servidor (applyAction) valida toda jogada.
import type {
  DuelCard,
  DuelChain,
  DuelPlayerState,
  DuelState,
  EffectDefinition,
} from '@/features/duel/types/duel.types';

export const EGYPTIAN_GOD_IDS = [10000020, 10000000, 10000010];
export const GATE_GUARDIAN_ID = 25833572;
export const HARPIE_LADY_SISTERS_ID = 12206212;
export const WALL_SHADOW_ID = 63162310;
export const LON_SPIRIT_IDS = [31829185, 40916023, 12800777, 13522325, 76305638, 77527210];
const FUSION_GATE_ID = 33550694;

export function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export interface EffectIndex {
  byId: Map<number, EffectDefinition>;
  byName: Map<string, EffectDefinition>;
}

export function buildEffectIndex(catalog: EffectDefinition[] | undefined): EffectIndex {
  const byId = new Map<number, EffectDefinition>();
  const byName = new Map<string, EffectDefinition>();
  for (const def of catalog ?? []) {
    for (const id of def.ids) if (!byId.has(id)) byId.set(id, def);
    for (const name of def.names) if (!byName.has(name)) byName.set(name, def);
  }
  return { byId, byName };
}

export function effectFor(index: EffectIndex, card: Partial<DuelCard> | null | undefined) {
  if (!card) return null;
  const id = Number(card.id);
  if (Number.isFinite(id) && index.byId.has(id)) return index.byId.get(id) ?? null;
  return index.byName.get(normalizeText(card.name)) ?? null;
}

export const isMonster = (card?: Partial<DuelCard> | null) => /monster/i.test(card?.type ?? '');
export const isTrap = (card?: Partial<DuelCard> | null) => /trap|armadilha/i.test(card?.type ?? '');
export const isSpell = (card?: Partial<DuelCard> | null) =>
  /spell|magia/i.test(card?.type ?? '') && !isTrap(card);

export function isFieldSpell(card?: Partial<DuelCard> | null) {
  if (!isSpell(card)) return false;
  return (
    ['field', 'campo'].includes(normalizeText(card?.race)) ||
    /\bfield spell\b|magia de campo/i.test(card?.type ?? '')
  );
}

export type SummonSpellKind = 'fusion' | 'ritual' | null;

/** Magia de Fusão/Ritual segundo o servidor (summon.rules.js), na mão ou baixada no campo. */
export function summonSpellKind(view: DuelState, source: 'hand' | 'spell', index: number): SummonSpellKind {
  const hints = view.summonHints;
  if (!hints) return null;
  if (source === 'hand') {
    if (hints.fusionSpellHand.includes(index)) return 'fusion';
    return String(index) in hints.ritualSpellHand ? 'ritual' : null;
  }
  if (hints.fusionSpellSlots.includes(index)) return 'fusion';
  return String(index) in hints.ritualSpellSlots ? 'ritual' : null;
}

export function activeFusionGate(view: DuelState) {
  return Object.values(view.players).some((player) => {
    const card = player.field.fieldSpell;
    return Boolean(card && Number(card.id) === FUSION_GATE_ID && !card.faceDown && card.activated);
  });
}

export const isFusionMonster = (card?: Partial<DuelCard> | null) =>
  isMonster(card) && /fusion/i.test(card?.type ?? '');
export const isRitualMonster = (card?: Partial<DuelCard> | null) =>
  isMonster(card) && /ritual/i.test(card?.type ?? '');

/** Monstros que não podem ser Invocados-Normal da mão (Extra Deck, Ritual, procedimentos exclusivos). */
export function isGateGuardianCard(card?: Partial<DuelCard> | null) {
  const name = normalizeText(card?.name);
  return (
    Number(card?.id) === GATE_GUARDIAN_ID ||
    ['gate guardian', 'guardiao do portao', 'guardiao do portal'].includes(name)
  );
}

export function isHarpieLadySistersCard(card?: Partial<DuelCard> | null) {
  const name = normalizeText(card?.name);
  return (
    Number(card?.id) === HARPIE_LADY_SISTERS_ID ||
    ['harpie lady sisters', 'irmas de lady harpia'].includes(name)
  );
}

export function isMothEvolutionCard(def?: EffectDefinition | null) {
  return def?.key === 'larvae_moth' || def?.key === 'great_moth';
}

export function isNormalSummonable(card?: Partial<DuelCard> | null, def?: EffectDefinition | null) {
  if (!isMonster(card) || /(fusion|synchro|xyz|link|ritual)/i.test(card?.type ?? '')) return false;
  if (LON_SPIRIT_IDS.includes(Number(card?.id))) return false;
  if (isGateGuardianCard(card) || isHarpieLadySistersCard(card) || isMothEvolutionCard(def)) return false;
  if (Number(card?.id) === WALL_SHADOW_ID || normalizeText(card?.name) === 'wall shadow') return false;
  if (def?.toonMonster) return false;
  return true;
}

export function requiredTributes(card: Partial<DuelCard>, me: DuelPlayerState, toon = false, def?: EffectDefinition | null) {
  const level = Number(card.level ?? 0);
  const required = toon
    ? Number(def?.toonTributeCount ?? 0)
    : EGYPTIAN_GOD_IDS.includes(Number(card.id))
      ? 3
      : level >= 7
        ? 2
        : level >= 5
          ? 1
          : 0;
  return Math.max(0, required - (!toon && me.soulExchangeActive && required > 0 ? 1 : 0));
}

export function getMe(view: DuelState): DuelPlayerState | undefined {
  return view.players[String(view.viewerId)] ?? Object.values(view.players).find((p) => p.isMe);
}

export function getOpponent(view: DuelState): DuelPlayerState | undefined {
  return Object.values(view.players).find((p) => Number(p.id) !== Number(view.viewerId));
}

/** Uma decisão bloqueante (corrente, escolha, oferenda, revelação) impede ações livres. */
export function hasBlockingDecision(view: DuelState) {
  return Boolean(
    view.chain ||
      view.pendingChoice ||
      view.pendingOfferingSummon ||
      view.pendingActivationReveal ||
      view.finalPhaseWindow,
  );
}

export function canActFreely(view: DuelState) {
  if(view.engine==='server') return false; // OCGCore prompts are the sole action source.
  return (
    view.status === 'active' &&
    Number(view.activePlayerId) === Number(view.viewerId) &&
    !hasBlockingDecision(view)
  );
}

const isMainPhase = (view: DuelState) => ['MAIN1', 'MAIN2'].includes(String(view.phase).toUpperCase());

export function canNormalSummon(
  card: DuelCard,
  me: DuelPlayerState,
  view: DuelState,
  def?: EffectDefinition | null,
) {
  if (!canActFreely(view) || !isMainPhase(view) || !isNormalSummonable(card, def)) return false;
  if (me.normalSummoned) return false;
  const ownMonsters = me.field.monsters.filter(Boolean).length;
  const tributes = requiredTributes(card, me);
  return ownMonsters >= tributes && (ownMonsters < 5 || tributes > 0);
}

export function canToonSummon(handIndex: number, view: DuelState) {
  if (!canActFreely(view) || !isMainPhase(view)) return false;
  return String(handIndex) in (view.summonHints?.toonSummonHand ?? {});
}

export function canGateGuardianSummon(handIndex: number, view: DuelState) {
  if (!canActFreely(view) || !isMainPhase(view)) return false;
  return (view.summonHints?.gateGuardianHand ?? []).includes(handIndex);
}

export function canMothEvolutionSummon(handIndex: number, view: DuelState) {
  if (!canActFreely(view) || !isMainPhase(view)) return false;
  return (view.summonHints?.mothEvolutionHand ?? []).includes(handIndex);
}

export function canSelfSpecialSummon(handIndex: number, view: DuelState) {
  if (!canActFreely(view) || !isMainPhase(view)) return false;
  return (view.summonHints?.selfSpecialSummonHand ?? []).includes(handIndex);
}

export function lonSpiritHintFor(handIndex: number, view: DuelState) {
  return view.summonHints?.lonSpiritHand?.[String(handIndex)] ?? null;
}

export function handMonsterEffectFor(handIndex: number, view: DuelState) {
  if (!canActFreely(view) || !isMainPhase(view)) return null;
  return view.summonHints?.handEffectMonsters?.[String(handIndex)] ?? null;
}

export function canSetSpellTrap(card: DuelCard, me: DuelPlayerState, view: DuelState) {
  if (!(isSpell(card) || isTrap(card)) || !canActFreely(view) || !isMainPhase(view)) return false;
  return isFieldSpell(card) || me.field.spells.some((slot) => !slot);
}

export function canActivateHandSpell(
  card: DuelCard,
  me: DuelPlayerState,
  view: DuelState,
  def: EffectDefinition | null,
  handIndex: number,
) {
  if (!isSpell(card) || !canActFreely(view)) return false;
  const main = isMainPhase(view);
  const battleQuick = view.phase === 'BATTLE' && def?.kind === 'spell' && def.quick;
  const standbyCurse = view.phase === 'STANDBY' && def?.key === 'curse_of_fiend';
  if (!main && !battleQuick && !standbyCurse) return false;
  if (!isFieldSpell(card) && me.field.spells.every(Boolean)) return false;
  if (isFieldSpell(card)) return main;
  const summonKind = summonSpellKind(view, 'hand', handIndex);
  if (summonKind === 'fusion') return main && (me.extraDeck ?? []).some(isFusionMonster);
  if (summonKind === 'ritual') return main && (view.summonHints?.ritualSpellHand[String(handIndex)] ?? []).length > 0;
  if (!def || def.kind !== 'spell' || ['attack', 'summon', 'negate'].includes(def.timing)) return false;
  return !(view.phase === 'BATTLE' && !def.quick);
}

/** Ativar Magia/Armadilha já posicionada na zona de Magias/Armadilhas, fora de corrente. */
export function canActivateSetCard(card: DuelCard, view: DuelState, def: EffectDefinition | null) {
  if (!def || !canActFreely(view) || def.triggerOnly) return false;
  if (card.faceDown) {
    if (def.kind === 'trap') return Number(card.setTurn ?? view.turn) < Number(view.turn) && def.timing === 'any';
    if (def.kind !== 'spell') return false;
    if (def.quick && Number(card.setTurn ?? view.turn) >= Number(view.turn)) return false;
    return isMainPhase(view) || (def.quick && view.phase === 'BATTLE');
  }
  // Face para cima: apenas efeitos ignição de cartas contínuas já ativadas.
  return Boolean(card.activated) && def.continuous && def.timing === 'main' && isMainPhase(view) && def.target !== 'none';
}

const NON_IGNITION_TIMINGS = [
  'attack', 'summon', 'negate', 'flip', 'trigger', 'continuous',
  'specialSummon', 'positionChange', 'battleDamage', 'battle',
];
const REPEATABLE_MONSTER_EFFECTS = [
  'cannon_soldier', 'catapult_turtle', 'the_little_swordsman_of_aile',
  'obelisk_the_tormentor', 'the_winged_dragon_of_ra', 'jowgen_the_spiritualist',
];

export function canActivateFieldMonsterEffect(card: DuelCard, view: DuelState, def: EffectDefinition | null) {
  if (!canActFreely(view) || card.faceDown || card.hidden) return false;
  if (!def || def.kind !== 'monster' || def.triggerOnly) return false;
  if (NON_IGNITION_TIMINGS.includes(def.timing)) return false;
  if (Number(card.effectUsedTurn) === Number(view.turn) && !REPEATABLE_MONSTER_EFFECTS.includes(def.key)) return false;
  const standby = view.phase === 'STANDBY' && (def.key === 'blast_juggler' || def.timing === 'standby');
  return isMainPhase(view) || standby;
}

export function canChangePosition(card: DuelCard, view: DuelState) {
  return (
    canActFreely(view) &&
    isMainPhase(view) &&
    !card.summonedThisTurn &&
    !card.hasAttacked &&
    !card.positionChangedThisTurn
  );
}

export function canAttack(card: DuelCard, view: DuelState) {
  return (
    canActFreely(view) &&
    view.phase === 'BATTLE' &&
    !card.faceDown &&
    (card.position ?? 'attack') === 'attack' &&
    !card.hasAttacked
  );
}

export type ChainSource = 'hand' | 'spell' | 'monster';

/** Porta genérica de canUiChainRespond: velocidade, origem e turno de colocação. */
export function canChainRespond(
  card: DuelCard,
  source: ChainSource,
  chain: DuelChain,
  view: DuelState,
  me: DuelPlayerState,
  def: EffectDefinition | null,
) {
  if (!def || def.speed < Number(chain.topSpeed || 0)) return false;
  const myTurn = Number(view.activePlayerId) === Number(view.viewerId);
  if (def.key === 'ring_of_destruction' && myTurn) return false;
  if (source === 'hand') {
    if (def.key === 'kuriboh') {
      const ctx = chain.context ?? {};
      return def.quick && ctx.kind === 'attack' && Number(ctx.playerId) !== Number(view.viewerId) && !myTurn;
    }
    if (!def.quick || def.kind !== 'spell' || !myTurn) return false;
    return isFieldSpell(card) || me.field.spells.some((slot) => !slot);
  }
  if (source === 'spell') {
    if (Number(card.setTurn ?? view.turn) >= Number(view.turn)) return false;
    if (card.faceDown) return def.kind === 'trap' || (def.kind === 'spell' && def.quick);
    return def.kind === 'spell' && def.quick;
  }
  if (!def.quick || def.kind !== 'monster' || card.faceDown) return false;
  return !(
    !['sanga_of_the_thunder', 'kazejin', 'suijin'].includes(def.key) &&
    Number(card.effectUsedTurn) === Number(view.turn)
  );
}

/** Porta genérica de canUiFinalPhaseActivate. */
export function canFinalPhaseActivate(card: DuelCard, source: ChainSource, view: DuelState, def: EffectDefinition | null) {
  if (!def) return false;
  if (def.key === 'mushroom_man_2') return source === 'monster' && !card.faceDown && view.phase === 'END';
  if (def.timing !== 'any') return false;
  const myTurn = Number(view.activePlayerId) === Number(view.viewerId);
  if (source === 'hand') return def.kind === 'spell' && def.quick && myTurn;
  if (source === 'spell') {
    if (Number(card.setTurn ?? view.turn) >= Number(view.turn)) return false;
    if (card.activated && def.continuous) return false;
    if (card.faceDown) return def.kind === 'trap' || (def.kind === 'spell' && def.quick);
    return def.kind === 'spell' && def.quick;
  }
  return def.kind === 'monster' && def.quick && !card.faceDown && Number(card.effectUsedTurn) !== Number(view.turn);
}

export const MULTI_SELECT_CHOICES = [
  'effect_multi_target',
  'effect_multi_choice',
  'hand_limit_discard',
  'psv_forced_requisition',
];

export const CHOICE_LABELS: Record<string, [string, string]> = {
  flip_target: ['EFEITO DE VIRAR · ESCOLHA DE ALVO', 'Efeito de {source}'],
  position_effect_target: ['EFEITO DE MUDANÇA DE POSIÇÃO · ESCOLHA DE ALVO', 'Efeito de {source}'],
  special_summon_position: ['INVOCAÇÃO-ESPECIAL · ESCOLHA DE POSIÇÃO', 'Posição de {source}'],
  cyber_jar_position: ['CYBER JAR · ESCOLHA DE POSIÇÃO', 'Posição do monstro revelado'],
  deck_search: ['BUSCA NO DECK · ESCOLHA DE CARTA', 'Busca de {source}'],
  effect_target: ['EFEITO DE CARTA · ESCOLHA DE ALVO', 'Alvo de {source}'],
  effect_cost_choice: ['CUSTO DE ATIVAÇÃO · ESCOLHA DE CARTA', 'Custo de {source}'],
  effect_multi_target: ['EFEITO DE CARTA · SELECIONE OS ALVOS', 'Alvos de {source}'],
  effect_multi_choice: ['RESOLUÇÃO DO EFEITO · ESCOLHA DE CARTAS', 'Escolhas de {source}'],
  hand_limit_discard: ['FASE FINAL · LIMITE DE MÃO', 'Descartar cartas excedentes'],
  attack_replay: ['FASE DE BATALHA · REPLAY', 'Continuar ou cancelar o ataque'],
  psv_forced_requisition: ['REQUISIÇÃO FORÇADA', 'Escolha cartas para descartar'],
  invader_of_the_throne_target: ['EFEITO DE VIRAR · TROCA DE CONTROLE', 'Escolher monstro do oponente'],
  spear_cretin_target: ['EFEITO DE CEMITÉRIO · SPEAR CRETIN', 'Escolher monstro do seu Cemitério'],
  lon_spirit_phase_position: ['LON · EFEITO OPCIONAL DE FASE', 'Escolha do alvo para {source}'],
};
