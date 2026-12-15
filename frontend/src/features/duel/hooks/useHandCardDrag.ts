import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { CardRef } from '@/features/duel/ocgcore/model';
import { holdDrop, releaseDrop, type DropBox } from '@/features/duel/utils/dropHandoff';
import type { DragPlay } from './useOcgBoardDecision';

/** Distância (px) antes de virar arrasto: abaixo disso continua sendo um toque/clique. */
const THRESHOLD = 8;
const CARD_RATIO = 59 / 86;
const HOVER = 'md-drop-hover';
const TARGET = 'md-drop-ok';

type Session = {
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  play: DragPlay;
  image: string;
  source: HTMLElement;
  index: number;
  ghost: HTMLElement | null;
  /** Meia largura/altura do fantasma (lidas uma vez: nada de medir a cada quadro). */
  half: { w: number; h: number };
  over: { ref: CardRef; el: HTMLElement } | null;
  /** Zonas que aceitam a carta (marcadas direto no DOM). */
  targets: HTMLElement[];
  frame: number;
};

/** Zona sob o dedo/cursor: elementos com `data-drop-ref="controlador:local:sequência"`. */
function refOf(el: HTMLElement): CardRef | null {
  const [controller, location, sequence] = (el.dataset.dropRef ?? '').split(':').map(Number);
  return [controller, location, sequence].every(Number.isInteger) ? ({ controller, location, sequence } as CardRef) : null;
}
function zoneAt(x: number, y: number): { ref: CardRef; el: HTMLElement } | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-ref]');
  const ref = el ? refOf(el) : null;
  return el && ref ? { ref, el } : null;
}
const board = () => document.getElementById('duel-board-view');

/** Marcação do arrasto direto no DOM: sem redesenhar o tabuleiro (pesado) ao pegar e soltar. */
function mark(s: Session, on: boolean) {
  const method = on ? 'add' : 'remove';
  board()?.classList[method]('md-ocg-drag');
  s.source.classList[method]('md-drag-source');
  for (const el of s.targets) el.classList[method](TARGET);
}
export const dropKey = (ref: CardRef) => `${ref.controller}:${ref.location}:${ref.sequence}`;

/** Caixa da carta encaixada na zona (altura da zona, proporção de carta). */
function cardBox(zone: HTMLElement): DropBox {
  const r = zone.getBoundingClientRect();
  const h = Math.min(r.height * 0.94, (r.width * 0.94) / CARD_RATIO);
  const w = h * CARD_RATIO;
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}

/**
 * Arrastar e soltar cartas da mão com Pointer Events (mouse, Android e iPhone).
 * Desempenho: o fantasma anda só por transform (GPU), uma vez por quadro (requestAnimationFrame);
 * o destaque da zona sob o dedo é trocado direto no DOM, sem redesenhar o tabuleiro.
 * Em dispositivos móveis a mão usa apenas toque/clique e rolagem nativa.
 */
export function useHandCardDrag(getPlay: (index: number) => DragPlay | null) {
  const session = useRef<Session | null>(null);
  const detach = useRef<() => void>(() => undefined);

  useEffect(() => () => detach.current(), []);

  function place(s: Session) {
    s.frame = 0;
    const ghost = s.ghost;
    // Quadro atrasado depois de soltar: não remarca as zonas (ficavam azuis presas).
    if (!ghost || session.current !== s) return;
    ghost.style.transform = `translate3d(${s.x - s.half.w}px, ${s.y - s.half.h * 1.3}px, 0) rotate(-4deg) scale(1.06)`;
    mark(s, true); // reafirma: um redesenho do React no meio do arrasto pode ter trocado a className
    const hit = zoneAt(s.x, s.y);
    const over = hit && s.play.legal(hit.ref) ? hit : null;
    if (over?.el !== s.over?.el) s.over?.el.classList.remove(HOVER);
    over?.el.classList.add(HOVER);
    s.over = over;
  }

  function finish(dropped: boolean) {
    const s = session.current;
    session.current = null;
    detach.current();
    if (!s) return;
    if (s.frame) cancelAnimationFrame(s.frame);
    s.over?.el.classList.remove(HOVER);
    const ghost = s.ghost;
    if (!ghost) return;
    swallowNextClick();
    mark(s, false);
    for (const el of document.querySelectorAll('.' + TARGET + ', .' + HOVER)) el.classList.remove(TARGET, HOVER);
    if (dropped && s.over) {
      // A carta fica pousada na zona enquanto o menu de jogadas está aberto.
      land(ghost, s, cardBox(s.over.el));
      s.play.drop(s.over.ref);
    } else {
      // Soltou fora: a carta volta para a mão.
      const r = s.source.getBoundingClientRect();
      const anim = ghost.animate(
        [{ transform: ghost.style.transform, opacity: 1 }, { transform: `translate3d(${r.left}px, ${r.top}px, 0) scale(1)`, opacity: 0.4 }],
        { duration: 180, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' },
      );
      anim.onfinish = () => ghost.remove();
    }
  }

  /** A carta encaixa na zona e fica lá até o estado do duelo chegar (ver dropHandoff). */
  function land(ghost: HTMLElement, s: Session, box: DropBox) {
    const scale = box.w / (s.half.w * 2);
    const anim = ghost.animate(
      [{ transform: ghost.style.transform }, { transform: `translate3d(${box.x}px, ${box.y}px, 0) scale(${scale})` }],
      { duration: 140, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' },
    );
    void anim;
    ghost.classList.add('is-landed');
    // A carta da mão fica apagada enquanto a cópia está pousada (o elemento some quando sai da mão).
    s.source.classList.add('md-drag-source');
    holdDrop(box, ghost, () => s.source.classList.remove('md-drag-source'), false);
  }

  function begin(s: Session) {
    releaseDrop(false);
    const rect = s.source.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'md-drag-ghost';
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.width / CARD_RATIO}px`;
    const img = document.createElement('img');
    img.src = s.image;
    img.alt = '';
    img.draggable = false;
    ghost.appendChild(img);
    document.body.appendChild(ghost);
    s.half = { w: rect.width / 2, h: rect.width / CARD_RATIO / 2 };
    s.ghost = ghost;
    s.targets = Array.from(document.querySelectorAll<HTMLElement>('[data-drop-ref]')).filter((el) => {
      const ref = refOf(el);
      return Boolean(ref && s.play.legal(ref));
    });
    mark(s, true);
  }

  function move(event: PointerEvent) {
    const s = session.current;
    if (!s || event.pointerId !== s.pointerId) return;
    s.x = event.clientX;
    s.y = event.clientY;
    if (!s.ghost) {
      const dx = s.x - s.startX;
      const dy = s.y - s.startY;
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      // No toque, movimento horizontal é rolagem da mão.
      if (s.touch && Math.abs(dx) > Math.abs(dy)) return finish(false);
      begin(s);
    }
    if (event.cancelable) event.preventDefault();
    if (!s.frame) s.frame = requestAnimationFrame(() => place(s));
  }

  function onPointerDown(index: number, image: string, event: ReactPointerEvent<HTMLElement>) {
    // Não cria sessão, ghost, listeners ou cálculos de zonas em celulares/tablets.
    // Computadores com mouse/trackpad mantêm o comportamento original, mesmo em janela estreita.
    if (window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return;
    if (session.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const play = getPlay(index);
    if (!play) return;
    session.current = {
      pointerId: event.pointerId,
      touch: event.pointerType !== 'mouse',
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      play,
      image,
      source: event.currentTarget,
      index,
      ghost: null,
      half: { w: 0, h: 0 },
      over: null,
      targets: [],
      frame: 0,
    };
    const up = (e: PointerEvent) => {
      const s = session.current;
      if (!s || e.pointerId !== s.pointerId) return;
      // Posição final exata (o último quadro pode não ter rodado).
      s.x = e.clientX;
      s.y = e.clientY;
      if (s.frame) cancelAnimationFrame(s.frame);
      if (s.ghost) place(s);
      finish(true);
    };
    const cancel = (e: PointerEvent) => e.pointerId === session.current?.pointerId && finish(false);
    // iOS antigo ignora touch-action em alguns casos: segura a rolagem só enquanto arrasta.
    const touchMove = (e: TouchEvent) => session.current?.ghost && e.cancelable && e.preventDefault();
    const menu = (e: Event) => session.current?.ghost && e.preventDefault();
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('contextmenu', menu);
    detach.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('contextmenu', menu);
      detach.current = () => undefined;
    };
  }

  return { onPointerDown };
}

/** O clique que segue o soltar não deve selecionar a carta nem cancelar a jogada. */
function swallowNextClick() {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
    window.removeEventListener('click', swallow, true);
  };
  window.addEventListener('click', swallow, true);
  window.setTimeout(() => window.removeEventListener('click', swallow, true), 450);
}
