import './banlistBadge.css';

const LABELS: Record<string, string> = {
  forbidden: 'Proibida — 0 cópias',
  limited: 'Limitada — 1 cópia',
  'semi-limited': 'Semi-limitada — 2 cópias',
};

// Usa os mesmos SVGs da banlist da página inicial. Não intercepta cliques/toques.
export function BanlistBadge({ status, corner = 'top-left' }: {
  status?: string;
  corner?: 'top-left' | 'top-right' | 'bottom-right';
}) {
  if (!status || !Object.prototype.hasOwnProperty.call(LABELS, status)) return null;
  return <span role="img" aria-label={LABELS[status]} title={LABELS[status]}
    className={`md-card-banlist-symbol md-card-banlist-symbol--${status} md-card-banlist-symbol--${corner}`} />;
}
