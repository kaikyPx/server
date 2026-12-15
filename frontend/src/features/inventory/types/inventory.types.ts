import type { CosmeticItem } from '@/features/shop/services/shop.service';

export type InventoryCosmeticCategory = 'deckbox' | 'sleeve' | 'playmat' | 'color' | 'frame';

export type InventoryStatusFilter = 'all' | 'active' | 'inactive';

export interface InventoryCategoryMeta {
  key: InventoryCosmeticCategory;
  label: string;
  glyph: string;
  description: string;
}

/** Mesma ordem e nomes da aba de cosméticos da Loja (sem a Troca de Nome, que não é item). */
export const INVENTORY_CATEGORIES: ReadonlyArray<InventoryCategoryMeta> = [
  { key: 'deckbox', label: 'Deckbox', glyph: '▣', description: 'Caixas e identidades para seus decks.' },
  { key: 'sleeve', label: 'Sleeves', glyph: '▥', description: 'Versos personalizados para suas cartas.' },
  { key: 'playmat', label: 'Playmats', glyph: '▱', description: 'Cenários exclusivos para a arena.' },
  { key: 'color', label: 'Cores de Nicknames', glyph: 'Aa', description: 'A cor do seu nome no jogo.' },
  { key: 'frame', label: 'Molduras', glyph: '◈', description: 'Molduras para o perfil e o avatar.' },
];

/** Coluna de `equipped` (vinda do servidor) que guarda o item ativo de cada categoria. */
export const EQUIPPED_FIELD: Record<InventoryCosmeticCategory, string> = {
  deckbox: 'deckbox_key',
  sleeve: 'sleeve_key',
  playmat: 'playmat_key',
  frame: 'frame_key',
  color: 'nickname_color',
};

/** Props comuns aos componentes de cada categoria do inventário. */
export interface CategoryInventoryProps {
  items: CosmeticItem[];
  activeKey: string | null;
  pendingKey: string | null;
  busy: boolean;
  emptyText: string;
  onActivate: (item: CosmeticItem) => void;
  onDeactivate: (item: CosmeticItem) => void;
}
