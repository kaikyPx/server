import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useViewport } from '@/lib/viewport';

export interface ArenaStageProps {
  children: ReactNode;
  leftPanel?: ReactNode;
  rightPanel?: ReactNode;
  className?: string;
}

/**
 * Palco 100dvh dedicado à Arena de Duelos.
 * - Garante safe-area em mobile portrait e landscape (sem overlay de rotação forçada).
 * - Centraliza o tabuleiro em monitores ultrawide (>= 1920px) e exibe painéis laterais opcionais.
 */
export function ArenaStage({ children, leftPanel, rightPanel, className }: ArenaStageProps) {
  const { tier, orientation } = useViewport();
  const hasSides = Boolean(leftPanel || rightPanel);

  return (
    <div
      className={cn('md-arena-stage', hasSides && 'md-arena-stage--with-sides', className)}
      data-viewport-tier={tier}
      data-viewport-orientation={orientation}
    >
      {hasSides ? <aside className="md-arena-stage-side">{leftPanel}</aside> : null}
      <div className="md-arena-stage-center">{children}</div>
      {hasSides ? <aside className="md-arena-stage-side">{rightPanel}</aside> : null}
    </div>
  );
}
