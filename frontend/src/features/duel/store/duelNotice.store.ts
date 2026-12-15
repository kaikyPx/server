import { create } from 'zustand';

export type DuelNoticeTone = 'info' | 'warning' | 'error';

export interface DuelNoticeInput {
  title: string;
  description?: string;
  /** Aceita os nomes antigos do toast para a troca ser direta. */
  variant?: DuelNoticeTone | 'default' | 'destructive' | 'success';
}

export interface DuelNotice {
  key: number;
  title: string;
  description?: string;
  tone: DuelNoticeTone;
}

interface DuelNoticeState {
  notice: DuelNotice | null;
  show: (input: DuelNoticeInput) => void;
  clear: () => void;
}

let seq = 0;

function toTone(variant: DuelNoticeInput['variant']): DuelNoticeTone {
  if (variant === 'destructive' || variant === 'error') return 'error';
  if (variant === 'warning') return 'warning';
  return 'info';
}

/**
 * Aviso curto da arena: uma faixa só no topo do tabuleiro (a nova substitui a anterior).
 * Na arena não aparecem os toasts do site.
 */
export const useDuelNoticeStore = create<DuelNoticeState>((set) => ({
  notice: null,
  show: (input) =>
    set({
      notice: {
        key: ++seq,
        title: input.title,
        description: input.description,
        tone: toTone(input.variant),
      },
    }),
  clear: () => set({ notice: null }),
}));

export function duelNotice(input: DuelNoticeInput): void {
  useDuelNoticeStore.getState().show(input);
}
