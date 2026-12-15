/** Ícone decorativo do duelo: o texto do botão/rótulo ao lado já descreve a ação. */
export function DuelIcon({ src, className = '' }: { src: string; className?: string }) {
  return (
    <img
      className={`md-duel-icon${className ? ` ${className}` : ''}`}
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}
