import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import {
  fetchCosmeticCatalog,
  type CosmeticCatalogItem,
} from '@/components/shared/cosmetics/cosmeticAppearance.service';

const ART_PATH = /^\/(?:assets|uploads)\/cosmetics\/[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g|svg)$/;

/** Artes PNG originais; uma arte personalizada enviada no Pegasus prevalece. */
const DEFAULT_PLAYMAT_PNG: Record<string, string> = {
  playmat_temple: '/assets/cosmetics/playmat_temple.png',
  playmat_nebula: '/assets/cosmetics/playmat_nebula.png',
};
const LEGACY_PLAYMAT_SVG: Record<string, string> = {
  playmat_temple: '/assets/cosmetics/playmat_temple.svg',
  playmat_nebula: '/assets/cosmetics/playmat_nebula.svg',
};

function buildArtMap(items: CosmeticCatalogItem[] | undefined): Map<string, string> {
  const art = new Map<string, string>();
  for (const item of items ?? []) {
    if (typeof item.key !== 'string' || !item.key.startsWith(`${item.type}_`)) continue;
    if (typeof item.imageUrl === 'string' && ART_PATH.test(item.imageUrl)) art.set(item.key, item.imageUrl);
  }
  return art;
}

// Referência estável: o TanStack só recalcula o Map quando a resposta muda.
function selectArtMap(data: { items?: CosmeticCatalogItem[] }): Map<string, string> {
  return buildArtMap(data.items);
}

/** Catálogo público de cosméticos (artes aprovadas), com cache longo e uma requisição só. */
export function useCosmeticArt(): Map<string, string> | undefined {
  return useQuery({
    queryKey: queryKeys.cosmetics.catalog,
    queryFn: fetchCosmeticCatalog,
    select: selectArtMap,
    staleTime: CACHE_TIMES.STATIC.staleTime,
    gcTime: CACHE_TIMES.STATIC.gcTime,
  }).data;
}

export function playmatArtFor(key: string | null | undefined, art: Map<string, string> | undefined): string | null {
  if (!key) return null;
  const custom = art?.get(key);
  if (DEFAULT_PLAYMAT_PNG[key] && (!custom || custom === LEGACY_PLAYMAT_SVG[key])) return DEFAULT_PLAYMAT_PNG[key];
  return custom ?? ({
    playmat_dark_magician: '/assets/cosmetics/dark_magician_playmat.webp',
    playmat_nine_tails: '/assets/cosmetics/nine_tails_playmat.webp',
  } as Record<string, string>)[key] ?? null;
}
