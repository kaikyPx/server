import type { CategoryInventoryProps } from '../../types/inventory.types';
import { CosmeticArt } from '../CosmeticArt';
import { OwnedCosmeticGrid } from '../OwnedCosmeticGrid';

/** Playmats são paisagem: cartões mais largos para a arte não ficar espremida. */
export function PlaymatInventory(props: CategoryInventoryProps) {
  return (
    <OwnedCosmeticGrid
      {...props}
      shape="wide"
      renderArt={(item) => <CosmeticArt item={item} fallback="▱" />}
    />
  );
}
