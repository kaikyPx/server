import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { ShopFilterSelect } from '@/features/shop/components/ShopFilterSelect';
import {
  ATTRIBUTE_FILTER_OPTIONS,
  type CardFilterValues,
  LEVEL_FILTER_OPTIONS,
  RACE_FILTER_OPTIONS,
  SORT_FILTER_OPTIONS,
  TYPE_FILTER_OPTIONS,
} from '@/features/shop/components/shopCardFilterOptions';

const FILTER_FIELDS: Array<{
  key: keyof CardFilterValues;
  ariaLabel: string;
  options: typeof TYPE_FILTER_OPTIONS;
}> = [
  { key: 'type', ariaLabel: 'Tipo de carta', options: TYPE_FILTER_OPTIONS },
  { key: 'attribute', ariaLabel: 'Atributo', options: ATTRIBUTE_FILTER_OPTIONS },
  { key: 'race', ariaLabel: 'Raça', options: RACE_FILTER_OPTIONS },
  { key: 'level', ariaLabel: 'Nível', options: LEVEL_FILTER_OPTIONS },
  { key: 'sort', ariaLabel: 'Ordenar por', options: SORT_FILTER_OPTIONS },
];

/**
 * Linha de filtros de cartas (tipo, atributo, raça, nível, ordem) + limpar + contador.
 * Usada em Cartas Avulsas (filtro no servidor) e em Vender Cartas (filtro local).
 */
export function ShopCardFilters({
  idPrefix,
  values,
  onChange,
  showReset,
  onReset,
  countLabel,
  countId,
  children,
}: {
  idPrefix: string;
  values: CardFilterValues;
  onChange: (key: keyof CardFilterValues, value: string) => void;
  showReset: boolean;
  onReset: () => void;
  countLabel: string;
  countId?: string;
  children?: ReactNode;
}) {
  return (
    <div className="md-singles-filters">
      {FILTER_FIELDS.map((field) => (
        <ShopFilterSelect
          key={field.key}
          id={`${idPrefix}-filter-${field.key}`}
          ariaLabel={field.ariaLabel}
          value={values[field.key]}
          options={field.options}
          onChange={(val) => onChange(field.key, val)}
        />
      ))}

      {showReset ? (
        <button
          type="button"
          className="md-singles-reset-btn"
          title="Limpar filtros"
          onClick={onReset}
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>Limpar</span>
        </button>
      ) : null}

      <span className="md-singles-count" id={countId}>
        {countLabel}
      </span>

      {children}
    </div>
  );
}
