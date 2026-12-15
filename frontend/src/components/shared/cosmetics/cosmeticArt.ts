import type { CosmeticItem } from '@/features/shop/services/shop.service';

/** Arte padrão dos cosméticos de fábrica (sem imagem cadastrada no admin). */
const COSMETIC_DEFAULT_ARTS: Record<string, string> = {
  deckbox_obsidian: '/assets/cosmetics/deckbox_obsidian.png',
  deckbox_pharaoh: '/assets/cosmetics/deckbox_pharaoh.png',
  sleeve_silver: '/assets/cosmetics/sleeve_silver.svg',
  sleeve_violet: '/assets/cosmetics/sleeve_violet.svg',
  playmat_temple: '/assets/cosmetics/playmat_temple.png',
  playmat_nebula: '/assets/cosmetics/playmat_nebula.png',
  frame_silver: '/assets/cosmetics/frame_silver.svg',
  frame_violet: '/assets/cosmetics/frame_violet.svg',
  frame_founder_mtd: '/assets/cosmetics/frame_founder_mtd.png',
};

const SAFE_COSMETIC_ART = /^\/(?:assets|uploads)\/cosmetics\/[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|gif|avif|svg)$/i;

/** URL da arte do cosmético, só quando aponta para uma pasta de cosméticos conhecida. */
export function resolveCosmeticArt(item: Pick<CosmeticItem, 'key' | 'imageUrl'>): string {
  const url = String(item.imageUrl || COSMETIC_DEFAULT_ARTS[item.key] || '').trim();
  return SAFE_COSMETIC_ART.test(url) && !url.includes('..') ? url : '';
}
