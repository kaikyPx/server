import {
  INVENTORY_CATEGORIES,
  type InventoryCosmeticCategory,
} from '../types/inventory.types';

interface CosmeticCategoryNavProps {
  value: InventoryCosmeticCategory;
  counts: Record<InventoryCosmeticCategory, number>;
  onChange: (category: InventoryCosmeticCategory) => void;
}

/** Barra de categorias no mesmo padrão da aba de cosméticos da Loja. */
export function CosmeticCategoryNav({ value, counts, onChange }: CosmeticCategoryNavProps) {
  return (
    <nav className="md-inv-tabs" role="tablist" aria-label="Categorias de cosméticos">
      {INVENTORY_CATEGORIES.map((cat) => (
        <button
          key={cat.key}
          type="button"
          role="tab"
          aria-selected={value === cat.key}
          className={value === cat.key ? 'is-active' : undefined}
          onClick={() => onChange(cat.key)}
        >
          <span aria-hidden="true">{cat.glyph}</span>
          <span className="md-inv-tab-label">{cat.label}</span>
          <span className="md-inv-tab-count" aria-label={`${counts[cat.key]} itens`}>
            {counts[cat.key]}
          </span>
        </button>
      ))}
    </nav>
  );
}
