import { useEffect, useRef, useState } from 'react';

const BANNER_DURATION_MS = 1700;

type DuelPhaseBannerProps = {
  phase: string;
  turn: number;
  title: string;
  isMyTurn: boolean;
  hidden?: boolean;
};

type BannerState = { key: number; title: string; subtitle: string; mine: boolean };

/**
 * Faixa animada que cruza o centro do tabuleiro quando uma fase começa.
 * Só decora: não captura cliques nem bloqueia ações.
 */
export function DuelPhaseBanner({ phase, turn, title, isMyTurn, hidden = false }: DuelPhaseBannerProps) {
  const [banner, setBanner] = useState<BannerState | null>(null);
  const counterRef = useRef(0);

  useEffect(() => {
    if (hidden || !phase) return;
    counterRef.current += 1;
    setBanner({
      key: counterRef.current,
      title,
      subtitle: `TURNO ${turn} · ${isMyTurn ? 'SEU TURNO' : 'TURNO DO ADVERSÁRIO'}`,
      mine: isMyTurn,
    });
    const timer = window.setTimeout(() => setBanner(null), BANNER_DURATION_MS);
    return () => window.clearTimeout(timer);
    // Dispara só na troca de fase ou de turno; título e dono do turno mudam junto com eles.
  }, [phase, turn, hidden]);

  if (!banner) return null;

  return (
    <div
      key={banner.key}
      className={`md-phase-banner${banner.mine ? ' is-mine' : ' is-rival'}`}
      role="status"
      aria-live="polite"
    >
      <div className="md-phase-banner-band">
        <span className="md-phase-banner-title">{banner.title}</span>
        <span className="md-phase-banner-subtitle">{banner.subtitle}</span>
      </div>
    </div>
  );
}
