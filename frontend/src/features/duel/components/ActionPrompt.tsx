import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { DuelIcon } from '@/features/duel/components/DuelIcon';

/**
 * Marca o tabuleiro (`#duel-board-view[data-md-action-prompt]`) enquanto houver faixa na tela.
 * Substitui `#duel-board-view:has(.md-action-prompt)` no CSS mobile: com o `:has()` na raiz, cada
 * mudança dentro do tabuleiro obrigava o navegador a recalcular o estilo do tabuleiro inteiro.
 * Atributo (e não classe) porque o React reescreve o `className` do tabuleiro a cada render.
 */
function useBoardPromptFlag(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const board = ref.current?.closest<HTMLElement>('#duel-board-view');
    if (!board) return undefined;
    const count = Number(board.dataset.mdActionPrompt || 0) + 1;
    board.dataset.mdActionPrompt = String(count);
    return () => {
      const left = Number(board.dataset.mdActionPrompt || 0) - 1;
      if (left > 0) board.dataset.mdActionPrompt = String(left);
      else delete board.dataset.mdActionPrompt;
    };
  }, [ref]);
}

/**
 * Faixa de instrução da jogada em andamento (tributo, alvo do ataque, avisos): ícone, título,
 * explicação, progresso opcional (bolinhas) e os botões da etapa.
 */
export function ActionPrompt({
  icon,
  tone = 'info',
  title,
  detail,
  progress,
  children,
}: {
  icon?: string;
  tone?: 'gold' | 'red' | 'info' | 'muted';
  title: string;
  detail?: string;
  progress?: { done: number; total: number };
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useBoardPromptFlag(ref);
  return (
    <div ref={ref} className={`md-action-prompt md-prompt-${tone}`} role="status" aria-live="polite">
      {icon ? <DuelIcon src={icon} className="md-prompt-icon" /> : null}
      <div className="md-prompt-copy">
        <strong>{title}</strong>
        {detail ? <small>{detail}</small> : null}
      </div>
      {progress ? (
        <div className="md-prompt-progress" aria-label={`${progress.done} de ${progress.total} escolhidos`}>
          {Array.from({ length: progress.total }, (_, i) => (
            <span key={i} className={i < progress.done ? 'is-done' : ''} />
          ))}
          <b>
            {progress.done}/{progress.total}
          </b>
        </div>
      ) : null}
      {children ? <div className="md-prompt-actions">{children}</div> : null}
    </div>
  );
}
