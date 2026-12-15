import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES } from '@/lib/queryClient';
import {
  fetchHomeOverview,
  type SectionHeroItem,
} from '@/features/home/services/home.service';

const SAFE_HERO_IMAGE_RE = /^\/uploads\/site-posters\/[a-f0-9]{32}\.(?:png|jpg|webp)$/;

const DEFAULT_SECTION_COVERS: Record<string, string> = {
  duelo: '/assets/section-heroes/arena-duelos.webp',
  torneios: '/assets/section-heroes/central-torneios.webp',
};

export interface ResolvedSectionHero {
  imageUrl: string | null;
  imageFocus: 'left' | 'center' | 'right';
  eyebrow: string | null;
  titlePrefix: string | null;
  titleAccent: string | null;
  description: string | null;
  customized: boolean;
}

export function splitHeroTitle(title: string): [string, string] {
  const words = title.trim().split(/\s+/);
  const accent = words.pop() || '';
  return [words.join(' '), accent];
}

export function useSectionHero(pageKey: string): ResolvedSectionHero {
  const overviewQuery = useQuery({
    queryKey: ['home', 'overview'],
    queryFn: fetchHomeOverview,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  return useMemo(() => {
    const defaultSrc = DEFAULT_SECTION_COVERS[pageKey] ?? null;
    const rows: SectionHeroItem[] = overviewQuery.data?.sectionHeroes ?? [];
    const custom = rows.find(
      (item) =>
        item?.pageKey === pageKey &&
        item.published === true &&
        ((typeof item.imageUrl === 'string' && SAFE_HERO_IMAGE_RE.test(item.imageUrl)) ||
          (defaultSrc && item.imageUrl === defaultSrc)),
    );

    const imageUrl = custom?.imageUrl || defaultSrc || null;
    const focusRaw = custom?.imagePosition;
    const imageFocus: 'left' | 'center' | 'right' =
      focusRaw === 'left' || focusRaw === 'right' ? focusRaw : 'center';

    let titlePrefix: string | null = null;
    let titleAccent: string | null = null;
    if (custom?.title?.trim()) {
      [titlePrefix, titleAccent] = splitHeroTitle(custom.title);
    }

    return {
      imageUrl,
      imageFocus,
      eyebrow: custom?.eyebrow ?? null,
      titlePrefix,
      titleAccent,
      description: custom?.description ?? null,
      customized: Boolean(custom),
    };
  }, [overviewQuery.data?.sectionHeroes, pageKey]);
}
