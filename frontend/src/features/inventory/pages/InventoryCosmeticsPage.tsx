import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageContainer } from '@/components/layout/PageContainer';
import { CosmeticCategoryNav } from '../components/CosmeticCategoryNav';
import { InventoryHeader } from '../components/InventoryHeader';
import { InventoryToolbar } from '../components/InventoryToolbar';
import { CATEGORY_INVENTORY_COMPONENTS } from '../components/categories';
import { useCosmeticInventory } from '../hooks/useCosmeticInventory';
import {
  INVENTORY_CATEGORIES,
  type InventoryCosmeticCategory,
  type InventoryStatusFilter,
} from '../types/inventory.types';
import '../styles/inventory.css';

const CATEGORY_KEYS = new Set<string>(INVENTORY_CATEGORIES.map((c) => c.key));

function parseCategory(value: string | null): InventoryCosmeticCategory {
  return value && CATEGORY_KEYS.has(value) ? (value as InventoryCosmeticCategory) : 'deckbox';
}

export default function InventoryCosmeticsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const category = parseCategory(searchParams.get('categoria'));
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<InventoryStatusFilter>('all');

  const inventory = useCosmeticInventory();
  const categoryItems = inventory.ownedByCategory[category];
  const activeKey = inventory.activeKeys[category];
  const meta = INVENTORY_CATEGORIES.find((c) => c.key === category)!;

  const counts = useMemo(
    () =>
      Object.fromEntries(
        INVENTORY_CATEGORIES.map((c) => [c.key, inventory.ownedByCategory[c.key].length]),
      ) as Record<InventoryCosmeticCategory, number>,
    [inventory.ownedByCategory],
  );
  const ownedCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const activeCount = Object.values(inventory.activeKeys).filter(Boolean).length;

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categoryItems.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (status === 'active') return item.key === activeKey;
      if (status === 'inactive') return item.key !== activeKey;
      return true;
    });
  }, [categoryItems, search, status, activeKey]);

  function changeCategory(next: InventoryCosmeticCategory) {
    setSearchParams({ categoria: next }, { replace: true });
  }

  const CategoryInventory = CATEGORY_INVENTORY_COMPONENTS[category];
  const emptyText = categoryItems.length
    ? 'Nenhum item encontrado com esses filtros.'
    : `Você ainda não tem itens de ${meta.label}.`;

  return (
    <section className="view active md-inventory-page" id="view-inventario-cosmeticos">
      <PageContainer variant="portal" className="md-inv-container">
        <InventoryHeader
          ownedCount={ownedCount}
          activeCount={activeCount}
          loading={inventory.isPending}
        />

        <CosmeticCategoryNav value={category} counts={counts} onChange={changeCategory} />

        <section className="md-inv-catalog" aria-labelledby="md-inv-category-title">
          <div className="md-inv-catalog-heading">
            <div>
              <h2 id="md-inv-category-title">{meta.label}</h2>
              <p>{meta.description}</p>
            </div>
            <Link className="btn btn-outline btn-small md-inv-shop-link" to="/loja">
              Comprar mais na Loja ↗
            </Link>
          </div>

          <InventoryToolbar
            search={search}
            status={status}
            onSearchChange={setSearch}
            onStatusChange={setStatus}
          />

          {inventory.isPending ? (
            <div className="md-inv-empty">Carregando seus cosméticos…</div>
          ) : inventory.isError ? (
            <div className="md-inv-empty">
              Não foi possível carregar o inventário.{' '}
              <button type="button" className="btn btn-outline btn-small" onClick={() => void inventory.refetch()}>
                Tentar de novo
              </button>
            </div>
          ) : (
            <CategoryInventory
              items={visibleItems}
              activeKey={activeKey}
              pendingKey={inventory.pendingKey}
              busy={inventory.busy}
              emptyText={emptyText}
              onActivate={inventory.activateItem}
              onDeactivate={inventory.deactivateItem}
            />
          )}
        </section>
      </PageContainer>
    </section>
  );
}
