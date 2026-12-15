import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface AdaptiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Modal adaptativo multi-dispositivo:
 * - Mobile Portrait: Bottom Sheet ancorado na base com bordas superiores arredondadas.
 * - Mobile Landscape (`short:`): Dialog compacto com scroll interno contido.
 * - Tablet / Desktop / Ultrawide: Dialog centralizado padrão.
 */
export function AdaptiveSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: AdaptiveSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[88dvh] overflow-y-auto',
          'max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:right-0 max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-2xl max-md:pb-[calc(1rem+env(safe-area-inset-bottom,0px))]',
          'short:top-1/2 short:bottom-auto short:left-1/2 short:right-auto short:max-h-[92dvh] short:w-[min(94dvw,680px)] short:-translate-x-1/2 short:-translate-y-1/2 short:rounded-xl short:p-4',
          className,
        )}
      >
        {title || description ? (
          <DialogHeader>
            {title ? <DialogTitle>{title}</DialogTitle> : null}
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
        ) : null}
        {children}
      </DialogContent>
    </Dialog>
  );
}
