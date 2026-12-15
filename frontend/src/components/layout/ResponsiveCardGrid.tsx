import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type CardGridDensity = 'compact' | 'default' | 'showcase';

export interface ResponsiveCardGridProps extends HTMLAttributes<HTMLDivElement> {
  density?: CardGridDensity;
  wrapperClassName?: string;
}

/**
 * Grid responsivo baseado em CSS Container Queries (`@container`).
 * Recalcula colunas automaticamente conforme o espaço real do painel (independente da sidebar).
 */
export function ResponsiveCardGrid({
  density = 'default',
  className,
  wrapperClassName,
  children,
  ...props
}: ResponsiveCardGridProps) {
  return (
    <div className={cn('md-card-grid-container', wrapperClassName)}>
      <div className={cn('md-card-grid', `md-card-grid--${density}`, className)} {...props}>
        {children}
      </div>
    </div>
  );
}
