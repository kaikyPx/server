interface MagicCircleProps {
  color: 'red' | 'blue';
  size?: number;
  searching?: boolean;
}

export function MagicCircle({ color, size = 180, searching = false }: MagicCircleProps) {
  const isRed = color === 'red';
  const imgSrc = isRed
    ? '/assets/duel-lobby/magic-circle-red.png'
    : '/assets/duel-lobby/magic-circle-blue.png';

  return (
    <div
      className={`da2-magic-circle is-${color}${searching ? ' is-searching' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img className="da2-mc-ring-outer" src={imgSrc} alt="" />
      <svg className="da2-mc-ring-inner" viewBox="0 0 100 100">
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke={isRed ? '#ff9d5c' : '#8fd2ff'}
          strokeWidth="0.9"
          strokeDasharray="4 3"
          opacity="0.7"
        />
      </svg>
      <img
        className="da2-mc-puzzle"
        src="/assets/duel-lobby/millennium-puzzle.png"
        alt=""
        style={{ width: Math.round(size * 0.56), height: Math.round(size * 0.56) }}
      />
    </div>
  );
}
