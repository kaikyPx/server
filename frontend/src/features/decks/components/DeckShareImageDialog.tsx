import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { safeDeckFileName } from '@/features/decks/utils/deckShareImage';

export interface DeckSharePreview {
  blob: Blob;
  deckName: string;
  missing: number;
}

/** Prévia da imagem do deck com Baixar PNG e, quando o aparelho suporta, Compartilhar. */
export function DeckShareImageDialog({
  preview,
  onClose,
}: {
  preview: DeckSharePreview | null;
  onClose: () => void;
}) {
  const saveRef = useRef<HTMLButtonElement | null>(null);
  const [note, setNote] = useState('');
  const url = useMemo(() => (preview ? URL.createObjectURL(preview.blob) : null), [preview]);
  const filename = preview ? `${safeDeckFileName(preview.deckName)}-main-extra.png` : '';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function';

  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  useEffect(() => {
    if (!preview) return;
    setNote(
      preview.missing
        ? `${preview.missing} arte(s) sem carregamento foram identificadas pelo nome. As cartas continuam na lista.`
        : 'Todas as cartas foram incluídas na imagem.',
    );
    saveRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  if (!preview || !url) return null;

  function handleSave() {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleShare() {
    if (!preview) return;
    const file = new File([preview.blob], filename, { type: 'image/png' });
    try {
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        throw new Error('Compartilhamento de imagem indisponível neste aparelho. Use Baixar PNG.');
      }
      await navigator.share({ title: `Deck ${preview.deckName} · MetaDuel`, files: [file] });
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== 'AbortError') {
        setNote(error instanceof Error && error.message ? error.message : 'Compartilhamento indisponível. Use Baixar PNG.');
      }
    }
  }

  const node = (
    <div
      className="md-deck-share-overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="md-deck-share-dialog" role="dialog" aria-modal="true" aria-label="Compartilhar imagem do deck">
        <header>
          <div>
            <small>META DUEL · DECK LAB</small>
            <h2>Imagem do seu deck</h2>
          </div>
          <button type="button" aria-label="Fechar prévia" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="md-deck-share-preview">
          <img src={url} alt="Imagem com todas as cartas do Main Deck e Extra Deck" />
        </div>
        <p className="md-deck-share-note" role="status">
          {note}
        </p>
        <footer>
          <button ref={saveRef} type="button" data-md-deck-share-save onClick={handleSave}>
            ↓ Baixar PNG
          </button>
          {canNativeShare ? (
            <button type="button" data-md-deck-share-native onClick={() => void handleShare()}>
              ↗ Compartilhar
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
  return createPortal(node, document.body);
}
