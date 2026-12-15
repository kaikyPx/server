import type { ReactNode } from 'react';
import type { DuelCard } from '@/features/duel/types/duel.types';
import { DuelIcon } from '@/features/duel/components/DuelIcon';
import { DUEL_ARENA_ICONS } from '@/features/duel/utils/duelIcons';

export const CARD_BACK = '/assets/cards/metaduel-card-back.svg';

/** Aviso enquanto o outro duelista decide: relógio girando + texto. */
export function WaitNotice({ children }: { children: ReactNode }) {
  return (
    <div className="duel-opponent-wait-notice md-wait-notice" role="status">
      <DuelIcon src={DUEL_ARENA_ICONS.clock} className="md-wait-icon" />
      <span>{children}</span>
    </div>
  );
}

export function CardArt({ card, hidden }: { card?: Partial<DuelCard>; hidden?: boolean }) {
  if (hidden) return <img src={CARD_BACK} alt="Carta oculta" />;
  if (card?.imageUrl) return <img src={card.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />;
  return <span className="card-choice-no-art">✧</span>;
}

/** Casca comum das janelas de decisão do duelo (cabeçalho, "Ver campo" e conteúdo rolável). */
export function DecisionShell({
  id,
  kicker,
  title,
  subtitle,
  className = '',
  panelClassName = '',
  contentClassName = '',
  minimizeId,
  minimized,
  onMinimize,
  icon,
  children,
  overlay,
}: {
  id: string;
  kicker: string;
  title: string;
  subtitle?: string;
  className?: string;
  panelClassName?: string;
  contentClassName?: string;
  minimizeId?: string;
  minimized: boolean;
  onMinimize: (value: boolean) => void;
  /** Ícone do cabeçalho (no lugar do ✦). */
  icon?: string;
  children: ReactNode;
  /** Camada por cima do painel inteiro (ex.: detalhes de uma carta). */
  overlay?: ReactNode;
}) {
  return (
    <>
    {minimized ? (
      <button type="button" id="reopen-duel-prompt" className="duel-prompt-reopen md-prompt-reopen" aria-label="Reabrir resposta pendente" onClick={() => onMinimize(false)}>
        {icon ? <DuelIcon src={icon} className="md-reopen-icon" /> : <span aria-hidden="true">✦</span>}
        <span className="md-reopen-copy">
          <small>Decisão pendente</small>
          <strong>{title}</strong>
        </span>
        <span className="md-reopen-cta">Reabrir</span>
      </button>
    ) : null}
    {/* Keep children mounted (selection state), but detach the legacy modal identity
        while hidden: mobile CSS uses display:grid!important on that identity. */}
    <div hidden={minimized} inert={minimized} style={minimized ? {display: 'none'} : undefined} id={minimized ? undefined : id} className={minimized ? 'md-decision-minimized' : `duel-activation-window ${className}`} role={minimized ? undefined : 'dialog'} aria-modal={minimized ? undefined : true}>
      <section className={`activation-window-panel ${panelClassName}`}>
        <header className="activation-window-heading">
          <span className={`activation-window-sigil${icon ? ' has-icon' : ''}`} aria-hidden="true">
            {icon ? <DuelIcon src={icon} className="md-shell-icon" /> : '✦'}
          </span>
          <div className="activation-window-heading-copy">
            <span className="eyebrow">{kicker}</span>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button
            type="button"
            id={minimizeId}
            className="duel-prompt-minimize"
            aria-label="Minimizar e ver o campo"
            title="Minimizar para olhar o campo"
            onClick={() => onMinimize(true)}
          >
            <span aria-hidden="true">—</span>
            <small>Ver campo</small>
          </button>
        </header>
        <div className={`activation-window-content ${contentClassName}`}>{children}</div>
        {overlay}
      </section>
    </div>
    </>
  );
}
