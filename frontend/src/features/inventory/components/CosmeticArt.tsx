import { resolveCosmeticArt } from '@/components/shared/cosmetics/cosmeticArt';
import type { CosmeticItem } from '@/features/shop/services/shop.service';

/** Arte do cosmético com símbolo de reserva quando não há imagem válida. */
export function CosmeticArt({ item, fallback = '✧' }: { item: CosmeticItem; fallback?: string }) {
  const url = resolveCosmeticArt(item);
  return url ? (
    <img src={url} alt={item.name} loading="lazy" decoding="async" />
  ) : (
    <span className="md-inv-art-symbol" aria-hidden="true">
      {fallback}
    </span>
  );
}
