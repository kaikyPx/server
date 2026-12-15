import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { PileId } from '@/features/duel/components/board/PileZone';

/** Ações do tabuleiro chamadas pelos pedaços memoizados (zonas, mão, pilhas, fases). */
export interface BoardHandlers {
  zoneClick: (kind: 'monster' | 'spell', index: number, isOpponent: boolean) => void;
  handSelect: (index: number) => void;
  handPointerDown: (index: number, image: string, event: ReactPointerEvent<HTMLElement>) => void;
  pileInspect: (pile: PileId) => void;
  attackDirect: () => void;
  selectPhase: (phase: string) => void;
  nextPhase: () => void;
}

/**
 * Funções estáveis (mesma referência a vida toda) que chamam a versão mais recente das ações.
 *
 * As ações dependem do estado do render (seleção, prompt do OCGCore, mão...), então mudariam de
 * referência a cada render e furariam o `memo` de todas as zonas. O componente grava as ações do
 * render atual em `live.current` (depois dos returns antecipados, onde o estado já existe) e os
 * filhos recebem só as funções estáveis.
 */
export function useBoardHandlers() {
  const live = useRef<BoardHandlers | null>(null);
  const handlers = useMemo<BoardHandlers>(
    () => ({
      zoneClick: (kind, index, isOpponent) => live.current?.zoneClick(kind, index, isOpponent),
      handSelect: (index) => live.current?.handSelect(index),
      handPointerDown: (index, image, event) => live.current?.handPointerDown(index, image, event),
      pileInspect: (pile) => live.current?.pileInspect(pile),
      attackDirect: () => live.current?.attackDirect(),
      selectPhase: (phase) => live.current?.selectPhase(phase),
      nextPhase: () => live.current?.nextPhase(),
    }),
    [],
  );
  return { live, handlers };
}
