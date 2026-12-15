import { createElement } from 'react';
import { toast as sonner } from 'sonner';
import { GameToast, type GameToastVariant } from '@/components/ui/game-toast';

/**
 * Notificações do site (Sonner com visual próprio do jogo).
 *
 * - `default` e `destructive` seguem aceitos por compatibilidade: viram `info` e `error`.
 * - Mensagens iguais não empilham: o id padrão vem do tipo + texto, então a repetição só
 *   reinicia o toast que já está na tela.
 * - Na arena (`/duelo`) nada aparece: lá o feedback é a faixa do tabuleiro (`duelNotice`).
 */
export type ToastVariant =
  | GameToastVariant
  | 'default'
  | 'destructive';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  /** Mesmo id = substitui o toast anterior (útil para carregando → sucesso). */
  id?: string;
  action?: ToastAction;
}

const DURATION_BY_VARIANT: Record<GameToastVariant, number> = {
  success: 3500,
  info: 4500,
  warning: 5500,
  error: 7000,
  reward: 6000,
  loading: Number.POSITIVE_INFINITY,
};

function normalizeVariant(variant: ToastVariant | undefined): GameToastVariant {
  if (!variant || variant === 'default') return 'info';
  if (variant === 'destructive') return 'error';
  return variant;
}

export function isArenaRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.startsWith('/duelo');
}

export function toast(item: ToastItem): string {
  const variant = normalizeVariant(item.variant);
  const id = item.id ?? `md-${variant}-${item.title}-${item.description ?? ''}`;
  if (isArenaRoute()) return id;

  const duration = item.durationMs ?? DURATION_BY_VARIANT[variant];
  sonner.custom(
    (toastId) =>
      createElement(GameToast, {
        variant,
        title: item.title,
        description: item.description,
        durationMs: duration,
        action: item.action,
        onDismiss: () => sonner.dismiss(toastId),
      }),
    { id, duration },
  );
  return id;
}

export function dismissToast(id?: string): void {
  sonner.dismiss(id);
}

/** Texto de erro amigável a partir do que a API ou o fetch lançou. */
export function errorMessage(err: unknown, fallback: string): string {
  // ApiError estende Error; importá-la aqui criaria ciclo com lib/api (que também usa toast).
  if (err instanceof Error && err.message && !/failed to fetch|networkerror/i.test(err.message)) {
    return err.message;
  }
  return fallback;
}

/** Atalhos usados pelas telas novas; mantêm o mesmo visual de `toast()`. */
export const notify = {
  success: (title: string, description?: string) =>
    toast({ title, description, variant: 'success' }),
  info: (title: string, description?: string) => toast({ title, description, variant: 'info' }),
  warning: (title: string, description?: string) =>
    toast({ title, description, variant: 'warning' }),
  reward: (title: string, description?: string) =>
    toast({ title, description, variant: 'reward' }),
  error: (title: string, err?: unknown, fallback = 'Tente novamente em instantes.') =>
    toast({
      title,
      description: err === undefined ? fallback : errorMessage(err, fallback),
      variant: 'error',
    }),
  loading: (id: string, title: string, description?: string) =>
    toast({ id, title, description, variant: 'loading' }),
};
