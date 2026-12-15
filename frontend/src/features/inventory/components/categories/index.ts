import type { ComponentType } from 'react';
import type { CategoryInventoryProps, InventoryCosmeticCategory } from '../../types/inventory.types';
import { DeckboxInventory } from './DeckboxInventory';
import { FrameInventory } from './FrameInventory';
import { NicknameColorInventory } from './NicknameColorInventory';
import { PlaymatInventory } from './PlaymatInventory';
import { SleeveInventory } from './SleeveInventory';

/** Um componente por categoria: novas categorias entram aqui. */
export const CATEGORY_INVENTORY_COMPONENTS: Record<
  InventoryCosmeticCategory,
  ComponentType<CategoryInventoryProps>
> = {
  deckbox: DeckboxInventory,
  sleeve: SleeveInventory,
  playmat: PlaymatInventory,
  color: NicknameColorInventory,
  frame: FrameInventory,
};
