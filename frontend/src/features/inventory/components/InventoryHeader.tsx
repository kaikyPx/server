import { Link } from 'react-router';
import { INVENTORY_ROUTES } from '@/components/layout/nav/inventoryNav';

interface InventoryHeaderProps {
  ownedCount: number;
  activeCount: number;
  loading: boolean;
}

export function InventoryHeader({ ownedCount, activeCount, loading }: InventoryHeaderProps) {
  return (
    <header className="md-inv-header">
      <img
        className="md-inv-header-icon"
        src="/assets/inventory/cosmeticos.webp"
        alt=""
        aria-hidden="true"
      />
      <div className="md-inv-header-copy">
        <Link className="md-inv-back" to={INVENTORY_ROUTES.hub}>
          ‹ Inventário
        </Link>
        <h1>Meus Cosméticos</h1>
        <p role="status">
          {loading
            ? 'Carregando seu acervo…'
            : `${ownedCount} item(ns) no acervo · ${activeCount} ativo(s)`}
        </p>
      </div>
    </header>
  );
}
