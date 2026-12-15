import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDuelStore } from '@/features/duel/store/duel.store';
import type { DuelCard, DuelState, DuelTargetRef } from '@/features/duel/types/duel.types';

/**
 * Setas curvas (em arco) ligando quem age ao alvo, para os dois duelistas lerem a jogada:
 * - ataque declarado: do atacante até o monstro alvo (ou até os pontos de vida, no ataque direto);
 * - elo da corrente com alvo público: da carta ativada até o alvo, numerada pelo elo;
 * - ativações e escolhas de alvo enviadas como evento visual.
 * As setas ficam enquanto a corrente estiver aberta; sem corrente, somem em alguns segundos.
 * Só leitura: não captura cliques nem muda o jogo.
 */

type Side = 'own' | 'opponent';
type Tone = 'attack' | 'own' | 'rival' | 'relation';

/** Ponto lógico do tabuleiro (resolvido para coordenadas na hora de desenhar). */
type Anchor =
  | { side: Side; kind: 'monster' | 'spell'; slot: number }
  | { side: Side; kind: 'field' | 'lp' | 'player' };

interface LogicalArrow {
  key: string;
  from: Anchor;
  to: Anchor;
  tone: Tone;
  label?: string;
}

interface TransientArrow extends LogicalArrow {
  /** 'chain': some quando a corrente fecha; número: instante (ms) em que expira. */
  until: 'chain' | number;
}

interface DrawnArrow {
  key: string;
  tone: Tone;
  label?: string;
  d: string;
  head: { x: number; y: number; angle: number };
  mid: { x: number; y: number };
}

const TRANSIENT_MS = 2600;
const SOURCE_MEMORY_MS = 6000;

function sideOf(state: DuelState, playerId: number | null | undefined): Side {
  return Number(playerId) === Number(state.viewerId) ? 'own' : 'opponent';
}

function anchorKey(a: Anchor) {
  return 'slot' in a ? `${a.side}:${a.kind}:${a.slot}` : `${a.side}:${a.kind}`;
}

function refToAnchor(state: DuelState, ref: DuelTargetRef | null | undefined): Anchor | null {
  if (!ref || ref.ownerId == null) return null;
  const side = sideOf(state, ref.ownerId);
  if (ref.zone === 'fieldSpell') return { side, kind: 'field' };
  if ((ref.zone === 'monster' || ref.zone === 'spell') && ref.slot != null && ref.slot >= 0 && ref.slot < 5) {
    return { side, kind: ref.zone, slot: Number(ref.slot) };
  }
  return null;
}

function anchorEl(a: Anchor): HTMLElement | null {
  if (a.kind === 'monster' || a.kind === 'spell') {
    const row = document.getElementById(`${a.side}-${a.kind === 'monster' ? 'monsters' : 'spells'}`);
    return (row?.querySelectorAll<HTMLElement>('.zone')[a.slot] as HTMLElement | undefined) ?? null;
  }
  if (a.kind === 'field') return document.getElementById(`${a.side}-field-zone`);
  const bar = document.querySelector<HTMLElement>(`.duel-player-bars .${a.side === 'own' ? 'own' : 'opponent'}-bar`);
  if (a.kind === 'lp') return bar?.querySelector<HTMLElement>('.lp-block') ?? bar;
  return bar?.querySelector<HTMLElement>('.player-avatar') ?? bar;
}

/** Onde está a carta de um elo: zona de magia/armadilha, de monstro, de campo ou (da mão) a tag do jogador. */
function linkSource(state: DuelState, playerId: number, cardId: number | undefined): Anchor {
  const side = sideOf(state, playerId);
  const player = state.players?.[String(playerId)];
  const matches = (c: { id?: number; hidden?: boolean } | null | undefined) =>
    Boolean(c && !c.hidden && cardId != null && Number(c.id) === Number(cardId));
  const spellSlot = player?.field?.spells?.findIndex(matches) ?? -1;
  if (spellSlot >= 0) return { side, kind: 'spell', slot: spellSlot };
  const monsterSlot = player?.field?.monsters?.findIndex(matches) ?? -1;
  if (monsterSlot >= 0) return { side, kind: 'monster', slot: monsterSlot };
  if (matches(player?.field?.fieldSpell)) return { side, kind: 'field' };
  return { side, kind: 'player' };
}

/** Setas que o próprio estado descreve (valem para quem reconecta no meio da corrente). */
function arrowsFromState(state: DuelState): LogicalArrow[] {
  const chain = state.chain;
  if (!chain) return [];
  const out: LogicalArrow[] = [];
  const ctx = chain.context;
  if (ctx?.kind === 'attack' && ctx.attackerSlot != null && ctx.playerId != null) {
    const side = sideOf(state, ctx.playerId);
    const defender: Side = side === 'own' ? 'opponent' : 'own';
    const from: Anchor = { side, kind: 'monster', slot: Number(ctx.attackerSlot) };
    const to: Anchor = ctx.targetSlot == null ? { side: defender, kind: 'lp' } : { side: defender, kind: 'monster', slot: Number(ctx.targetSlot) };
    out.push({ key: `atk:${anchorKey(from)}>${anchorKey(to)}`, from, to, tone: 'attack', label: '⚔' });
  }
  for (const link of chain.links ?? []) {
    const to = refToAnchor(state, link.target);
    if (!to) continue;
    const from = linkSource(state, link.playerId, link.card?.id);
    out.push({
      key: `link:${anchorKey(from)}>${anchorKey(to)}`,
      from,
      to,
      tone: sideOf(state, link.playerId) === 'own' ? 'own' : 'rival',
      label: String(link.index),
    });
  }
  return out;
}

/** A relação persistente é pública; só desenhamos seu arco ao inspecionar uma das cartas. */
function relationArrows(state:DuelState,selected:DuelCard|null):LogicalArrow[]{
 if(!selected?.instanceId||state.status!=='active')return [];
 const out:LogicalArrow[]=[];
 for(const [i,r] of (state.ocgVisual?.relations??[]).entries()){
  const ref=(f:typeof r.source):DuelTargetRef=>({ownerId:state.playerOrder[f.controller],zone:f.location===4?'monster':f.sequence===5?'fieldSpell':'spell',slot:f.sequence});
  const cardAt=(f:typeof r.source)=>{const p=state.players[String(state.playerOrder[f.controller])];return f.location===4?p?.field.monsters[f.sequence]:f.sequence===5?p?.field.fieldSpell:p?.field.spells[f.sequence];};
  const a=cardAt(r.source),b=cardAt(r.target);
  if(!a||!b||a.hidden||a.faceDown||b.hidden||b.faceDown||![a.instanceId,b.instanceId].includes(selected.instanceId))continue;
  const from=refToAnchor(state,ref(r.source)),to=refToAnchor(state,ref(r.target));
  if(from&&to)out.push({key:`relation:${anchorKey(from)}>${anchorKey(to)}`,from,to,tone:'relation',label:String(i+1)});
 }
 return out;
}

function center(r: DOMRect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Curva quadrática em arco entre as duas caixas, começando e terminando perto das bordas. */
function drawArrow(arrow: LogicalArrow): DrawnArrow | null {
  const a = anchorEl(arrow.from)?.getBoundingClientRect();
  const b = anchorEl(arrow.to)?.getBoundingClientRect();
  if (!a || !b || !a.width || !b.width) return null;
  const p0 = center(a);
  const p2 = center(b);
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 8) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  // Arco: ponto de controle deslocado na perpendicular. Cartas próximas (ex.: monstros frente a frente)
  // ganham curvatura maior para a seta continuar visível.
  const bend = Math.min(240, Math.max(110, dist * 0.5)) * (dx >= 0 ? -1 : 1);
  const c = { x: (p0.x + p2.x) / 2 + -uy * bend, y: (p0.y + p2.y) / 2 + ux * bend };
  // A seta sai da borda da origem e chega na borda do alvo, na direção do arco.
  const edgePoint = (p: { x: number; y: number }, r: DOMRect, gap: number) => {
    const vx = c.x - p.x;
    const vy = c.y - p.y;
    const len = Math.hypot(vx, vy) || 1;
    const hx = r.width / 2 + gap;
    const hy = r.height / 2 + gap;
    const t = Math.min(hx / Math.abs(vx / len || 1e-6), hy / Math.abs(vy / len || 1e-6));
    return { x: p.x + (vx / len) * t, y: p.y + (vy / len) * t };
  };
  const s = edgePoint(p0, a, 2);
  const e = edgePoint(p2, b, 6);
  // Direção da ponta = tangente no fim (de c até e).
  const angle = (Math.atan2(e.y - c.y, e.x - c.x) * 180) / Math.PI;
  const mid = { x: 0.25 * s.x + 0.5 * c.x + 0.25 * e.x, y: 0.25 * s.y + 0.5 * c.y + 0.25 * e.y };
  return {
    key: arrow.key,
    tone: arrow.tone,
    label: arrow.label,
    d: `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} Q ${c.x.toFixed(1)} ${c.y.toFixed(1)} ${e.x.toFixed(1)} ${e.y.toFixed(1)}`,
    head: { x: e.x, y: e.y, angle },
    mid,
  };
}

export function DuelTargetArrows() {
  const duelState = useDuelStore((s) => s.duelState);
  const visualEvent = useDuelStore((s) => s.visualEvent);
  const inspectedCard = useDuelStore((s) => s.inspectedCard);
  const [drawn, setDrawn] = useState<DrawnArrow[]>([]);
  const [tick, setTick] = useState(0);
  const transientRef = useRef<TransientArrow[]>([]);
  const lastSourceRef = useRef<Map<number, { anchor: Anchor; at: number }>>(new Map());
  const expiryTimerRef = useRef<number | null>(null);

  // Eventos de ativação/escolha de alvo viram setas temporárias.
  useEffect(() => {
    const state = useDuelStore.getState().duelState;
    if (!visualEvent || !state || Number(visualEvent.duelId) !== Number(state.duelId)) return;
    const now = Date.now();
    const until: TransientArrow['until'] = state.chain ? 'chain' : now + TRANSIENT_MS;
    const playerId = Number(visualEvent.playerId);
    const side = sideOf(state, playerId);
    const tone: Tone = side === 'own' ? 'own' : 'rival';
    const add = (from: Anchor, to: Anchor | null) => {
      if (!to) return;
      const key = `evt:${anchorKey(from)}>${anchorKey(to)}`;
      transientRef.current = transientRef.current.filter((t) => t.key !== key).concat({ key, from, to, tone, until });
    };

    if (visualEvent.type === 'EFFECT_ACTIVATED' || visualEvent.type === 'CHAIN_ACTIVATE') {
      const slot = visualEvent.sourceSlot;
      const from: Anchor =
        (visualEvent.sourceZone === 'spell' || visualEvent.sourceZone === 'monster') && slot != null && slot >= 0 && slot < 5
          ? { side, kind: visualEvent.sourceZone, slot: Number(slot) }
          : { side, kind: 'player' };
      lastSourceRef.current.set(playerId, { anchor: from, at: now });
      add(from, refToAnchor(state, visualEvent.targetRef));
    } else if (visualEvent.type === 'TARGET_SELECTED') {
      const remembered = lastSourceRef.current.get(playerId);
      const from: Anchor = remembered && now - remembered.at < SOURCE_MEMORY_MS ? remembered.anchor : { side, kind: 'player' };
      for (const ref of visualEvent.targets ?? []) add(from, refToAnchor(state, ref));
    } else {
      return;
    }
    setTick((t) => t + 1);
  }, [visualEvent]);

  // Recalcula as setas visíveis (estado novo, evento novo, expiração ou redimensionamento).
  useLayoutEffect(() => {
    if (!duelState) {
      transientRef.current = [];
      setDrawn([]);
      return;
    }
    const now = Date.now();
    transientRef.current = transientRef.current.filter((t) =>
      t.until === 'chain' ? Boolean(duelState.chain) : t.until > now,
    );
    const logical = new Map<string, LogicalArrow>();
    for (const arrow of arrowsFromState(duelState)) logical.set(arrow.key.replace(/^\w+:/, ''), arrow);
    for (const arrow of relationArrows(duelState,inspectedCard)) { const k=arrow.key.replace(/^\w+:/, ''); if(!logical.has(k))logical.set(k,arrow); }
    // Evento e estado podem descrever a mesma seta: fica a do estado (tem o número do elo).
    for (const arrow of transientRef.current) {
      const k = arrow.key.replace(/^\w+:/, '');
      if (!logical.has(k)) logical.set(k, arrow);
    }
    const next = [...logical.values()].map(drawArrow).filter((a): a is DrawnArrow => Boolean(a));
    setDrawn((prev) => (prev.length === 0 && next.length === 0 ? prev : next));

    if (expiryTimerRef.current != null) window.clearTimeout(expiryTimerRef.current);
    const timed = transientRef.current.filter((t) => t.until !== 'chain') as Array<TransientArrow & { until: number }>;
    if (timed.length) {
      const soonest = Math.min(...timed.map((t) => t.until));
      expiryTimerRef.current = window.setTimeout(() => setTick((t) => t + 1), Math.max(50, soonest - now + 20));
    }
  }, [duelState, tick, inspectedCard]);

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((t) => t + 1));
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(frame);
      if (expiryTimerRef.current != null) window.clearTimeout(expiryTimerRef.current);
    };
  }, []);

  if (!drawn.length) return null;

  return createPortal(
    <svg className="md-target-arrows" aria-hidden="true">
      {drawn.map((arrow) => (
        <g key={arrow.key} className={`md-arrow md-arrow-${arrow.tone}`}>
          <path className="md-arrow-glow" d={arrow.d} />
          <path className="md-arrow-line" d={arrow.d} pathLength={1} />
          <g transform={`translate(${arrow.head.x.toFixed(1)} ${arrow.head.y.toFixed(1)}) rotate(${arrow.head.angle.toFixed(1)})`}>
            <path className="md-arrow-head" d="M 4 0 L -14 -10 L -9 0 L -14 10 Z" />
          </g>
          {arrow.label ? (
            <g transform={`translate(${arrow.mid.x.toFixed(1)} ${arrow.mid.y.toFixed(1)})`}>
              <circle className="md-arrow-badge" r={13} />
              <text className="md-arrow-label" textAnchor="middle" dominantBaseline="central">
                {arrow.label}
              </text>
            </g>
          ) : null}
        </g>
      ))}
    </svg>,
    document.body,
  );
}
