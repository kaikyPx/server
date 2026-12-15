import type { CategoryInventoryProps } from '../../types/inventory.types';
import { CosmeticArt } from '../CosmeticArt';
import { OwnedCosmeticGrid } from '../OwnedCosmeticGrid';

export function FrameInventory(props: CategoryInventoryProps) {
  return (
    <OwnedCosmeticGrid
      {...props}
      shape="square"
      renderArt={(item) => <CosmeticArt item={item} fallback="◈" />}
    />
  );
}
