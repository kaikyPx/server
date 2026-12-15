import { Link } from 'react-router';
import type { InventoryHubEntry } from '@/components/layout/nav/inventoryNav';

/** Cartão grande do hub do Inventário: imagem em destaque e título abaixo. */
export function InventoryHubCard({ entry }: { entry: InventoryHubEntry }) {
  return (
    <Link className="md-inv-hub-card" to={entry.to} title={entry.title}>
      <span className="md-inv-hub-card-art">
        <img src={entry.image} alt="" aria-hidden="true" decoding="async" />
      </span>
      <span className="md-inv-hub-card-title">{entry.label}</span>
    </Link>
  );
}
