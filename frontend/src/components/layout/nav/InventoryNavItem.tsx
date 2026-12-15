import { GAME_ICONS } from '@/lib/gameIcons';
import { INVENTORY_ROUTES, isInventoryPath } from './inventoryNav';

/** Cada menu tem a sua classe de item; o Inventário usa a mesma aparência dos vizinhos. */
export type InventoryNavVariant = 'desktop' | 'sheet' | 'landscape';

const ITEM_CLASS: Record<InventoryNavVariant, string> = {
  desktop: 'nav-item',
  sheet: 'md-mobile-sheet-item',
  landscape: 'md-ls-nav-item',
};

interface InventoryNavItemProps {
  variant: InventoryNavVariant;
  pathname: string;
  onNavigate: (to: string) => void;
}

/**
 * Item "Inventário": abre a página do Inventário (Meus Decks · Cosméticos) e continua
 * ativo enquanto o jogador está em qualquer uma delas.
 */
export function InventoryNavItem({ variant, pathname, onNavigate }: InventoryNavItemProps) {
  const isActive = isInventoryPath(pathname);
  const icon = (
    <img
      className={`${variant === 'landscape' ? 'md-ls-nav-glyph' : 'md-nav-glyph'} md-game-icon`}
      src={GAME_ICONS.inventario}
      alt=""
      aria-hidden="true"
      decoding="async"
    />
  );

  return (
    <button
      type="button"
      className={`${ITEM_CLASS[variant]}${isActive ? ' active' : ''}`}
      data-view="inventario"
      title="Inventário — decks e cosméticos"
      aria-current={pathname === INVENTORY_ROUTES.hub ? 'page' : undefined}
      onClick={() => onNavigate(INVENTORY_ROUTES.hub)}
    >
      {variant === 'desktop' ? <span className="nav-icon">{icon}</span> : icon}
      <span
        className={
          variant === 'desktop' ? 'nav-label' : variant === 'landscape' ? 'md-ls-nav-label' : undefined
        }
      >
        Inventário
      </span>
    </button>
  );
}
