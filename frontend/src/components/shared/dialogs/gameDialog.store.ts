import { create } from 'zustand';

export type GameDialogTone = 'default' | 'danger';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: GameDialogTone;
}

export interface PromptDialogOptions extends ConfirmDialogOptions {
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  /** Mínimo de caracteres (sem espaços nas pontas) para liberar o botão. */
  minLength?: number;
  maxLength?: number;
  /** Texto que precisa ser digitado exatamente (ex.: "ENCERRAR TEMPORADA"). */
  requiredText?: string;
  multiline?: boolean;
}

type DialogRequest =
  | { kind: 'confirm'; id: number; options: ConfirmDialogOptions; resolve: (ok: boolean) => void }
  | { kind: 'prompt'; id: number; options: PromptDialogOptions; resolve: (value: string | null) => void };

interface GameDialogState {
  queue: DialogRequest[];
  push: (request: DialogRequest) => void;
  shift: () => void;
}

export const useGameDialogStore = create<GameDialogState>((set) => ({
  queue: [],
  push: (request) => set((s) => ({ queue: [...s.queue, request] })),
  shift: () => set((s) => ({ queue: s.queue.slice(1) })),
}));

export type { DialogRequest };

let seq = 0;

function normalize<T extends ConfirmDialogOptions>(input: string | T): T {
  return (typeof input === 'string' ? { message: input } : input) as T;
}

/** Substitui `window.confirm`: diálogo do tema do jogo; resolve `true` ao confirmar. */
export function confirmDialog(input: string | ConfirmDialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    useGameDialogStore
      .getState()
      .push({ kind: 'confirm', id: ++seq, options: normalize(input), resolve });
  });
}

/** Substitui `window.prompt`: resolve o texto digitado, ou `null` se cancelar. */
export function promptDialog(input: string | PromptDialogOptions): Promise<string | null> {
  return new Promise((resolve) => {
    useGameDialogStore
      .getState()
      .push({ kind: 'prompt', id: ++seq, options: normalize(input), resolve });
  });
}
