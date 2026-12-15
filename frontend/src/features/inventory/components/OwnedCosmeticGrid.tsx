import type { ReactNode } from 'react';
import type { CosmeticItem } from '@/features/shop/services/shop.service';
import type { CategoryInventoryProps } from '../types/inventory.types';
import { OwnedCosmeticCard } from './OwnedCosmeticCard';

export type CosmeticArtShape = 'portrait' | 'wide' | 'square';

interface OwnedCosmeticGridProps extends CategoryInventoryProps {
  shape: CosmeticArtShape;
  renderArt: (item: CosmeticItem) => ReactNode;
}

/** Grade genérica usada por cada categoria; a categoria só decide o formato e a arte. */
export function OwnedCosmeticGrid({
  items,
  activeKey,
  pendingKey,
  busy,
  emptyText,
  onActivate,
  onDeactivate,
  shape,
  renderArt,
}: OwnedCosmeticGridProps) {
  if (!items.length) {
    return <div className="md-inv-empty">{emptyText}</div>;
  }

  return (
    <div className={`md-inv-grid md-inv-grid--${shape}`} aria-live="polite">
      {items.map((item) => (
        <OwnedCosmeticCard
          key={item.key}
          item={item}
          art={renderArt(item)}
          isActive={activeKey === item.key}
          isPending={pendingKey === item.key}
          busy={busy}
          onActivate={onActivate}
          onDeactivate={onDeactivate}
        />
      ))}
    </div>
  );
}
