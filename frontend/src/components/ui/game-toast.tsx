import type { CSSProperties } from 'react';
import {
  Check,
  Gem,
  Info,
  LoaderCircle,
  OctagonAlert,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import '@/styles/game-toast.css';

export type GameToastVariant = 'success' | 'info' | 'warning' | 'error' | 'reward' | 'loading';

const ICONS: Record<GameToastVariant, LucideIcon> = {
  success: Check,
  info: Info,
  warning: TriangleAlert,
  error: OctagonAlert,
  reward: Gem,
  loading: LoaderCircle,
};

const LABELS: Record<GameToastVariant, string> = {
  success: 'Sucesso',
  info: 'Aviso',
  warning: 'Atenção',
  error: 'Erro',
  reward: 'Recompensa',
  loading: 'Processando',
};

export interface GameToastProps {
  variant: GameToastVariant;
  title: string;
  description?: string;
  durationMs: number;
  action?: { label: string; onClick: () => void };
  onDismiss: () => void;
}

/** Cartão da notificação: barra lateral na cor do tipo, ícone em cartucho e barra de tempo. */
export function GameToast({
  variant,
  title,
  description,
  durationMs,
  action,
  onDismiss,
}: GameToastProps) {
  const Icon = ICONS[variant];
  const timed = Number.isFinite(durationMs);
  const timerStyle = { '--md-gtoast-duration': `${durationMs}ms` } as CSSProperties;

  return (
    <div
      className={`md-gtoast md-gtoast--${variant}`}
      role={variant === 'error' ? 'alert' : 'status'}
      aria-label={`${LABELS[variant]}: ${title}`}
    >
      <span className="md-gtoast-cartouche" aria-hidden="true">
        <Icon className={variant === 'loading' ? 'md-gtoast-spin' : undefined} />
      </span>
      <div className="md-gtoast-body">
        <strong className="md-gtoast-title">{title}</strong>
        {description ? <p className="md-gtoast-desc">{description}</p> : null}
        {action ? (
          <button
            type="button"
            className="md-gtoast-action"
            onClick={() => {
              action.onClick();
              onDismiss();
            }}
          >
            {action.label}
          </button>
        ) : null}
      </div>
      {variant !== 'loading' ? (
        <button
          type="button"
          className="md-gtoast-close"
          aria-label="Fechar notificação"
          onClick={onDismiss}
        >
          <X />
        </button>
      ) : null}
      {timed ? <span className="md-gtoast-timer" style={timerStyle} aria-hidden="true" /> : null}
    </div>
  );
}
