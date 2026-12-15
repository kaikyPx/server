import type { ReactNode } from 'react';
import { ShopActionButton } from '@/features/shop/components/shopIcons';
import type { CosmeticItem } from '@/features/shop/services/shop.service';

interface OwnedCosmeticCardProps {
  item: CosmeticItem;
  art: ReactNode;
  isActive: boolean;
  isPending: boolean;
  busy: boolean;
  onActivate: (item: CosmeticItem) => void;
  onDeactivate: (item: CosmeticItem) => void;
}

export function OwnedCosmeticCard({
  item,
  art,
  isActive,
  isPending,
  busy,
  onActivate,
  onDeactivate,
}: OwnedCosmeticCardProps) {
  return (
    <article className={`md-inv-card${isActive ? ' is-active' : ''}`}>
      <div className="md-inv-card-art">{art}</div>
      <div className="md-inv-card-pills">
        {isActive ? <span className="md-inv-pill is-active">✓ Ativo</span> : null}
        {item.exclusive ? <span className="md-inv-pill is-exclusive">✦ Exclusivo</span> : null}
      </div>
      <h3>{item.name}</h3>
      <div className="md-inv-card-actions">
        <ShopActionButton
          variant={isActive ? 'desativar' : 'ativar'}
          loading={isPending}
          disabled={busy}
          ariaLabel={`${isActive ? 'Desativar' : 'Ativar'} ${item.name}`}
          onClick={() => (isActive ? onDeactivate(item) : onActivate(item))}
        />
      </div>
    </article>
  );
}
