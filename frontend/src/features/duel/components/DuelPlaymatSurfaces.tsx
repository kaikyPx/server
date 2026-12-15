import { useEffect, useRef, type RefObject } from 'react';

type Side = 'opponent' | 'own';

const SIDES: Side[] = ['opponent', 'own'];

/** Fileiras de zonas (as zonas são os filhos) e pilhas de cada lado do campo. */
const ROW_IDS: Record<Side, string[]> = {
  opponent: ['opponent-monsters', 'opponent-spells'],
  own: ['own-monsters', 'own-spells'],
};
const PILE_IDS: Record<Side, string[]> = {
  opponent: ['deck', 'extra', 'grave', 'field', 'banished'].map((k) => `opponent-${k}-zone`),
  own: ['deck', 'extra', 'grave', 'field', 'banished'].map((k) => `own-${k}-zone`),
};

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function visibleRect(el: Element | null): DOMRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}

function union(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  return {
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}

/** Zonas de monstro e de magia/armadilha (o slot de cada uma, não o contêiner da fileira). */
function rowZones(mat: HTMLElement, side: Side): Rect[] {
  return ROW_IDS[side].flatMap((id) => {
    const row = mat.querySelector(`#${id}`);
    if (!row) return [];
    const slots = Array.from(row.children)
      .map(visibleRect)
      .filter((r): r is DOMRect => Boolean(r));
    if (slots.length) return slots;
    const whole = visibleRect(row);
    return whole ? [whole] : [];
  });
}

function pileZones(mat: HTMLElement, side: Side): Rect[] {
  return PILE_IDS[side]
    .map((id) => visibleRect(mat.querySelector(`#${id}`)))
    .filter((r): r is DOMRect => Boolean(r));
}

/** Classes que trocam durante a jogada e não mudam a posição de nenhuma zona. */
const LAYOUT_NEUTRAL_CLASS = /^(?:md-ocg-|md-low-fx$|md-drag-|md-drop-)/;

function classTokens(value: string | null): Set<string> {
  return new Set((value ?? '').split(/\s+/).filter(Boolean));
}

/** A troca de classe acrescentou ou tirou alguma classe que pode mover as pilhas? */
function movesPiles(record: MutationRecord): boolean {
  const before = classTokens(record.oldValue);
  const after = classTokens((record.target as Element).getAttribute('class'));
  for (const token of before) if (!after.has(token) && !LAYOUT_NEUTRAL_CLASS.test(token)) return true;
  for (const token of after) if (!before.has(token) && !LAYOUT_NEUTRAL_CLASS.test(token)) return true;
  return false;
}

/** Deslocamento que o CSS aplica na própria superfície (o layout desktop usa `translate`). */
function ownTranslate(holder: HTMLElement): { x: number; y: number } {
  const value = getComputedStyle(holder).translate;
  if (!value || value === 'none') return { x: 0, y: 0 };
  const [x = '0', y = '0'] = value.split(/\s+/);
  return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 };
}

/**
 * Superfícies dos playmats equipados dos dois jogadores. Cada uma envolve TODAS as
 * zonas do seu lado (monstros, magias/armadilhas, Deck, Extra, Cemitério, Campo e Banidas) com a
 * mesma folga nos quatro lados, centralizada no eixo do tabuleiro e sem passar da linha que
 * divide os dois campos. As medidas vêm do layout real (os breakpoints mudam tudo), e as
 * posições são aplicadas via CSSOM, compatível com a CSP do servidor.
 */
export function DuelPlaymatSurfaces({
  ownArt,
  opponentArt,
}: {
  ownArt: string | null;
  opponentArt: string | null;
}) {
  const ownRef = useRef<HTMLDivElement | null>(null);
  const opponentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mat = ownRef.current?.parentElement ?? opponentRef.current?.parentElement;
    if (!mat) return;
    let frame = 0;

    const position = () => {
      frame = 0;
      const box = mat.getBoundingClientRect();
      if (box.width < 80 || box.height < 80) return;
      // Converte o layout visual de volta para pixels locais quando há transform:scale.
      const scaleX = box.width / (mat.offsetWidth || box.width);
      const scaleY = box.height / (mat.offsetHeight || box.height);

      const rows = { opponent: rowZones(mat, 'opponent'), own: rowZones(mat, 'own') };
      const all = {
        opponent: union([...rows.opponent, ...pileZones(mat, 'opponent')]),
        own: union([...rows.own, ...pileZones(mat, 'own')]),
      };
      const boardRows = union([...rows.opponent, ...rows.own]);
      if (!all.opponent || !all.own || !boardRows) return;

      // Linha que separa os campos: meio do vão entre o campo do oponente e o seu.
      const divider = (all.opponent.bottom + all.own.top) / 2;
      const halfGap = Math.max(2, Math.min(6, (all.own.top - all.opponent.bottom) * 0.15));

      // Folga igual nos quatro lados e nos dois campos: proporcional ao tamanho de uma zona,
      // limitada ao que cabe antes da linha divisória (telas baixas deixam pouco vão).
      const slotWidth = Math.min(...[...rows.opponent, ...rows.own].map((r) => r.right - r.left));
      const room = Math.min(divider - halfGap - all.opponent.bottom, all.own.top - (divider + halfGap));
      const pad = Math.max(0, Math.min(Math.max(4, Math.min(16, slotWidth * 0.16)), room));
      const margin = 2;
      // Folga extra que o breakpoint pede (ex.: celular deitado), em pixels locais do tabuleiro.
      const extra = parseFloat(getComputedStyle(mat).getPropertyValue('--md-playmat-extra')) || 0;
      const extraX = extra * scaleX;
      const extraY = extra * scaleY;

      // Eixo do tabuleiro = centro das fileiras de zonas. As duas superfícies têm a mesma largura,
      // simétrica em relação ao eixo, larga o bastante para a zona mais afastada dos dois lados.
      const axis = (boardRows.left + boardRows.right) / 2;
      let half = Math.max(
        ...SIDES.map((side) => Math.max(axis - all[side]!.left, all[side]!.right - axis)),
      ) + pad + extraX;
      half = Math.min(half, axis - box.left - margin, box.right - margin - axis);

      for (const [side, holder] of [
        ['opponent', opponentRef.current],
        ['own', ownRef.current],
      ] as Array<[Side, HTMLDivElement | null]>) {
        if (!holder) continue;
        const zone = all[side]!;
        const left = axis - half;
        const right = axis + half;
        // A folga extra nunca passa da linha que divide os dois campos.
        const top = side === 'own'
          ? Math.max(box.top, Math.min(zone.top - pad, Math.max(zone.top - pad - extraY, divider + halfGap)))
          : Math.max(box.top, zone.top - pad - extraY);
        const bottom = side === 'opponent'
          ? Math.min(box.bottom, Math.max(zone.bottom + pad, Math.min(zone.bottom + pad + extraY, divider - halfGap)))
          : Math.min(box.bottom, zone.bottom + pad + extraY);
        if (right - left < 20 || bottom - top < 15) continue;
        const shift = ownTranslate(holder);
        const px = (value: number) => `${Math.round(value * 10) / 10}px`;
        holder.style.left = px((left - box.left) / scaleX - shift.x);
        holder.style.top = px((top - box.top) / scaleY - shift.y);
        holder.style.width = px((right - left) / scaleX);
        holder.style.height = px((bottom - top) / scaleY);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(position);
    };

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (observer) {
      observer.observe(mat);
      for (const id of [...SIDES.flatMap((s) => ROW_IDS[s]), ...SIDES.flatMap((s) => PILE_IDS[s])]) {
        const el = mat.querySelector(`#${id}`);
        if (el) observer.observe(el);
      }
    }
    // Classes do tabuleiro/body (inspetor aberto, menu de fase, tela cheia) movem as pilhas sem
    // mudar o tamanho de nada; o ResizeObserver não percebe isso. As classes da jogada em
    // andamento (`md-ocg-*`) e do modo leve trocam a todo toque e só mudam opacidade/contorno:
    // reposicionar nelas custava uma passada de layout extra a cada seleção no celular.
    const classWatcher =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((records) => {
            if (records.some(movesPiles)) schedule();
          })
        : null;
    if (classWatcher) {
      for (const el of [document.body, mat.closest('#duel-board-view')]) {
        if (el) classWatcher.observe(el, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
      }
    }
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });
    document.addEventListener('fullscreenchange', schedule);
    schedule();
    // Fontes e folhas de estilo legadas podem terminar de carregar depois do primeiro quadro.
    const late = window.setTimeout(schedule, 400);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(late);
      observer?.disconnect();
      classWatcher?.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      document.removeEventListener('fullscreenchange', schedule);
    };
  }, [ownArt, opponentArt]);

  return (
    <>
      <PlaymatSurface holderRef={opponentRef} side="opponent" art={opponentArt} />
      <PlaymatSurface holderRef={ownRef} side="own" art={ownArt} />
    </>
  );
}

/**
 * Sem playmat equipado, não há superfície nem observadores quando ambos estão sem arte.
 */
function PlaymatSurface({
  holderRef,
  side,
  art,
}: {
  holderRef: RefObject<HTMLDivElement | null>;
  side: Side;
  art: string | null;
}) {
  if (!art) return null;
  return (
    <div
      ref={holderRef}
      className="md-playmat-surface"
      data-side={side}
      aria-hidden="true"
    >
      <img src={art} alt="" draggable={false} />
    </div>
  );
}
