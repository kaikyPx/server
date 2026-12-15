import { isMobileArenaDevice } from '@/features/duel/utils/arenaVisualPreference';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDuelStore } from '@/features/duel/store/duel.store';
import { takeDrop } from '@/features/duel/utils/dropHandoff';
import { useDuelSleeves } from './board/DuelSleeves';
import { restoreDefaultBack } from '../utils/sleeveArt';
import { boardCardArt } from '@/features/duel/utils/cardArt';
import type { DuelCard, DuelPlayerState, DuelState } from '@/features/duel/types/duel.types';

/**
 * Animações de movimento das cartas no tabuleiro.
 *
 * Não muda regra nem estado: compara o estado anterior com o novo e desenha "fantasmas"
 * (cópias das cartas) numa camada por cima do tabuleiro, sem capturar cliques.
 * - mão/deck/cemitério → campo (invocar, baixar, ativar), compra do deck para a mão;
 * - ataque: investida até o monstro alvo ou até os pontos de vida do oponente;
 * - destruição (estilhaços + alma indo ao cemitério), banimento, retorno à mão/deck;
 * - virar carta face-down e troca de posição.
 *
 * O servidor envia o estado novo antes do evento `ATTACK`; por isso as saídas de campo
 * esperam um instante e, se houver ataque, começam no impacto. Com janela de resposta aberta,
 * o atacante só mira; a investida acontece quando a corrente do ataque fecha.
 */

const CARD_BACK = '/assets/cards/metaduel-card-back.svg';
const DEPARTURE_HOLD_MS = 170;
const LUNGE_MS = 560;
const LUNGE_IMPACT_AT = 0.5;
const AIM_TIMEOUT_MS = 20000;

type Side = 'own' | 'opponent';
type FieldZone = 'monster' | 'spell' | 'field';
type Pile = 'deck' | 'grave' | 'banished' | 'extra' | 'field';
type Destination = 'grave' | 'banished' | 'hand' | 'deck' | 'extra' | 'other';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Snapshot {
  state: DuelState;
  boxes: Map<string, Box>;
  ownHand: Array<Box | null>;
  oppHand: Array<Box | null>;
  defenseImg: Map<string, { w: number; h: number }>;
  /** Assinatura do que pode se mover no tabuleiro (ver boardSignature). */
  sig: string;
}

interface Departure {
  side: Side;
  zone: FieldZone;
  slot: number;
  card: DuelCard;
  box: Box;
  rotate: number;
  dest: Destination;
  reason?: 'destroy' | 'release' | 'other';
  ghost: HTMLElement;
}

interface AttackInfo {
  side: Side;
  attackerSlot: number;
  targetSlot: number | null;
}

interface PendingDepartures {
  timer: number | null;
  list: Departure[];
  lpDrop: Record<Side, number>;
}

const zoneKey = (side: Side, zone: FieldZone, slot: number) => `${side}:${zone}:${slot}`;
const pileKey = (side: Side, pile: Pile) => `${side}:pile:${pile}`;

function toBox(el: Element | null | undefined): Box | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function center(box: Box) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

function zoneEl(side: Side, zone: FieldZone, slot: number): HTMLElement | null {
  if (zone === 'field') return document.getElementById(`${side}-field-zone`);
  const row = document.getElementById(`${side}-${zone === 'monster' ? 'monsters' : 'spells'}`);
  return (row?.querySelectorAll<HTMLElement>('.zone')[slot] as HTMLElement | undefined) ?? null;
}

function pileEl(side: Side, pile: Pile): HTMLElement | null {
  return document.getElementById(`${side}-${pile}-zone`);
}

function ownHandEls(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('#own-hand .hand-card'));
}

function oppHandEls(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('#opponent-hand-backs > *'));
}

function lpEl(side: Side): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.${side === 'own' ? 'own' : 'opponent'}-bar .lp-block`);
}

function barEl(side: Side): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.duel-player-bars .${side === 'own' ? 'own' : 'opponent'}-bar`);
}

function isHidden(card: DuelCard | null | undefined) {
  return Boolean(card && (card.hidden || card.faceDown));
}

function sameCard(a: DuelCard, b: DuelCard) {
  if (a.instanceId && b.instanceId) return a.instanceId === b.instanceId;
  return true;
}

// O OCGCore não tem id estável entre zonas: o instanceId leva zona e posição
// (`dono:zona:índice:código`). Nesse formato a identidade para seguir a carta é dono + código.
const OCG_INSTANCE = /^\d+:(?:hand|monsters|spells|grave|banished|extra):\d+:\d+$/;
function cardIdentity(card: DuelCard | null | undefined): string | null {
  if (!card?.instanceId) return null;
  return OCG_INSTANCE.test(card.instanceId) ? `${card.ownerId}:${card.id}` : card.instanceId;
}

function inList(list: DuelCard[] | undefined, card: DuelCard) {
  const key = cardIdentity(card);
  return Boolean(key && list?.some((c) => cardIdentity(c) === key));
}

/** Cartas que entraram na lista (contando cópias repetidas), comparando por identidade. */
function newArrivals(before: DuelCard[] | undefined, after: DuelCard[] | undefined): boolean[] {
  const left = new Map<string, number>();
  for (const c of before ?? []) {
    const key = cardIdentity(c);
    if (key) left.set(key, (left.get(key) ?? 0) + 1);
  }
  return (after ?? []).map((c) => {
    const key = cardIdentity(c);
    if (!key) return false;
    const n = left.get(key) ?? 0;
    if (n > 0) {
      left.set(key, n - 1);
      return false;
    }
    return true;
  });
}

function handCount(p: DuelPlayerState) {
  return Number(p.handCount ?? p.hand?.length ?? 0);
}

function banishedCount(p: DuelPlayerState) {
  return Number(p.banishedCount ?? p.banished?.length ?? 0);
}

/**
 * Imagem do fantasma: verso para carta oculta ou virada para baixo (para os dois lados; no campo o dono
 * vê a frente por baixo do verso), frente nos demais casos.
 */
function cardImage(card: DuelCard | null | undefined, sleeve: string) {
  if (!card || card.hidden || card.faceDown) return sleeve;
  return boardCardArt(card.imageUrl) || CARD_BACK;
}

function isDefense(card: DuelCard | null | undefined, zone: FieldZone) {
  return zone === 'monster' && (card?.position || 'attack') === 'defense';
}

/**
 * Caixa da carta (antes da rotação) dentro da zona. Em defesa a imagem fica centrada e girada 90°;
 * usa o tamanho real medido da imagem quando houver (o CSS muda conforme a tela), senão 72%.
 */
function cardBoxInZone(zone: Box, defense: boolean, imgSize?: { w: number; h: number } | null): Box {
  if (!defense) return zone;
  const w = imgSize?.w || zone.w * 0.72;
  const h = imgSize?.h || zone.h * 0.72;
  return { x: zone.x + (zone.w - w) / 2, y: zone.y + (zone.h - h) / 2, w, h };
}

/** Tamanho de layout (sem transform) da imagem de cada zona de monstro em defesa. */
function defenseImgSizes(): Map<string, { w: number; h: number }> {
  const sizes = new Map<string, { w: number; h: number }>();
  for (const side of ['own', 'opponent'] as Side[]) {
    for (let i = 0; i < 5; i++) {
      const el = zoneEl(side, 'monster', i);
      if (!el?.classList.contains('defense-position')) continue;
      const img = el.querySelector('img');
      if (img && img.offsetWidth && img.offsetHeight) sizes.set(zoneKey(side, 'monster', i), { w: img.offsetWidth, h: img.offsetHeight });
    }
  }
  return sizes;
}

function playersOf(state: DuelState): Record<Side, DuelPlayerState | null> {
  const ownId = String(state.viewerId);
  const players = state.players ?? {};
  const oppId = Object.keys(players).find((id) => id !== ownId);
  return { own: players[ownId] ?? null, opponent: oppId ? players[oppId] : null };
}

function fieldSlots(p: DuelPlayerState | null): Array<[FieldZone, number, DuelCard | null]> {
  const out: Array<[FieldZone, number, DuelCard | null]> = [];
  for (let i = 0; i < 5; i++) out.push(['monster', i, p?.field?.monsters?.[i] ?? null]);
  for (let i = 0; i < 5; i++) out.push(['spell', i, p?.field?.spells?.[i] ?? null]);
  out.push(['field', 0, p?.field?.fieldSpell ?? null]);
  return out;
}

function cardSig(card: DuelCard | null | undefined): string {
  if (!card) return '-';
  return `${card.instanceId ?? card.id}|${card.position ?? ''}|${card.faceDown ? 1 : 0}|${card.hidden ? 1 : 0}`;
}

/**
 * Tudo o que o diff de movimento compara: mão, campo, pilhas, LP e o ataque em andamento.
 * Estado novo com a mesma assinatura (relógio, prompt, log, corrente sem ataque) não move
 * carta nenhuma; aí não vale medir ~30 zonas, o que força um layout síncrono a cada estado.
 */
function boardSignature(state: DuelState): string {
  const parts: string[] = [];
  const players = playersOf(state);
  for (const side of ['own', 'opponent'] as Side[]) {
    const p = players[side];
    if (!p) {
      parts.push('none');
      continue;
    }
    parts.push(
      String(p.lifePoints ?? ''),
      String(handCount(p)),
      (p.hand ?? []).map(cardSig).join(','),
      fieldSlots(p).map(([, , card]) => cardSig(card)).join(','),
      String(p.graveyard?.length ?? 0),
      String(banishedCount(p)),
      String(p.deckCount ?? ''),
      String(p.extraDeckCount ?? ''),
    );
  }
  const ctx = state.chain?.context;
  parts.push(ctx ? `${ctx.kind}:${ctx.attackerSlot}:${ctx.targetSlot}:${ctx.playerId}` : '');
  return parts.join(';');
}

function takeSnapshot(state: DuelState): Snapshot {
  const boxes = new Map<string, Box>();
  for (const side of ['own', 'opponent'] as Side[]) {
    for (let i = 0; i < 5; i++) {
      const m = toBox(zoneEl(side, 'monster', i));
      if (m) boxes.set(zoneKey(side, 'monster', i), m);
      const s = toBox(zoneEl(side, 'spell', i));
      if (s) boxes.set(zoneKey(side, 'spell', i), s);
    }
    const f = toBox(zoneEl(side, 'field', 0));
    if (f) boxes.set(zoneKey(side, 'field', 0), f);
    for (const pile of ['deck', 'grave', 'banished', 'extra'] as Pile[]) {
      const b = toBox(pileEl(side, pile));
      if (b) boxes.set(pileKey(side, pile), b);
    }
  }
  const ownHandBox = toBox(document.getElementById('own-hand'));
  if (ownHandBox) boxes.set('own:hand', ownHandBox);
  const oppHandBox = toBox(document.getElementById('opponent-hand-backs'));
  if (oppHandBox) boxes.set('opponent:hand', oppHandBox);
  return {
    state,
    boxes,
    ownHand: ownHandEls().map((el) => toBox(el)),
    oppHand: oppHandEls().map((el) => toBox(el)),
    defenseImg: defenseImgSizes(),
    sig: boardSignature(state),
  };
}

function motionAllowed(lowFx: boolean) {
  if (lowFx) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

/* ---------------------------------------------------------------------------------------------
 * Primitivas de desenho (DOM imperativo numa camada fixa; cada efeito se remove ao terminar).
 * ------------------------------------------------------------------------------------------- */

function makeGhost(layer: HTMLElement, box: Box, img: string, rotate = 0, extraClass = ''): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = `md-ghost${extraClass ? ` ${extraClass}` : ''}`;
  ghost.style.left = `${box.x}px`;
  ghost.style.top = `${box.y}px`;
  ghost.style.width = `${box.w}px`;
  ghost.style.height = `${box.h}px`;
  ghost.style.transform = rotate ? `rotate(${rotate}deg)` : '';
  const image = document.createElement('img');
  image.addEventListener('error', () => { if (/^\/(assets|uploads)\/cosmetics\//.test(image.getAttribute('src') || '')) restoreDefaultBack(image); });
  image.src = img;
  image.alt = '';
  image.draggable = false;
  image.referrerPolicy = 'no-referrer';
  ghost.appendChild(image);
  const flashLayer = document.createElement('span');
  flashLayer.className = 'md-flash';
  ghost.appendChild(flashLayer);
  layer.appendChild(ghost);
  return ghost;
}

/** Clarão branco sobre o fantasma: só opacidade, sem filter (barato para a GPU). */
function flash(ghost: HTMLElement, frames: number[], duration: number) {
  ghost.querySelector('.md-flash')?.animate(
    frames.map((opacity) => ({ opacity })),
    { duration, easing: 'ease-out', fill: 'forwards' },
  );
}

function setGhostImage(ghost: HTMLElement, img: string) {
  const image = ghost.querySelector('img');
  if (image) image.src = img;
}

function hideReal(el: HTMLElement | null, value = 'incoming') {
  if (!el) return;
  el.dataset.mdMotion = value;
  el.dataset.mdMotionAt = String(Date.now());
}

function showReal(el: HTMLElement | null) {
  if (!el) return;
  delete el.dataset.mdMotion;
  delete el.dataset.mdMotionAt;
}

/**
 * Prazo máximo de qualquer efeito (a cadeia mais longa — investida + estilhaços + alma — fica em ~3 s).
 * Se o navegador congelar a página sem avisar (janela coberta/minimizada em alguns sistemas), o evento
 * de fim da animação não chega; o faxineiro abaixo limpa por tempo, com setTimeout.
 */
const EFFECT_MAX_MS = 4500;

function sweepStale(layer: HTMLElement | null) {
  const now = Date.now();
  if (layer) {
    for (const child of Array.from(layer.children) as HTMLElement[]) {
      if (child.classList.contains('md-aim-pulse')) continue; // a mira dura enquanto a corrente estiver aberta
      const born = Number(child.dataset.born || 0);
      if (!born) child.dataset.born = String(now);
      else if (now - born > EFFECT_MAX_MS) child.remove();
    }
  }
  document.querySelectorAll<HTMLElement>('[data-md-motion]').forEach((el) => {
    const at = Number(el.dataset.mdMotionAt || 0);
    if (!at) el.dataset.mdMotionAt = String(now);
    else if (now - at > EFFECT_MAX_MS) showReal(el);
  });
}

/** Leva o fantasma (posicionado no destino) de `from` até o destino, em arco. */
function flyIn(ghost: HTMLElement, from: Box, to: Box, opts: { duration?: number; delay?: number; rotateFrom?: number; rotateTo?: number; lift?: number }) {
  const { duration = 520, delay = 0, rotateFrom = 0, rotateTo = 0, lift = 70 } = opts;
  const a = center(from);
  const b = center(to);
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const s0 = Math.max(0.2, from.w / to.w);
  return ghost.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${s0}) rotate(${rotateFrom}deg)`, opacity: 0.85 },
      {
        offset: 0.55,
        transform: `translate(${dx * 0.4}px, ${dy * 0.4 - lift}px) scale(${Math.max(s0, 1) * 1.16}) rotate(${(rotateFrom + rotateTo) / 2}deg)`,
        opacity: 1,
      },
      { transform: `translate(0, 0) scale(1) rotate(${rotateTo}deg)`, opacity: 1 },
    ],
    { duration, delay, easing: 'cubic-bezier(.3,.7,.25,1)', fill: 'both' },
  );
}

/** Leva o fantasma (posicionado na origem) até `to`, encolhendo. */
function flyOut(ghost: HTMLElement, from: Box, to: Box, opts: { duration?: number; delay?: number; rotate?: number; endScale?: number; lift?: number }) {
  const { duration = 480, delay = 0, rotate = 0, endScale, lift = 40 } = opts;
  const a = center(from);
  const b = center(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const s1 = endScale ?? Math.max(0.2, Math.min(1, to.w / from.w));
  return ghost.animate(
    [
      { transform: `translate(0, 0) scale(1) rotate(${rotate}deg)`, opacity: 1 },
      { offset: 0.35, transform: `translate(${dx * 0.15}px, ${dy * 0.15 - lift}px) scale(1.08) rotate(${rotate}deg)`, opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s1}) rotate(${rotate}deg)`, opacity: 0.15 },
    ],
    { duration, delay, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' },
  );
}

function ring(layer: HTMLElement, box: Box, tone: 'gold' | 'teal' | 'violet' | 'red' | 'white', size = 1) {
  const c = center(box);
  const d = Math.max(box.w, box.h) * 1.15 * size;
  const el = document.createElement('div');
  el.className = `md-ring md-tone-${tone}`;
  el.style.left = `${c.x - d / 2}px`;
  el.style.top = `${c.y - d / 2}px`;
  el.style.width = `${d}px`;
  el.style.height = `${d}px`;
  layer.appendChild(el);
  el.animate(
    [
      { transform: 'scale(.35)', opacity: 0.95 },
      { transform: 'scale(1.25)', opacity: 0 },
    ],
    { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)' },
  ).onfinish = () => el.remove();
}

function impact(layer: HTMLElement, point: { x: number; y: number }, big = false) {
  const size = big ? 220 : 150;
  const burst = document.createElement('div');
  burst.className = 'md-impact';
  burst.style.left = `${point.x - size / 2}px`;
  burst.style.top = `${point.y - size / 2}px`;
  burst.style.width = `${size}px`;
  burst.style.height = `${size}px`;
  layer.appendChild(burst);
  burst.animate(
    [
      { transform: 'scale(.2) rotate(0deg)', opacity: 1 },
      { offset: 0.35, transform: 'scale(1) rotate(25deg)', opacity: 1 },
      { transform: 'scale(1.35) rotate(40deg)', opacity: 0 },
    ],
    { duration: 480, easing: 'ease-out' },
  ).onfinish = () => burst.remove();
  const sparks = isMobileArenaDevice() ? 3 : 6;
  for (let i = 0; i < sparks; i++) {
    const spark = document.createElement('div');
    spark.className = 'md-spark';
    spark.style.left = `${point.x - 3}px`;
    spark.style.top = `${point.y - 3}px`;
    layer.appendChild(spark);
    const angle = (Math.PI * 2 * i) / sparks + Math.random() * 0.6;
    const dist = (big ? 120 : 80) + Math.random() * 50;
    spark.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(.3)`, opacity: 0 },
      ],
      { duration: 420 + Math.random() * 200, easing: 'cubic-bezier(.1,.7,.3,1)' },
    ).onfinish = () => spark.remove();
  }
}

function shake(el: Element | null, strength = 6, duration = 320) {
  if (!el) return;
  const s = strength;
  (el as HTMLElement).animate(
    [
      { transform: 'translate(0,0)' },
      { transform: `translate(${-s}px, ${s * 0.4}px)` },
      { transform: `translate(${s}px, ${-s * 0.3}px)` },
      { transform: `translate(${-s * 0.6}px, ${-s * 0.4}px)` },
      { transform: `translate(${s * 0.4}px, ${s * 0.3}px)` },
      { transform: 'translate(0,0)' },
    ],
    { duration, easing: 'ease-out', composite: 'add' },
  );
}

/** Carta se partindo em estilhaços; uma "alma" de luz segue até o cemitério. */
function shatter(layer: HTMLElement, ghost: HTMLElement, box: Box, img: string, rotate: number, graveBox: Box | null, delay = 0) {
  const run = () => {
    flash(ghost, [0, 0.55, 0.9], 160);
    ghost
      .animate(
        [
          { transform: `rotate(${rotate}deg) translate(0,0)` },
          { transform: `rotate(${rotate}deg) translate(-3px,1px)` },
          { transform: `rotate(${rotate}deg) translate(3px,-1px)` },
        ],
        { duration: 160, easing: 'linear', fill: 'forwards' },
      )
      .onfinish = () => {
      ghost.remove();
      const wrap = document.createElement('div');
      wrap.className = 'md-shards';
      wrap.style.left = `${box.x}px`;
      wrap.style.top = `${box.y}px`;
      wrap.style.width = `${box.w}px`;
      wrap.style.height = `${box.h}px`;
      wrap.style.transform = rotate ? `rotate(${rotate}deg)` : '';
      layer.appendChild(wrap);
      const cols = 2;
      const rows = isMobileArenaDevice() ? 2 : 3;
      const sw = box.w / cols;
      const sh = box.h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shard = document.createElement('div');
          shard.className = 'md-shard';
          shard.style.left = `${c * sw}px`;
          shard.style.top = `${r * sh}px`;
          shard.style.width = `${sw + 0.5}px`;
          shard.style.height = `${sh + 0.5}px`;
          shard.style.backgroundImage = `url("${img}")`;
          shard.style.backgroundSize = `${box.w}px ${box.h}px`;
          shard.style.backgroundPosition = `${-c * sw}px ${-r * sh}px`;
          wrap.appendChild(shard);
          const vx = (c - (cols - 1) / 2) * (40 + Math.random() * 60) + (Math.random() - 0.5) * 30;
          const vy = (r - (rows - 1) / 2) * (30 + Math.random() * 45) + 20 + Math.random() * 40;
          const rz = (Math.random() - 0.5) * 220;
          shard.animate(
            [
              { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1 },
              { offset: 0.25, transform: `translate(${vx * 0.35}px, ${vy * 0.2 - 12}px) rotate(${rz * 0.3}deg) scale(1)`, opacity: 1 },
              { transform: `translate(${vx}px, ${vy}px) rotate(${rz}deg) scale(.6)`, opacity: 0 },
            ],
            { duration: 700 + Math.random() * 200, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
          );
        }
      }
      ring(layer, box, 'red', 1.1);
      window.setTimeout(() => wrap.remove(), 1000);
      if (graveBox) {
        const orb = document.createElement('div');
        orb.className = 'md-orb';
        const c0 = center(box);
        const c1 = center(graveBox);
        orb.style.left = `${c0.x - 9}px`;
        orb.style.top = `${c0.y - 9}px`;
        layer.appendChild(orb);
        orb.animate(
          [
            { transform: 'translate(0,0) scale(.4)', opacity: 0 },
            { offset: 0.25, transform: 'translate(0,-18px) scale(1.2)', opacity: 1 },
            { transform: `translate(${c1.x - c0.x}px, ${c1.y - c0.y}px) scale(.6)`, opacity: 0.2 },
          ],
          { duration: 620, delay: 180, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' },
        ).onfinish = () => {
          orb.remove();
          ring(layer, graveBox, 'violet', 0.8);
        };
      }
    };
  };
  if (delay > 0) window.setTimeout(run, delay);
  else run();
}

/* --------------------------------------------------------------------------------------------- */

export function DuelCardMotion() {
  const sleeves = useDuelSleeves();
  const duelState = useDuelStore((s) => s.duelState);
  const visualEvent = useDuelStore((s) => s.visualEvent);
  const lowFx = useDuelStore((s) => s.lowFx);

  const layerRef = useRef<HTMLDivElement | null>(null);
  const snapRef = useRef<Snapshot | null>(null);
  const pendingRef = useRef<PendingDepartures | null>(null);
  const aimRef = useRef<{ elements: HTMLElement[]; pulses: HTMLElement[]; timer: number } | null>(null);
  const timersRef = useRef<Set<number>>(new Set());
  const lowFxRef = useRef(lowFx);
  lowFxRef.current = lowFx;
  // Tela girada/redimensionada desde a última medição: as caixas guardadas não valem mais.
  const layoutDirtyRef = useRef(true);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  };

  const clearAim = () => {
    if (!aimRef.current) return;
    window.clearTimeout(aimRef.current.timer);
    for (const el of aimRef.current.elements) delete el.dataset.mdAim;
    for (const pulse of aimRef.current.pulses) pulse.remove();
    aimRef.current = null;
  };

  const setAim = (info: AttackInfo) => {
    clearAim();
    const defender: Side = info.side === 'own' ? 'opponent' : 'own';
    const elements: HTMLElement[] = [];
    const attackerEl = zoneEl(info.side, 'monster', info.attackerSlot);
    const targetEl = info.targetSlot == null ? barEl(defender) : zoneEl(defender, 'monster', info.targetSlot);
    // Lê as posições antes de mexer no DOM.
    const attackerBox = toBox(attackerEl);
    const targetBox = toBox(targetEl);
    const pulses: HTMLElement[] = [];
    const layer = layerRef.current;
    const addPulse = (box: Box | null, tone: 'attacker' | 'target') => {
      if (!box || !layer) return;
      const c = center(box);
      const d = Math.max(box.w, box.h) * 1.1;
      const pulse = document.createElement('div');
      pulse.className = `md-aim-pulse md-aim-${tone}`;
      pulse.style.left = `${c.x - d / 2}px`;
      pulse.style.top = `${c.y - d / 2}px`;
      pulse.style.width = `${d}px`;
      pulse.style.height = `${d}px`;
      layer.appendChild(pulse);
      // Só transform/opacity: roda no compositor, sem repintar a zona a cada quadro.
      pulse.animate(
        [
          { transform: 'scale(.7)', opacity: 0.85 },
          { transform: 'scale(1.15)', opacity: 0 },
        ],
        { duration: 900, iterations: Infinity, easing: 'ease-out' },
      );
      pulses.push(pulse);
    };
    if (attackerEl) {
      attackerEl.dataset.mdAim = 'attacker';
      elements.push(attackerEl);
    }
    if (targetEl) {
      targetEl.dataset.mdAim = 'target';
      elements.push(targetEl);
    }
    addPulse(attackerBox, 'attacker');
    addPulse(targetBox, 'target');
    aimRef.current = { elements, pulses, timer: window.setTimeout(clearAim, AIM_TIMEOUT_MS) };
  };

  /** Executa as saídas de campo (destruição, banimento, retorno). */
  const runDepartures = (list: Departure[], delay = 0) => {
    const layer = layerRef.current;
    if (!layer) return;
    // Posições das pilhas vêm do último snapshot: nada de forçar layout no meio das escritas.
    const boxes = snapRef.current?.boxes;
    for (const dep of list) {
      const destBox =
        dep.dest === 'hand'
          ? (boxes?.get(`${dep.side}:hand`) ?? null)
          : dep.dest === 'other'
            ? null
            : (boxes?.get(pileKey(dep.side, dep.dest)) ?? null);
      const img = cardImage(dep.card, sleeves[dep.side]);
      if (dep.dest === 'grave' && (dep.reason === 'destroy' || (dep.reason === undefined && dep.zone === 'monster'))) {
        shatter(layer, dep.ghost, dep.box, img, dep.rotate, destBox, delay);
        continue;
      }
      const start = () => {
        if(dep.reason==='release'){flash(dep.ghost,[0,.8,0],380);dep.ghost.classList.add('md-ghost-tribute');}
        if (dep.dest === 'banished') dep.ghost.classList.add('md-ghost-banish');
        else if (dep.dest === 'grave') dep.ghost.classList.add('md-ghost-grave');
        else dep.ghost.classList.add('md-ghost-glow');
        if (!destBox) {
          dep.ghost.animate([{ opacity: 1 }, { opacity: 0, transform: `rotate(${dep.rotate}deg) scale(.8)` }], { duration: 380, fill: 'forwards' }).onfinish = () =>
            dep.ghost.remove();
          return;
        }
        const anim = flyOut(dep.ghost, dep.box, destBox, {
          rotate: dep.rotate,
          duration: dep.dest === 'banished' ? 620 : 520,
          endScale: dep.dest === 'hand' ? 0.7 : undefined,
        });
        anim.onfinish = () => {
          dep.ghost.remove();
          if (dep.dest !== 'hand') ring(layer, destBox, dep.dest === 'banished' ? 'white' : 'violet', 0.8);
        };
      };
      if (delay > 0) later(start, delay);
      else start();
    }
  };

  /** Investida do atacante. `attackerGhost` existe quando o atacante também saiu de campo. */
  const lunge = (info: AttackInfo, state: DuelState, attackerDeparture: Departure | null, onImpact?: () => void) => {
    const layer = layerRef.current;
    if (!layer) return;
    const defender: Side = info.side === 'own' ? 'opponent' : 'own';
    const zone = zoneEl(info.side, 'monster', info.attackerSlot);
    const zoneBox = toBox(zone);
    const targetEl = info.targetSlot == null ? lpEl(defender) : zoneEl(defender, 'monster', info.targetSlot);
    const targetBox = toBox(targetEl);
    if (!zoneBox || !targetBox) return;
    const players = playersOf(state);
    const prevPlayers = snapRef.current ? playersOf(snapRef.current.state) : null;
    const card =
      players[info.side]?.field?.monsters?.[info.attackerSlot] ??
      prevPlayers?.[info.side]?.field?.monsters?.[info.attackerSlot] ??
      attackerDeparture?.card ??
      null;
    const defense = isDefense(card, 'monster');
    const box =
      attackerDeparture?.box ??
      cardBoxInZone(zoneBox, defense, snapRef.current?.defenseImg.get(zoneKey(info.side, 'monster', info.attackerSlot)));
    const rotate = defense ? 90 : 0;
    const ghost = attackerDeparture?.ghost ?? makeGhost(layer, box, cardImage(card, sleeves[info.side]), rotate, 'md-ghost-attacker');
    ghost.classList.add('md-ghost-attacker');
    if (!attackerDeparture) hideReal(zone, 'attacking');
    const a = center(box);
    const t = center(targetBox);
    const dx = t.x - a.x;
    const dy = t.y - a.y;
    const k = info.targetSlot == null ? 0.92 : 0.72;
    const r = `rotate(${rotate}deg)`;
    const anim = ghost.animate(
      [
        { transform: `translate(0,0) scale(1) ${r}` },
        { offset: 0.22, transform: `translate(${-dx * 0.06}px, ${-dy * 0.06}px) scale(1.07) ${r}`, easing: 'cubic-bezier(.6,0,1,.6)' },
        { offset: LUNGE_IMPACT_AT, transform: `translate(${dx * k}px, ${dy * k}px) scale(1.16) ${r}` },
        { offset: 0.6, transform: `translate(${dx * (k - 0.07)}px, ${dy * (k - 0.07)}px) scale(1.1) ${r}`, easing: 'cubic-bezier(.3,.6,.3,1)' },
        { transform: `translate(0,0) scale(1) ${r}` },
      ],
      { duration: LUNGE_MS, fill: 'forwards' },
    );
    later(() => {
      const direct = info.targetSlot == null;
      const point = direct ? center(targetBox) : { x: a.x + dx * (k + 0.12), y: a.y + dy * (k + 0.12) };
      impact(layer, point, direct);
      shake(targetEl, direct ? 8 : 6, 360);
      onImpact?.();
    }, LUNGE_MS * LUNGE_IMPACT_AT);
    anim.onfinish = () => {
      if (attackerDeparture) {
        runDepartures([attackerDeparture]);
        return;
      }
      ghost.remove();
      showReal(zone);
    };
  };

  // Diferença entre estados → chegadas, saídas, compras, viradas e trocas de posição.
  useLayoutEffect(() => {
    const prev = snapRef.current;
    const layer = layerRef.current;
    if (!duelState) {
      snapRef.current = null;
      return;
    }
    // Modo leve: nada anima, então não há o que medir (a próxima animação recomeça do zero).
    if (!motionAllowed(lowFxRef.current)) {
      snapRef.current = null;
      return;
    }
    const sameDuel = prev && Number(prev.state.duelId) === Number(duelState.duelId);
    if (!sameDuel || !layer) {
      snapRef.current = takeSnapshot(duelState);
      layoutDirtyRef.current = false;
      return;
    }
    // Nada que se mova mudou: mantém as medidas e só avança o estado de referência.
    if (!layoutDirtyRef.current && boardSignature(duelState) === prev.sig) {
      snapRef.current = { ...prev, state: duelState };
      return;
    }
    layoutDirtyRef.current = false;

    // Todas as leituras de posição numa passada só, antes de criar qualquer elemento.
    const cur = takeSnapshot(duelState);
    const P = playersOf(prev.state);
    const N = playersOf(duelState);
    const departures: Departure[] = [];
    const events=duelState.ocgVisual&&Number(duelState.ocgRevision)===Number(prev.state.ocgRevision)+1?duelState.ocgVisual.events:[];
    const isCore=Boolean(duelState.ocgVisual);
    const sideFor=(seat:number):Side=>duelState.playerOrder[seat]===duelState.viewerId?'own':'opponent';
    const fieldKey=(r:{controller:number;location:number;sequence:number})=>zoneKey(sideFor(r.controller),r.location===4?'monster':r.sequence===5?'field':'spell',r.location===8&&r.sequence===5?0:r.sequence);
    const transfers=events.filter(e=>e.kind==='control');
    const shuffled=new Set(events.flatMap(e=>e.kind==='shuffleSet'?e.slots.map(fieldKey):[]));
    const exits=events.filter(e=>e.kind==='fieldDeparture');
    const lpDrop: Record<Side, number> = { own: 0, opponent: 0 };

    for (const side of ['own', 'opponent'] as Side[]) {
      const p = P[side];
      const n = N[side];
      if (!p || !n) continue;
      lpDrop[side] = Math.max(0, Number(p.lifePoints || 0) - Number(n.lifePoints || 0));

      const prevSlots = fieldSlots(p);
      const nextSlots = fieldSlots(n);
      let handFrom = handCount(p) - handCount(n); // cartas que saíram da mão neste estado
      let extraFrom = Number(p.extraDeckCount || 0) - Number(n.extraDeckCount || 0);
      let deckFrom = Number(p.deckCount || 0) - Number(n.deckCount || 0);
      const arrivedIds = new Set<string>();
      const usedHand = new Set<number>();

      for (let i = 0; i < prevSlots.length; i++) {
        const [zone, slot, before] = prevSlots[i];
        const after = nextSlots[i][2];
        const key = zoneKey(side, zone, slot);
        const zBox = prev.boxes.get(key) ?? cur.boxes.get(key);
        if (!zBox) continue;

        // Do not track individual face-down identities through a shuffle.
        if(shuffled.has(key))continue;
        const transferOut=transfers.find(e=>fieldKey(e.from)===key);
        const transferIn=transfers.find(e=>fieldKey(e.to)===key);
        // Saída de campo
        if (before && (!after || !sameCard(before, after)) && !transferOut) {
          let dest: Destination = 'other';
          if (inList(n.graveyard, before)) dest = 'grave';
          else if (inList(n.banished, before)) dest = 'banished';
          else if (side === 'own' && inList(n.hand, before)) dest = 'hand';
          else if ((n.graveyard?.length ?? 0) > (p.graveyard?.length ?? 0)) dest = 'grave';
          else if (banishedCount(n) > banishedCount(p)) dest = 'banished';
          else if (handCount(n) > handCount(p)) dest = 'hand';
          else if (Number(n.extraDeckCount || 0) > Number(p.extraDeckCount || 0)) dest = 'extra';
          else if (Number(n.deckCount || 0) > Number(p.deckCount || 0)) dest = 'deck';
          const exact=exits.find(e=>fieldKey(e.card)===key);
          if(exact)dest=({1:'deck',2:'hand',16:'grave',32:'banished',64:'extra'} as Record<number,Destination>)[exact.destination]??'other';
          const defense = isDefense(before, zone);
          const cBox = zone === 'field' ? zBox : cardBoxInZone(zBox, defense, prev.defenseImg.get(key));
          const rotate = defense ? 90 : 0;
          const ghost = makeGhost(layer, cBox, cardImage(before, sleeves[side]), rotate, before && isHidden(before) && side === 'own' ? 'md-ghost-set' : '');
          departures.push({ side, zone, slot, card: before, box: cBox, rotate, dest, reason:exact?.action??(isCore?'other':undefined), ghost });
        }

        // Chegada ao campo
        if (after && (!before || !sameCard(before, after) || transferIn)) {
          const el = zoneEl(side, zone, slot);
          const toZone = cur.boxes.get(key);
          if (!toZone) continue;
          const defense = isDefense(after, zone);
          const to = zone === 'field' ? toZone : cardBoxInZone(toZone, defense, cur.defenseImg.get(key));
          const rotateTo = defense ? 90 : 0;
          let from: Box | null = transferIn?prev.boxes.get(fieldKey(transferIn.from))??null:null;
          let fromHand = false;
          let dropped = false;
          if (!from && side === 'own' && after.instanceId) {
            // Carta da mão anterior que saiu da mão e tem a mesma identidade.
            const key = cardIdentity(after);
            const left = newArrivals(n.hand, p.hand);
            const idx = p.hand?.findIndex((c, i) => left[i] && cardIdentity(c) === key && !usedHand.has(i)) ?? -1;
            if (idx >= 0) usedHand.add(idx);
            if (idx >= 0 && prev.ownHand[idx]) {
              // Arrastada e já pousada na zona: a animação parte de onde ela está.
              const landed = takeDrop();
              from = landed ?? prev.ownHand[idx];
              dropped = Boolean(landed);
              fromHand = true;
              handFrom -= 1;
            }
          }
          if (!from && inList(p.graveyard, after) && !inList(n.graveyard, after)) from = prev.boxes.get(pileKey(side, 'grave')) ?? null;
          if (!from && inList(p.banished, after) && !inList(n.banished, after)) from = prev.boxes.get(pileKey(side, 'banished')) ?? null;
          if (!from && extraFrom > 0) {
            from = prev.boxes.get(pileKey(side, 'extra')) ?? null;
            extraFrom -= 1;
          }
          if (!from && side === 'opponent' && handFrom > 0 && prev.oppHand.length) {
            from = prev.oppHand[Math.floor(prev.oppHand.length / 2)] ?? null;
            fromHand = true;
            handFrom -= 1;
          }
          if (!from && deckFrom > 0 && !(side === 'own' && n.hand.length > p.hand.length)) {
            from = prev.boxes.get(pileKey(side, 'deck')) ?? null;
            deckFrom -= 1;
          }
          const arrivedKey = cardIdentity(after);
          if (arrivedKey) arrivedIds.add(arrivedKey);

          const finalImg = cardImage(after, sleeves[side]);
          const tone = zone === 'monster' ? (isHidden(after) ? 'teal' : 'gold') : zone === 'field' ? 'violet' : 'teal';
          if (!from) {
            // Aparece no lugar (efeito especial sem origem visível).
            const ghost = makeGhost(layer, to, finalImg, rotateTo, 'md-ghost-glow');
            hideReal(el);
            flash(ghost, [0.9, 0], 420);
            ghost.animate(
              [
                { transform: `rotate(${rotateTo}deg) scale(1.5)`, opacity: 0 },
                { transform: `rotate(${rotateTo}deg) scale(1)`, opacity: 1 },
              ],
              { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'both' },
            ).onfinish = () => {
              ghost.remove();
              showReal(el);
              ring(layer, toZone, tone);
            };
            continue;
          }
          // Do oponente a carta sai da mão virada e só mostra a frente no meio do voo.
          // Sua carta baixada sai da mão de frente e vira para baixo no meio do voo.
          const startImg = transferIn ? (isHidden(after)?sleeves[side]:finalImg) :
            side === 'opponent' && fromHand
              ? sleeves[side]
              : side === 'own' && fromHand && isHidden(after)
                ? boardCardArt(after.imageUrl) || CARD_BACK
                : finalImg;
          const ghost = makeGhost(layer, to, startImg, rotateTo, 'md-ghost-flying');
          hideReal(el);
          const duration = dropped ? 220 : 560;
          if (startImg !== finalImg) later(() => setGhostImage(ghost, finalImg), duration * 0.5);
          flyIn(ghost, from, to, { duration, rotateFrom: 0, rotateTo, lift: dropped ? 0 : 70 }).onfinish = () => {
            ghost.remove();
            showReal(el);
            ring(layer, toZone, tone);
            if (zone === 'monster' && !isHidden(after)) shake(el, 3, 220);
          };
          continue;
        }

        // Mesma carta: virou para cima ou trocou de posição.
        if (before && after) {
          const el = zoneEl(side, zone, slot);
          if (isHidden(before) && !isHidden(after)) {
            el?.animate(
              [{ transform: 'perspective(600px) rotateY(90deg)' }, { transform: 'perspective(600px) rotateY(0deg)' }],
              { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' },
            );
            const b = cur.boxes.get(key);
            if (b) ring(layer, b, 'gold', 0.9);
          } else if (zone === 'monster' && (before.position || 'attack') !== (after.position || 'attack')) {
            const img = el?.querySelector('img');
            const toDefense = (after.position || 'attack') === 'defense';
            img?.animate(
              [{ transform: `rotate(${toDefense ? 0 : 90}deg)` }, { transform: `rotate(${toDefense ? 90 : 0}deg)` }],
              { duration: 320, easing: 'cubic-bezier(.3,.7,.3,1)' },
            );
          }
        }
      }

      // Compra: cartas novas na mão vindas do deck (ou do cemitério).
      if (side === 'own') {
        const isNew = newArrivals(p.hand, n.hand);
        const handEls = ownHandEls();
        (n.hand ?? []).forEach((card, idx) => {
          const key = cardIdentity(card);
          if (!key || !isNew[idx] || arrivedIds.has(key)) return;
          const wasOnField = fieldSlots(p).some(([, , c]) => cardIdentity(c) === key);
          if (wasOnField) return; // a saída de campo já anima o retorno
          const fromGrave = inList(p.graveyard, card);
          const from = fromGrave ? prev.boxes.get(pileKey(side, 'grave')) : prev.boxes.get(pileKey(side, 'deck'));
          const el = handEls[idx];
          const to = cur.ownHand[idx];
          if (!el || !from || !to) return;
          const ghost = makeGhost(layer, to, sleeves[side], 0, 'md-ghost-flying');
          hideReal(el);
          const duration = 400;
          later(() => setGhostImage(ghost, boardCardArt(card.imageUrl) || CARD_BACK), duration * 0.55);
          flyIn(ghost, from, to, { duration, delay: idx * 40, lift: 50 }).onfinish = () => {
            ghost.remove();
            showReal(el);
          };
        });
      } else {
        const drawn = Math.min(handCount(n) - handCount(p), Number(p.deckCount || 0) - Number(n.deckCount || 0));
        if (drawn > 0) {
          const from = prev.boxes.get(pileKey(side, 'deck'));
          const handEls = oppHandEls();
          for (let k = 0; k < drawn; k++) {
            const idx = handEls.length - 1 - k;
            const el = handEls[idx];
            const to = cur.oppHand[idx];
            if (!el || !from || !to) continue;
            const ghost = makeGhost(layer, to, sleeves[side], 0, 'md-ghost-flying');
            hideReal(el);
            flyIn(ghost, from, to, { duration: 480, delay: k * 60, lift: 30 }).onfinish = () => {
              ghost.remove();
              showReal(el);
            };
          }
        }
      }

    }

    // Fechamento da corrente de um ataque: é aqui que o combate se resolve.
    const prevCtx = prev.state.chain?.context;
    const nextCtx = duelState.chain?.context;
    const attackResolvedNow =
      prevCtx?.kind === 'attack' &&
      prevCtx.attackerSlot != null &&
      !(nextCtx?.kind === 'attack' && nextCtx.attackerSlot === prevCtx.attackerSlot);

    if (pendingRef.current?.timer != null) {
      // Um estado novo chegou antes do fim da espera anterior: solta as saídas pendentes já.
      window.clearTimeout(pendingRef.current.timer);
      runDepartures(pendingRef.current.list);
      pendingRef.current = null;
    }

    if (attackResolvedNow && prevCtx) {
      clearAim();
      const side: Side = Number(prevCtx.playerId) === Number(duelState.viewerId) ? 'own' : 'opponent';
      const info: AttackInfo = { side, attackerSlot: Number(prevCtx.attackerSlot), targetSlot: prevCtx.targetSlot == null ? null : Number(prevCtx.targetSlot) };
      startAttack(info, duelState, departures, lpDrop);
    } else if (departures.length) {
      pendingRef.current = {
        list: departures,
        lpDrop,
        timer: later(() => {
          const pending = pendingRef.current;
          pendingRef.current = null;
          if (pending) runDepartures(pending.list);
        }, DEPARTURE_HOLD_MS),
      };
    }

    for (const side of ['own', 'opponent'] as Side[]) {
      if (lpDrop[side] > 0 && !attackResolvedNow && (!isCore||events.some(e=>e.kind==='lp'&&e.action==='damage'&&sideFor(e.player)===side))) shake(lpEl(side), 6, 380);
    }

    snapRef.current = cur;
  }, [duelState, lowFx]);

  /** Decide se a investida faz sentido e encadeia as saídas de campo no impacto. */
  function startAttack(info: AttackInfo, state: DuelState, departures: Departure[], lpDrop: Record<Side, number>) {
    const defender: Side = info.side === 'own' ? 'opponent' : 'own';
    const attackerDep = departures.find((d) => d.side === info.side && d.zone === 'monster' && d.slot === info.attackerSlot) ?? null;
    const targetHit =
      info.targetSlot == null
        ? lpDrop[defender] > 0
        : departures.some((d) => d.side === defender && d.zone === 'monster' && d.slot === info.targetSlot);
    // Atacante saiu de campo e o alvo ficou intacto: o ataque foi interrompido (armadilha etc.).
    if (attackerDep && !targetHit && lpDrop[info.side] === 0) {
      runDepartures(departures);
      return;
    }
    const others = departures.filter((d) => d !== attackerDep);
    lunge(info, state, attackerDep, () => runDepartures(others));
  }

  // Evento de ataque: mira (corrente aberta) ou investida imediata (combate já resolvido).
  useEffect(() => {
    if (!visualEvent || visualEvent.type !== 'ATTACK') return;
    const state = useDuelStore.getState().duelState;
    if (!state || Number(visualEvent.duelId) !== Number(state.duelId)) return;
    if (!motionAllowed(lowFxRef.current) || visualEvent.attackerSlot == null) return;
    const side: Side = Number(visualEvent.playerId) === Number(state.viewerId) ? 'own' : 'opponent';
    const info: AttackInfo = {
      side,
      attackerSlot: Number(visualEvent.attackerSlot),
      targetSlot: visualEvent.targetSlot == null ? null : Number(visualEvent.targetSlot),
    };
    const ctx = state.chain?.context;
    if (ctx?.kind === 'attack' && Number(ctx.attackerSlot) === info.attackerSlot) {
      setAim(info);
      return;
    }
    const pending = pendingRef.current;
    if (pending?.timer != null) window.clearTimeout(pending.timer);
    pendingRef.current = null;
    startAttack(info, state, pending?.list ?? [], pending?.lpDrop ?? { own: 0, opponent: 0 });
  }, [visualEvent]);

  useEffect(() => {
    const markDirty = () => {
      layoutDirtyRef.current = true;
    };
    window.addEventListener('resize', markDirty, { passive: true });
    window.addEventListener('orientationchange', markDirty, { passive: true });
    document.addEventListener('fullscreenchange', markDirty);
    return () => {
      window.removeEventListener('resize', markDirty);
      window.removeEventListener('orientationchange', markDirty);
      document.removeEventListener('fullscreenchange', markDirty);
    };
  }, []);

  // Faxineiro: remove efeitos e devolve cartas escondidas que passaram do prazo.
  useEffect(() => {
    if (lowFx) return;
    const id = window.setInterval(() => {
      const layer = layerRef.current;
      if (layer?.childElementCount || document.querySelector('[data-md-motion]')) sweepStale(layer);
    }, 1000);
    return () => window.clearInterval(id);
  }, [lowFx]);

  // Modo leve / aba oculta / desmontagem: limpa tudo.
  useEffect(() => {
    if (!lowFx) return;
    const layer=layerRef.current;
    layer?.getAnimations?.({ subtree: true })?.forEach(animation => animation.cancel());
    layer?.replaceChildren();
    document.querySelectorAll<HTMLElement>('[data-md-motion]').forEach(showReal);
    for(const timer of timersRef.current)window.clearTimeout(timer);
    timersRef.current.clear();
    if(pendingRef.current?.timer!=null)window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
    snapRef.current = null;
    clearAim();
  }, [lowFx]);

  useEffect(() => {
    const timers = timersRef.current;
    const onVisibility = () => {
      if (!document.hidden) return;
      layerRef.current?.replaceChildren();
      document.querySelectorAll<HTMLElement>('[data-md-motion]').forEach((el) => delete el.dataset.mdMotion);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      if (pendingRef.current?.timer != null) window.clearTimeout(pendingRef.current.timer);
      clearAim();
      document.querySelectorAll<HTMLElement>('[data-md-motion]').forEach((el) => delete el.dataset.mdMotion);
    };
  }, []);

  return createPortal(<div ref={layerRef} className="md-motion-layer" aria-hidden="true" />, document.body);
}
