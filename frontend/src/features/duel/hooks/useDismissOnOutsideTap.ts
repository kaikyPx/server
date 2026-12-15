import { useEffect, useRef } from 'react';

/** Alvos onde o toque só fecha o painel: não seleciona nem abre a carta tocada. */
const SWALLOW_TARGETS = '.hand-card, .zone, .hand-back, .arena-special-zones > *';
/** O "i" das cartas e o botão "Informações" cuidam do painel sozinhos: o toque neles é ignorado aqui. */
const PASS_THROUGH_TARGETS = '.md-card-info-badge, .mdm-card-info-trigger';

/**
 * Fecha um painel flutuante quando o usuário toca em qualquer lugar fora dele.
 * Em cima de uma carta (da mão, do campo ou das pilhas) o toque só fecha: o clique seguinte é
 * descartado para não selecionar a carta sem querer. Fora das cartas o toque fecha e segue normal
 * (botões de fase, menu, espaço vazio do campo).
 */
export function useDismissOnOutsideTap(open: boolean, panelSelector: string, onDismiss: () => void, swallowCards = true) {
  const swallowNextClick = useRef(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  // Fica registrado sempre: o painel já fechou (e o efeito abaixo saiu) quando o clique chega.
  // Registrado antes do efeito abaixo, o pointerdown daqui roda primeiro e zera um descarte que
  // sobrou de um toque sem clique (arrasto/rolagem).
  useEffect(() => {
    const onPointerDown = () => {
      swallowNextClick.current = false;
    };
    const onClick = (event: MouseEvent) => {
      if (!swallowNextClick.current) return;
      swallowNextClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(panelSelector) || target.closest(PASS_THROUGH_TARGETS)) return;
      swallowNextClick.current = swallowCards && Boolean(target.closest(SWALLOW_TARGETS));
      dismissRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, panelSelector, swallowCards]);
}
