import { useRef, useState, type FormEvent } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ScrollText, TriangleAlert } from 'lucide-react';
import { useGameDialogStore, type DialogRequest } from './gameDialog.store';
import './game-dialog.css';

/**
 * Mostra, um por vez, os pedidos de `confirmDialog` / `promptDialog`.
 * Fica montado uma vez em AppProviders.
 */
export function GameDialogHost() {
  const current = useGameDialogStore((s) => s.queue[0]);
  const shift = useGameDialogStore((s) => s.shift);

  if (!current) return null;

  const finish = (value: boolean | string | null) => {
    if (current.kind === 'confirm') current.resolve(value === true);
    else current.resolve(typeof value === 'string' ? value : null);
    shift();
  };

  return <GameDialog key={current.id} request={current} onFinish={finish} />;
}

interface GameDialogProps {
  request: DialogRequest;
  onFinish: (value: boolean | string | null) => void;
}

function GameDialog({ request, onFinish }: GameDialogProps) {
  const { options } = request;
  const isPrompt = request.kind === 'prompt';
  const prompt = request.kind === 'prompt' ? request.options : null;
  const danger = options.tone === 'danger';
  const [value, setValue] = useState(prompt?.defaultValue ?? '');
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const doneRef = useRef(false);

  const trimmed = value.trim();
  const invalidReason = (() => {
    if (!prompt) return null;
    if (prompt.requiredText && trimmed !== prompt.requiredText) {
      return trimmed ? 'O texto não confere.' : null;
    }
    if (prompt.minLength && trimmed.length < prompt.minLength) {
      return trimmed && prompt.minLength > 1 ? `Mínimo de ${prompt.minLength} caracteres.` : null;
    }
    return null;
  })();
  const canConfirm =
    !prompt ||
    ((!prompt.requiredText || trimmed === prompt.requiredText) &&
      trimmed.length >= (prompt.minLength ?? 0));

  const close = (result: boolean | string | null) => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinish(result);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canConfirm) return;
    close(isPrompt ? trimmed : true);
  };

  const Icon = danger ? TriangleAlert : ScrollText;
  const title = options.title ?? (danger ? 'Confirmar ação' : 'Confirmação');

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && close(isPrompt ? null : false)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="md-gdialog-overlay" />
        <DialogPrimitive.Content
          className={`md-gdialog${danger ? ' is-danger' : ''}`}
          aria-describedby="md-gdialog-message"
          onOpenAutoFocus={(e) => {
            // No pedido de texto o foco vai direto para o campo, já selecionado.
            if (!isPrompt) return;
            e.preventDefault();
            inputRef.current?.focus();
            inputRef.current?.select();
          }}
        >
          <form onSubmit={handleSubmit}>
            <header className="md-gdialog-head">
              <span className="md-gdialog-cartouche" aria-hidden="true">
                <Icon />
              </span>
              <DialogPrimitive.Title className="md-gdialog-title">{title}</DialogPrimitive.Title>
            </header>

            <DialogPrimitive.Description id="md-gdialog-message" className="md-gdialog-message">
              {options.message}
            </DialogPrimitive.Description>

            {prompt ? (
              <label className="md-gdialog-field">
                {prompt.label ? <span>{prompt.label}</span> : null}
                {prompt.multiline ? (
                  <textarea
                    ref={inputRef}
                    rows={3}
                    value={value}
                    maxLength={prompt.maxLength}
                    placeholder={prompt.placeholder}
                    onChange={(e) => setValue(e.target.value)}
                  />
                ) : (
                  <input
                    ref={inputRef}
                    type="text"
                    value={value}
                    maxLength={prompt.maxLength}
                    placeholder={prompt.placeholder ?? prompt.requiredText}
                    autoComplete="off"
                    onChange={(e) => setValue(e.target.value)}
                  />
                )}
                {invalidReason ? <small role="alert">{invalidReason}</small> : null}
              </label>
            ) : null}

            <footer className="md-gdialog-actions">
              <button
                type="button"
                className="md-gdialog-btn is-ghost"
                onClick={() => close(isPrompt ? null : false)}
              >
                {options.cancelLabel ?? 'Cancelar'}
              </button>
              <button
                type="submit"
                className={`md-gdialog-btn ${danger ? 'is-danger' : 'is-gold'}`}
                disabled={!canConfirm}
              >
                {options.confirmLabel ?? 'Confirmar'}
              </button>
            </footer>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
