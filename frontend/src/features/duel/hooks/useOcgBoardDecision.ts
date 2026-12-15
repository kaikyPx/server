import { useEffect, useRef, useState } from 'react';
import type { DuelCard, DuelState } from '@/features/duel/types/duel.types';
import {
  availableZones,
  boardPick,
  fieldDecision,
  pickIndexAt,
  pickProgress,
  tileChoices,
  type Action,
  type CardRef,
  type Prompt,
  type Seat,
} from '@/features/duel/ocgcore/model';
import type { OcgChoice } from '@/features/duel/ocgcore/ocgActions';
import { dropAllowed, handPlay, leftmostZone, placeLocation } from '@/features/duel/ocgcore/handPlay';
import { armDrop, releaseDrop } from '@/features/duel/utils/dropHandoff';
import { isMonster } from '@/features/duel/utils/duelRules';

/**
 * zone: escolher zona (motor) · attack: alvo do ataque · direct: ataque direto ou escolher monstro
 * single/pick: cartas no campo.
 */
export type BoardMode = 'zone' | 'attack' | 'direct' | 'single' | 'pick' | null;
export type TileState = { legal: boolean; attack: boolean; picked: boolean };
/** Arrastar da mão: zonas que aceitam a carta e o que fazer ao soltar (abrir o menu de jogadas). */
export type DragPlay = { legal: (zone: CardRef) => boolean; drop: (zone: CardRef) => void };
type Dropped = { zone: CardRef; location: 4 | 8; field: boolean };
const same = (a: CardRef, b: CardRef) => a.controller === b.controller && a.location === b.location && a.sequence === b.sequence;

/**
 * Decisões que se resolvem no campo, sem avisos: só as zonas/cartas válidas ficam marcadas.
 * Clicar no vazio cancela o que puder ser cancelado.
 */
export function useOcgBoardDecision({
  prompt,
  view,
  rendered,
  ownSeat,
  onSend,
}: {
  prompt: Prompt | null;
  view: DuelState | null;
  rendered: CardRef[];
  ownSeat: Seat;
  onSend: (action: Action) => void;
}) {
  const [picks, setPicks] = useState<number[]>([]);
  /** Zona soltada no arrastar: usada quando o motor pedir a zona (se ainda estiver livre). */
  const preferredZone = useRef<CardRef | null>(null);
  /** Jogada da mão enviada: sem zona preferida, vai para a livre mais à esquerda. */
  const autoZone = useRef<4 | 8 | null>(null);
  /** Carta solta numa zona, esperando a escolha no menu (Invocar, Baixar, Ativar...). */
  const dropped = useRef<Dropped | null>(null);
  const preferredTarget = useRef<CardRef | null>(null);
  const cancelNextAttack = useRef(false);
  const answered = useRef<number | null>(null);
  const revision = view?.ocgRevision;

  useEffect(() => {
    setPicks([]);
    abandonDrop(); // o duelo andou com o menu aberto: a carta pousada volta para a mão
  }, [view?.duelId, revision]);

  function send(action: Action) {
    setPicks([]);
    onSend(action);
  }

  // Respostas automáticas combinadas antes (zona da jogada, alvo do ataque direto, cancelamento).
  useEffect(() => {
    if (!prompt || revision == null || answered.current === revision) return;
    if (prompt.kind === 'place' && (preferredZone.current || autoZone.current)) {
      const zone = preferredZone.current;
      const location = autoZone.current;
      preferredZone.current = null;
      autoZone.current = null;
      const pick =
        Number(prompt.count) !== 1
          ? null
          : (zone && availableZones(prompt).find((z) => same(z, zone))) || (location ? leftmostZone(prompt, ownSeat, location) : null);
      if (pick) {
        answered.current = revision;
        onSend({ kind: prompt.kind, zones: [pick] });
      } else {
        setPicks([]); // sem zona automática: redesenha para marcar as zonas e deixar o jogador escolher
      }
    } else if (prompt.kind === 'selectCard' && prompt.purpose === 'attackTarget') {
      if (cancelNextAttack.current && prompt.cancelable === true) {
        cancelNextAttack.current = false;
        answered.current = revision;
        onSend({ kind: prompt.kind, indices: null });
      } else if (preferredTarget.current) {
        const choice = tileChoices(prompt, preferredTarget.current)[0];
        preferredTarget.current = null;
        if (choice) {
          answered.current = revision;
          onSend(choice.action);
        }
      }
    } else if (prompt.kind === 'idle' || prompt.kind === 'battlePrompt') {
      preferredZone.current = null;
      autoZone.current = null;
      preferredTarget.current = null;
      cancelNextAttack.current = false;
    }
  }, [prompt, revision, onSend, ownSeat]);

  const ownField = view?.players[String(view.viewerId)]?.field;
  // Patrician of Darkness pode entregar a decisão ao defensor (effectYesNo).
  // Nesse caso a janela explícita é mais segura do que marcar os PV do jogador errado.
  const direct = prompt?.purpose === 'directAttack' && prompt.kind === 'yesNo' &&
    view != null && Number(view.activePlayerId) === Number(view.viewerId);
  // Zona já combinada (clique ou arrastar): o efeito acima responde sozinho, sem marcar o campo.
  const placing =
    prompt?.kind === 'place' && answered.current !== revision && Boolean(preferredZone.current || autoZone.current);
  const mode: BoardMode =
    !prompt || placing
      ? null
      : direct
        ? 'direct'
        : fieldDecision(prompt, rendered)
          ? prompt.kind === 'place'
            ? 'zone'
            : prompt.purpose === 'attackTarget'
              ? 'attack'
              : 'single'
          : boardPick(prompt, rendered)
            ? 'pick'
            : null;

  /**
   * Escolha de um botão de ação. Se a carta foi solta numa zona, a jogada que ocupa aquele tipo de zona vai
   * para ela; senão, para a zona livre mais à esquerda.
   */
  function choose(choice: OcgChoice, card: DuelCard | null) {
    const drop = dropped.current;
    dropped.current = null;
    const location = placeLocation(choice, card);
    const command = String(choice.action.command ?? '');
    const lands = drop ? (drop.field ? command === 'activate' || command === 'setSpellTrap' : location === drop.location) : false;
    preferredZone.current = drop && lands && !drop.field ? drop.zone : null;
    autoZone.current = location;
    if (drop) {
      // Tributo pede escolhas no campo antes: a carta pousada não fica por cima.
      const tribute = command !== 'specialSummon' && Boolean(card && isMonster(card)) && Number(card?.level ?? 0) >= 5;
      if (lands && !tribute) armDrop();
      else releaseDrop(true);
    }
    send(choice.action);
  }

  /** Menu fechado sem jogada: a carta pousada volta para a mão. */
  function abandonDrop() {
    if (!dropped.current) return;
    dropped.current = null;
    releaseDrop(true);
  }

  const occupied = (ref: CardRef) =>
    Boolean(
      ref.location === 4
        ? ownField?.monsters[ref.sequence]
        : ref.sequence === 5
          ? ownField?.fieldSpell
          : ownField?.spells[ref.sequence],
    );

  /** Arrastar da mão: a jogada principal da carta e as zonas que a aceitam (null = não arrasta). */
  function dragPlay(ref: CardRef, card: DuelCard | null): DragPlay | null {
    const play = mode ? null : handPlay(prompt, ref, card);
    if (!play) return null;
    return {
      legal: (zone) => dropAllowed(play, zone, ownSeat, occupied),
      drop: (zone) => {
        dropped.current = { zone, location: play.location, field: play.field };
      },
    };
  }

  function tile(ref: CardRef): TileState {
    const none = { legal: false, attack: false, picked: false };
    if (!mode) return none;
    if (mode === 'direct') {
      const target = ref.controller !== ownSeat && ref.location === 4 && Boolean(view && rendered.some((r) => same(r, ref)) && opponentCard(view, ref));
      return { ...none, legal: target, attack: target };
    }
    if (!prompt) return none;
    if (mode === 'pick') {
      const index = pickIndexAt(prompt, ref);
      return { legal: index >= 0, attack: false, picked: index >= 0 && picks.includes(index) };
    }
    const legal = tileChoices(prompt, ref).length > 0;
    return { legal, attack: legal && mode === 'attack', picked: false };
  }

  /** Clique numa zona válida. Devolve true quando o clique foi usado pela decisão. */
  function clickTile(ref: CardRef): boolean {
    if (!mode || !tile(ref).legal) return false;
    if (mode === 'direct' && prompt) {
      preferredTarget.current = ref;
      send({ kind: prompt.kind, yes: false });
      return true;
    }
    if (!prompt) return false;
    if (mode === 'pick') {
      const index = pickIndexAt(prompt, ref);
      const next = picks.includes(index) ? picks.filter((i) => i !== index) : [...picks, index];
      const progress = pickProgress(prompt, next);
      const complete = prompt.kind === 'selectTribute' ? progress.ready : progress.ready && next.length >= progress.max;
      if (complete) send({ kind: prompt.kind, indices: next });
      else setPicks(next);
      return true;
    }
    const choice = tileChoices(prompt, ref)[0];
    if (choice) send(choice.action);
    return true;
  }

  /** Ataque direto (toque na barra do adversário durante a escolha). */
  function attackDirect() {
    if (mode === 'direct' && prompt) {
      preferredTarget.current = null;
      cancelNextAttack.current = false;
      send({ kind: prompt.kind, yes: true });
    }
  }

  /** Recusar o direto pede ao motor a lista real de alvos, sem escolher automaticamente. */
  function chooseMonsterTarget() {
    if (mode === 'direct' && prompt) {
      preferredTarget.current = null;
      cancelNextAttack.current = false;
      send({ kind: prompt.kind, yes: false });
    }
  }

  /** Clique no vazio: desfaz o que ainda dá para desfazer. Devolve true se cancelou algo. */
  function cancel(): boolean {
    if (picks.length && mode === 'pick') {
      setPicks([]);
      return true;
    }
    // Um toque fora do botão não pode recusar o ataque direto inadvertidamente.
    if (mode === 'direct') return false;
    if ((mode === 'attack' || mode === 'single' || mode === 'pick') && prompt?.cancelable === true) {
      send({ kind: prompt.kind, indices: null });
      return true;
    }
    return false;
  }

  /**
   * Botão Cancelar de toda escolha de alvo no campo (ataque, alvo de efeito, tributo): desiste da jogada
   * inteira, não só das marcações. Só aparece quando o motor deixa cancelar (efeito obrigatório não deixa).
   */
  const abortable = mode === 'direct' || ((mode === 'attack' || mode === 'single' || mode === 'pick') && prompt?.cancelable === true);
  function abort() {
    if (!abortable || !prompt) return;
    if (mode === 'direct') {
      cancelNextAttack.current = true;
      send({ kind: prompt.kind, yes: false });
    } else send({ kind: prompt.kind, indices: null });
  }

  // Seleção múltipla com mínimo menor que o máximo: confirma com um toque quando já vale.
  const progress = mode === 'pick' && prompt ? pickProgress(prompt, picks) : null;
  const confirm = progress && prompt && progress.ready && picks.length > 0 && picks.length < progress.max
    ? { count: picks.length, onConfirm: () => send({ kind: prompt.kind, indices: picks }) }
    : null;

  return { mode, tile, clickTile, choose, dragPlay, abandonDrop, send, cancel, abort: abortable ? abort : null, attackDirect, chooseMonsterTarget, confirm, cancelable: mode !== null && mode !== 'zone' && mode !== 'direct' };
}

function opponentCard(view: DuelState, ref: CardRef) {
  const opponent = Object.values(view.players).find((p) => Number(p.id) !== Number(view.viewerId));
  return opponent?.field.monsters[ref.sequence] ?? null;
}
