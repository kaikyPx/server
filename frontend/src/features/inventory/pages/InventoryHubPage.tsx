import { PageContainer } from '@/components/layout/PageContainer';
import { INVENTORY_HUB_ENTRIES } from '@/components/layout/nav/inventoryNav';
import { InventoryHubCard } from '../components/InventoryHubCard';
import '../styles/inventory-hub.css';

export default function InventoryHubPage() {
  return (
    <section className="view active md-inventory-hub" id="view-inventario">
      <PageContainer variant="portal" className="md-inv-hub-container">
        <header className="md-inv-hub-header">
          <h1 className="md-inv-hub-eyebrow">INVENTÁRIO</h1>
        </header>

        <nav className="md-inv-hub-grid" aria-label="Opções do inventário">
          {INVENTORY_HUB_ENTRIES.map((entry) => (
            <InventoryHubCard key={entry.to} entry={entry} />
          ))}
        </nav>
      </PageContainer>
    </section>
  );
}
