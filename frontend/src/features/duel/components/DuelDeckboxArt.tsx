import { useState } from 'react';
import { useCosmeticArt } from '@/components/shared/cosmetics/useCosmeticCatalog';
import { resolveCosmeticArt } from '@/components/shared/cosmetics/cosmeticArt';

/** A chave vem do deck da partida, nunca da aparência global mutável do jogador. */
export function DuelDeckboxArt({ deckboxKey, fallbackId }: { deckboxKey?: string | null; fallbackId: string }) {
  const art = useCosmeticArt();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const key = typeof deckboxKey === 'string' && /^deckbox_[a-z0-9_]{1,56}$/.test(deckboxKey) ? deckboxKey : '';
  const src = key ? resolveCosmeticArt({ key, imageUrl: art?.get(key) ?? null }) : '';
  if (!src || src === failedSrc) return <span id={fallbackId} aria-label="Deckbox padrão">▣</span>;
  return <img src={src} alt="Deckbox equipada" draggable={false} decoding="async" onError={() => setFailedSrc(src)} />;
}
