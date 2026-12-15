import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Confirmação no estilo do duelo (substitui o window.confirm do navegador).
 * Esc ou clique fora cancela; o foco começa no botão seguro (cancelar).
 */
export function DuelConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  danger = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  // No body, fora do #view-duelo: o tabuleiro em perspectiva 3D pintava por cima do diálogo
  // mesmo com z-index maior.
  return createPortal(
    <div className="md-confirm-backdrop" onClick={onCancel}>
      <section
        className={`md-confirm-dialog${danger ? ' is-danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="md-confirm-title"
        aria-describedby="md-confirm-message"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="md-confirm-sigil" aria-hidden="true">
          {danger ? '⚑' : '✦'}
        </span>
        <h2 id="md-confirm-title">{title}</h2>
        <p id="md-confirm-message">{message}</p>
        <div className="md-confirm-actions">
          <button ref={cancelRef} type="button" className="btn btn-outline md-confirm-cancel" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'} md-confirm-ok`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
