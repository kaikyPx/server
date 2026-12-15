import type { CategoryInventoryProps } from '../../types/inventory.types';
import { CosmeticArt } from '../CosmeticArt';
import { OwnedCosmeticGrid } from '../OwnedCosmeticGrid';

export function SleeveInventory(props: CategoryInventoryProps) {
  return (
    <OwnedCosmeticGrid
      {...props}
      shape="portrait"
      renderArt={(item) => <CosmeticArt item={item} fallback="▥" />}
    />
  );
}
