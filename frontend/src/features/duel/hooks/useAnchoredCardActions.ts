import { useLayoutEffect, useRef } from 'react';

/** Carta que recebe os botões: a pousada numa zona (arrastar), a da mão ou a zona própria selecionada. */
const ANCHORS = ['.md-drag-ghost.is-landed', '#own-hand .hand-card.selected', '#own-monsters .zone.selected', '#own-spells .zone.selected'];
const GAP = 10;
const EDGE = 8;

/**
 * Desktop: os botões da carta selecionada flutuam logo acima dela, sem empurrar a mão
 * (antes ficavam no meio da mão, encolhiam as cartas e eram cobertos pela carta levantada).
 * Posição escrita direto no DOM: nada de re-render a cada medida.
 */
export function useAnchoredCardActions(enabled: boolean, key: string) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return undefined;
    const clear = () => {
      panel.classList.remove('md-anchored');
      panel.style.removeProperty('left');
      panel.style.removeProperty('top');
    };
    if (!enabled) {
      clear();
      return undefined;
    }
    const place = () => {
      const host = panel.closest<HTMLElement>('.hand-area');
      const anchor = ANCHORS.map((s) => document.querySelector<HTMLElement>(s)).find(Boolean);
      if (!host || !anchor || !panel.childElementCount) {
        clear();
        return;
      }
      panel.classList.add('md-anchored');
      const a = anchor.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const half = panel.offsetWidth / 2;
      const center = Math.min(Math.max(a.left + a.width / 2, half + EDGE), window.innerWidth - half - EDGE);
      panel.style.left = `${Math.round(center - h.left)}px`;
      panel.style.top = `${Math.round(a.top - h.top - GAP)}px`;
    };
    place();
    // A carta levantada e a pousada animam: mede de novo quando assentam.
    let alive = true;
    const anchor = ANCHORS.map((s) => document.querySelector<HTMLElement>(s)).find(Boolean);
    anchor?.getAnimations().forEach((a) => a.finished.then(() => alive && place(), () => undefined));
    const settle = window.setTimeout(place, 260);
    window.addEventListener('resize', place);
    return () => {
      alive = false;
      window.clearTimeout(settle);
      window.removeEventListener('resize', place);
    };
  }, [enabled, key]);

  return ref;
}
