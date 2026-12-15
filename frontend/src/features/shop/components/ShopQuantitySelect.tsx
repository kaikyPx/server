/** Quantidade máxima de cópias por operação de compra/venda avulsa (o servidor aceita 1–3 na compra). */
export const SHOP_MAX_QUANTITY = 3;

/**
 * Seletor de quantidade x1 / x2 / x3 dos modais de compra e venda de cartas.
 * `max` limita as opções exibidas (na venda: só as cópias disponíveis).
 * `showMax` acrescenta "Máx (N)" quando `max` passa de 3 (venda de todas as cópias livres).
 */
export function ShopQuantitySelect({
  value,
  onChange,
  max = SHOP_MAX_QUANTITY,
  showMax = false,
  disabled = false,
  label,
}: {
  value: number;
  onChange: (qty: number) => void;
  max?: number;
  showMax?: boolean;
  disabled?: boolean;
  /** Só para leitores de tela: a UI mostra apenas os botões. */
  label: string;
}) {
  const safeMax = Math.max(0, Math.trunc(max));
  const limit = Math.min(SHOP_MAX_QUANTITY, safeMax);
  const options = Array.from({ length: limit }, (_, idx) => idx + 1);
  const hasMaxOption = showMax && safeMax > SHOP_MAX_QUANTITY;

  return (
    <div className="md-qty-select">
      <div
        className={`md-qty-select-options${hasMaxOption ? ' has-max' : ''}`}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((qty) => (
          <button
            key={qty}
            type="button"
            role="radio"
            aria-checked={value === qty}
            className={`md-qty-select-option${value === qty ? ' is-active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(qty)}
          >
            ×{qty}
          </button>
        ))}
        {hasMaxOption ? (
          <button
            type="button"
            role="radio"
            aria-checked={value === safeMax}
            aria-label={`Máximo: ${safeMax} cópias`}
            className={`md-qty-select-option md-qty-select-option--max${value === safeMax ? ' is-active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(safeMax)}
          >
            Máx ({safeMax})
          </button>
        ) : null}
      </div>
    </div>
  );
}
