import { useEffect } from 'react';
import { useDuelNoticeStore } from '@/features/duel/store/duelNotice.store';
import '@/features/duel/styles/duel-notice.css';

const DURATION_MS: Record<'info' | 'warning' | 'error', number> = {
  info: 2600,
  warning: 3200,
  error: 4200,
};

/** Faixa compacta no topo central da arena; não captura cliques do tabuleiro. */
export function DuelNoticeStrip() {
  const notice = useDuelNoticeStore((s) => s.notice);
  const clear = useDuelNoticeStore((s) => s.clear);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(clear, DURATION_MS[notice.tone]);
    return () => window.clearTimeout(timer);
  }, [notice, clear]);

  useEffect(() => clear, [clear]);

  if (!notice) return null;

  return (
    <div className="md-duel-notice-layer" aria-live="polite" role="status">
      <div key={notice.key} className={`md-duel-notice is-${notice.tone}`}>
        <span className="md-duel-notice-title">{notice.title}</span>
        {notice.description ? (
          <span className="md-duel-notice-desc">{notice.description}</span>
        ) : null}
      </div>
    </div>
  );
}
