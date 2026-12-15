// Rótulos e ícones das jogadas do OCGCore no padrão visual da arena (botões antigos).
import type { DuelCard } from '@/features/duel/types/duel.types';
import { DUEL_ACTION_ICONS, type DuelActionIcon } from '@/features/duel/utils/duelIcons';
import { isFieldSpell, isMonster, isSpell, isTrap } from '@/features/duel/utils/duelRules';
import type { Action, Option } from './model';

export type OcgChoice = { option: Option | null; action: Action; label: string };
export type ChoiceLook = { label: string; icon: DuelActionIcon; primary: boolean; hint?: string };

const LOCATION_HAND = 2;
const LOCATION_MONSTER = 4;

function isFusionSpell(card: Partial<DuelCard> | null) {
  return isSpell(card) && /fus[aã]o|fusion|polymerization|polimeriza/i.test(`${card?.name ?? ''} ${card?.description ?? ''}`);
}
function isRitualSpell(card: Partial<DuelCard> | null) {
  return isSpell(card) && /ritual/i.test(`${card?.race ?? ''} ${card?.type ?? ''}`);
}

function activateLook(card: Partial<DuelCard> | null, location: number | undefined): ChoiceLook {
  if (isFusionSpell(card)) return { label: 'Ativar Magia de Fusão', icon: 'fusionSummon', primary: true };
  if (isRitualSpell(card)) return { label: 'Ativar Magia de Ritual', icon: 'ritualSummon', primary: true };
  if (location === LOCATION_HAND) {
    if (isMonster(card)) return { label: 'Ativar efeito', icon: 'activateHandMonsterEffect', primary: true };
    if (isFieldSpell(card)) return { label: 'Ativar Magia de Campo', icon: 'activateHandSpell', primary: true };
    return { label: 'Ativar', icon: 'activateHandSpell', primary: true };
  }
  if (location === LOCATION_MONSTER || isMonster(card)) return { label: 'Ativar efeito', icon: 'activateFieldEffect', primary: true };
  return { label: isTrap(card) ? 'Ativar armadilha' : 'Ativar', icon: 'activateSpellTrap', primary: true };
}

/**
 * Aparência de uma jogada sobre a carta selecionada.
 * @param sameCardActivations quantas ativações diferentes a mesma carta oferece (mostra o texto do efeito).
 */
export function describeChoice(
  choice: OcgChoice,
  card: Partial<DuelCard> | null,
  opponentHasMonsters: boolean,
  sameCardActivations = 1,
): ChoiceLook {
  const command = String(choice.action.command ?? '');
  const location = (choice.option?.card ?? choice.option)?.location;
  switch (command) {
    case 'summon':
      return { label: 'Invocar', icon: 'summonAttack', primary: true };
    case 'setMonster':
      return { label: 'Baixar', icon: 'summonDefense', primary: false };
    case 'specialSummon':
      return { label: 'Invocação-Especial', icon: 'specialSummon', primary: true };
    case 'setSpellTrap':
      return { label: 'Baixar', icon: 'setSpellTrap', primary: false };
    case 'reposition': {
      const faceDown = Boolean(card?.faceDown || card?.hidden);
      if (faceDown) return { label: 'Virar', icon: 'flipSummon', primary: true };
      return {
        label: card?.position === 'defense' ? 'Modo Ataque' : 'Modo Defesa',
        icon: 'changePosition',
        primary: false,
      };
    }
    case 'attack':
      return choice.option?.direct === true
        ? { label: opponentHasMonsters ? 'Atacar / direto' : 'Ataque direto', icon: 'attack', primary: true }
        : { label: 'Atacar', icon: 'attack', primary: true };
    case 'activate': {
      const look = activateLook(card, location);
      const effect = choice.option?.label;
      return sameCardActivations > 1 && effect ? { ...look, hint: effect } : look;
    }
    default:
      return { label: choice.label, icon: 'activateSpellTrap', primary: false };
  }
}

export function actionIconSrc(icon: DuelActionIcon) {
  return DUEL_ACTION_ICONS[icon];
}

/** Explicação para quando a carta selecionada não tem jogada agora. */
export function noActionHint(
  card: Partial<DuelCard> | null,
  where: 'hand' | 'monster' | 'spell',
  ctx: { isMyTurn: boolean; phase: string },
): { title: string; detail: string } {
  if (!ctx.isMyTurn) {
    return { title: 'Aguarde o seu turno', detail: 'No turno do adversário só dá para responder quando o duelo abrir uma janela de resposta.' };
  }
  const main = ctx.phase === 'MAIN1' || ctx.phase === 'MAIN2';
  if (where === 'hand') {
    if (!main) return { title: 'Só na Fase Principal', detail: 'Invocar, baixar e ativar cartas da mão acontece na Fase Principal 1 ou 2.' };
    if (isMonster(card)) return { title: 'Não dá para invocar agora', detail: 'Você já fez a Invocação-Normal deste turno, faltam tributos ou a carta exige uma condição especial.' };
    return { title: 'Não dá para usar agora', detail: 'A condição de ativação ainda não foi cumprida ou não há zona livre.' };
  }
  if (where === 'monster') {
    if (ctx.phase === 'BATTLE') return { title: 'Este monstro não pode atacar', detail: 'Ele já atacou, está em Defesa ou foi impedido por um efeito.' };
    return { title: 'Nenhuma jogada com este monstro', detail: 'Ele foi invocado ou mudou de posição neste turno, ou não tem efeito para ativar agora.' };
  }
  if (card?.faceDown) {
    return { title: 'Não dá para ativar agora', detail: 'Armadilhas baixadas só podem ser ativadas a partir do próximo turno e quando a condição for cumprida.' };
  }
  return { title: 'Não dá para ativar agora', detail: 'A condição do efeito ainda não foi cumprida (fase, corrente ou alvo).' };
}
