import type { ComponentPropsWithoutRef, ElementType } from 'react';
import { cn } from '@/lib/utils';

export type PageContainerVariant = 'portal' | 'tool' | 'fullbleed';

type PageContainerProps<T extends ElementType = 'div'> = {
  as?: T;
  variant?: PageContainerVariant;
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'className'>;

/**
 * Container padrão de página com contenção ultrawide, padding fluido e safe-area.
 * - `portal`: telas de leitura/navegação (Início, Loja, Ranking, Perfil, Clãs) — max 1600px.
 * - `tool`: ferramentas densas (Deck Builder, Coleção, Catálogo, Pegasus) — max 1920px.
 * - `fullbleed`: palco livre (Arena de Duelos).
 */
export function PageContainer<T extends ElementType = 'div'>({
  as,
  variant = 'portal',
  className,
  ...props
}: PageContainerProps<T>) {
  const Component = as ?? 'div';
  return (
    <Component
      className={cn('md-page-container', `md-page-container--${variant}`, className)}
      {...props}
    />
  );
}
