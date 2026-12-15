import type { InventoryStatusFilter } from '../types/inventory.types';

interface InventoryToolbarProps {
  search: string;
  status: InventoryStatusFilter;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: InventoryStatusFilter) => void;
}

export function InventoryToolbar({
  search,
  status,
  onSearchChange,
  onStatusChange,
}: InventoryToolbarProps) {
  return (
    <div className="md-inv-toolbar">
      <label className="md-inv-search">
        <span>Buscar no inventário</span>
        <input
          className="form-control"
          type="search"
          placeholder="Nome do item..."
          maxLength={100}
          autoComplete="off"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </label>
      <label>
        <span>Exibir</span>
        <select
          className="form-control"
          value={status}
          onChange={(e) => onStatusChange(e.target.value as InventoryStatusFilter)}
        >
          <option value="all">Todos</option>
          <option value="active">Ativo</option>
          <option value="inactive">Inativos</option>
        </select>
      </label>
    </div>
  );
}
