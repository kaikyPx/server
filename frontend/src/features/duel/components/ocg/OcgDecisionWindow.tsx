import type { DuelState } from '@/features/duel/types/duel.types';
import { DecisionShell } from '@/features/duel/components/decision/DecisionShell';
import { DUEL_ACTION_ICONS, DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';
import { options, type Action, type Prompt, type Seat } from '@/features/duel/ocgcore/model';
import { PromptPanel, type Names } from '@/features/duel/ocgcore/PromptPanel';
import { OcgChainPanel } from './OcgChainPanel';

type ShellCopy = { kicker: string; title: string; subtitle?: string; icon: string };

/** Cabeçalho da janela no estilo das janelas antigas, conforme o que o motor está pedindo. */
export function decisionCopy(p: Prompt, view: DuelState): ShellCopy {
  if (p.purpose === 'directAttack')
    return { kicker: 'FASE DE BATALHA · ESCOLHA DO ALVO', title: 'Ataque direto ou monstro?', subtitle: 'Escolha se o ataque vai atingir os Pontos de Vida ou um monstro permitido pelo motor.', icon: DUEL_ACTION_ICONS.attack };
  if (p.purpose === 'attackReplay')
    return { kicker: 'FASE DE BATALHA · REPLAY DE ATAQUE', title: 'Continuar ou cancelar o ataque?', subtitle: 'O campo mudou após a declaração. Você pode escolher um novo alvo ou cancelar este ataque.', icon: DUEL_ACTION_ICONS.attack };
  if (p.purpose === 'magicDrainOption')
    return { kicker: 'MAGIC DRAIN · RESOLUÇÃO', title: Array.isArray(p.options) && p.options.length === 1 ? 'Aceitar a negação da Magia' : 'Descartar uma Magia?', subtitle: Array.isArray(p.options) && p.options.length === 1 ? 'Você não tem outra Magia na mão para descartar.' : 'Descarte 1 Magia da sua mão para impedir a negação da Magia ativada, ou aceite a negação.', icon: DUEL_ACTION_ICONS.activateSpellTrap };
  if (p.purpose === 'magicDrainDiscard')
    return { kicker: 'MAGIC DRAIN · DESCARTE', title: 'Escolha a Magia para descartar', subtitle: 'A carta escolhida será enviada da sua mão ao Cemitério.', icon: DUEL_ACTION_ICONS.activateSpellTrap };
  const chain = view.chain;
  switch (p.kind) {
    case 'chainPrompt':
      if (p.forced) return { kicker: 'EFEITO OBRIGATÓRIO', title: 'Escolha o efeito a ativar', icon: DUEL_ACTION_ICONS.activateSpellTrap };
      const attackStage = (p.attackResponse as {stage?:string}|undefined)?.stage;
      if (chain?.context?.kind === 'attack' && !chain.links?.length && attackStage === 'damage')
        return { kicker: 'ETAPA DE DANO · SUA RESPOSTA', title: 'Ativar antes do cálculo de dano?', subtitle: 'O ataque já foi declarado. O motor permite uma resposta nesta etapa.', icon: DUEL_ACTION_ICONS.attack };
      if (chain?.context?.kind === 'attack' && !chain.links?.length && attackStage === 'beforeDamage')
        return { kicker: 'ANTES DO COMBATE · SUA RESPOSTA', title: 'Ativar antes do combate?', icon: DUEL_ACTION_ICONS.attack };
      if (chain?.context?.kind === 'attack' && !chain.links?.length)
        return {
          kicker: 'ATAQUE DECLARADO · SUA RESPOSTA',
          title: 'Responder ao ataque?',
          subtitle: 'A seta mostra quem está sendo atacado. Ative uma carta agora ou deixe o ataque seguir.',
          icon: DUEL_ACTION_ICONS.attack,
        };
      if (chain?.links?.length)
        return {
          kicker: 'CORRENTE · SUA RESPOSTA',
          title: 'Responder ao efeito?',
          subtitle: 'Ative uma carta em corrente ou passe a vez para os efeitos resolverem.',
          icon: DUEL_ACTION_ICONS.activateSpellTrap,
        };
      // The native timing mask describes the transition before the phase changes.
      const timing = Number(p.timing ?? 0) | Number(p.opponentTiming ?? 0);
      if (view.phase === 'MAIN1' && (timing & 0x4))
        return { kicker: 'FIM DA FASE PRINCIPAL 1', title: 'Ativar algo antes de mudar de fase?', icon: DUEL_ARENA_ICONS.phase };
      if (view.phase === 'MAIN2' && (timing & 0x4))
        return { kicker: 'FIM DA FASE PRINCIPAL 2', title: 'Ativar algo antes de mudar de fase?', icon: DUEL_ARENA_ICONS.phase };
      if (view.phase === 'BATTLE' && (timing & (0x10 | 0x4000000)))
        return { kicker: 'FIM DA FASE DE BATALHA', title: 'Ativar algo antes de encerrar a batalha?', icon: DUEL_ARENA_ICONS.phase };
      if (view.phase === 'END')
        return { kicker: 'FASE FINAL · ÚLTIMA CHANCE', title: 'Ativar algo antes de encerrar o turno?', icon: DUEL_ARENA_ICONS.phase };
      return {
        kicker: 'JANELA DE RESPOSTA',
        title: 'Ativar um efeito agora?',
        subtitle: 'Você pode ativar uma carta neste momento ou deixar o duelo seguir.',
        icon: DUEL_ACTION_ICONS.activateSpellTrap,
      };
    case 'effectYesNo':
    case 'yesNo':
      return { kicker: 'EFEITO OPCIONAL', title: 'Usar este efeito?', icon: DUEL_ACTION_ICONS.activateFieldEffect };
    case 'option':
      return { kicker: 'ESCOLHA DE EFEITO', title: typeof p.choiceTitle === 'string' ? p.choiceTitle : 'Qual efeito usar?', icon: DUEL_ACTION_ICONS.activateFieldEffect };
    case 'selectTribute':
      return { kicker: 'OFERTA DE TRIBUTO', title: 'Escolha os tributos', subtitle: 'Os monstros escolhidos vão para o Cemitério.', icon: DUEL_ACTION_ICONS.summonAttack };
    case 'selectSum':
      return { kicker: 'INVOCAÇÃO-RITUAL · MATERIAIS', title: 'Escolha os materiais', subtitle: 'A soma dos Níveis precisa atingir o valor pedido.', icon: DUEL_ACTION_ICONS.ritualSummon };
    case 'selectCard': {
      const list = options(p, 'cards');
      if (list.length && list.every((o) => (o.card ?? o).location === 64))
        return { kicker: 'INVOCAÇÃO-FUSÃO', title: 'Escolha o Monstro de Fusão', icon: DUEL_ACTION_ICONS.fusionSummon };
      const source = chain?.links?.at(-1)?.card?.name;
      return { kicker: 'SELEÇÃO DE CARTAS', title: source ? `Escolha para ${source}` : 'Escolha as cartas', icon: DUEL_ACTION_ICONS.activateSpellTrap };
    }
    case 'selectUnselect':
      return { kicker: 'SELEÇÃO DE CARTAS', title: 'Escolha as cartas', icon: DUEL_ACTION_ICONS.activateSpellTrap };
    case 'sortCards':
      return { kicker: 'ORDEM', title: p.chain ? 'Ordem dos efeitos na corrente' : 'Defina a ordem das cartas', icon: DUEL_ARENA_ICONS.deck };
    case 'selectCounter':
      return { kicker: 'CONTADORES', title: 'Distribua os contadores', icon: DUEL_ACTION_ICONS.activateFieldEffect };
    case 'announceCard':
    case 'announceMask':
    case 'announceNumber':
      return { kicker: 'DECLARAÇÃO', title: 'Faça a sua declaração', icon: DUEL_ARENA_ICONS.cardInfo };
    case 'place':
    case 'selectDisabledField':
      return { kicker: 'ESCOLHA DE ZONAS', title: 'Escolha as zonas', icon: DUEL_ARENA_ICONS.fieldZone };
    case 'selectPosition':
      return { kicker: 'POSIÇÃO', title: 'Escolha a posição', icon: DUEL_ACTION_ICONS.changePosition };
    default:
      return { kicker: 'DECISÃO DO DUELO', title: 'Escolha uma opção', icon: DUEL_ARENA_ICONS.phase };
  }
}

/** Decisões do motor que não se resolvem no campo: abre a janela com o visual da arena. */
export function OcgDecisionWindow({
  prompt,
  view,
  names,
  ownSeat,
  minimized,
  onMinimize,
  send,
  autoFreeResponses, onAutoFree,
}: {
  prompt: Prompt;
  view: DuelState;
  names: Names;
  ownSeat: Seat;
  minimized: boolean;
  onMinimize: (value: boolean) => void;
  send: (action: Action) => void;
  autoFreeResponses:boolean;
  onAutoFree:()=>void;
}) {
  const copy = decisionCopy(prompt, view);
  const chainPrompt = prompt.kind === 'chainPrompt';
  return (
    <DecisionShell
      id="duel-activation-window"
      minimizeId="minimize-duel-activation"
      className={`ocg-decision md-ocg-window is-${prompt.kind}`}
      icon={copy.icon}
      kicker={copy.kicker}
      title={copy.title}
      subtitle={copy.subtitle}
      minimized={minimized}
      onMinimize={onMinimize}
    >
      {chainPrompt ? (
        <OcgChainPanel prompt={prompt} view={view} names={names} ownSeat={ownSeat} send={send} autoFreeResponses={autoFreeResponses} onAutoFree={onAutoFree} />
      ) : (
        <PromptPanel key={`${view.duelId}:${view.ocgRevision}`} p={prompt} view={view} names={names} disabled={false} send={send} hideTitle />
      )}
    </DecisionShell>
  );
}
