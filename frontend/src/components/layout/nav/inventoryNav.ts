export const INVENTORY_ROUTES = {
  hub: '/inventario',
  decks: '/decks',
  cosmetics: '/inventario/cosmeticos',
} as const;

export interface InventoryHubEntry {
  to: string;
  label: string;
  title: string;
  image: string;
}

/** Opções da página do Inventário (cartões grandes com imagem e título). */
export const INVENTORY_HUB_ENTRIES: ReadonlyArray<InventoryHubEntry> = [
  {
    to: INVENTORY_ROUTES.decks,
    label: 'Meus Decks',
    title: 'Meus Decks — montar decks',
    image: '/assets/inventory/meus-decks.webp',
  },
  {
    to: INVENTORY_ROUTES.cosmetics,
    label: 'Cosméticos',
    title: 'Cosméticos — ativar e desativar itens',
    image: '/assets/inventory/cosmeticos.webp',
  },
];

/** O item "Inventário" do menu fica ativo no hub e nas páginas que ele abre. */
export function isInventoryPath(pathname: string): boolean {
  return [INVENTORY_ROUTES.hub, INVENTORY_ROUTES.decks].some(
    (to) => pathname === to || pathname.startsWith(`${to}/`),
  );
}

/** Marcador usado nas listas de menu para posicionar o item "Inventário". */
export const INVENTORY_SLOT = '#inventario';
