import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** Mantém somente Tipo visível; os valores dos filtros pertencem ao editor. */
export function DeckLibraryFilterDisclosure({ typeFilter, active, children }: {
  typeFilter: ReactNode;
  active: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="md-db-filter-disclosure" role="group" aria-label="Filtros da biblioteca">
      <div className="md-db-shop-filters">
        {typeFilter}
        <button
          type="button"
          className={`md-shop-filter-trigger md-db-other-filters${open ? ' is-open' : ''}${active ? ' has-active' : ''}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(value => !value)}
        >
          <span className="md-shop-filter-trigger-content">Outros{active && <span className="md-db-filter-active"> • ativos</span>}</span>
          <ChevronDown className="md-shop-filter-chevron" size={13} aria-hidden="true" />
        </button>
      </div>
      <div id={panelId} className="md-db-shop-filters md-db-other-filter-panel" hidden={!open}>
        {open && children}
      </div>
    </div>
  );
}
