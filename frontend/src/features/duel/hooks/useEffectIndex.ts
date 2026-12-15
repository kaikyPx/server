import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchEffectCatalog } from '@/features/duel/services/duel.service';
import { buildEffectIndex, type EffectIndex } from '@/features/duel/utils/duelRules';

/** Catálogo quase estático: cache longo, sem refetch em foco. */
export function useEffectIndex(): EffectIndex {
  const { data } = useQuery({
    queryKey: ['duel', 'effect-catalog'],
    queryFn: fetchEffectCatalog,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  return useMemo(() => buildEffectIndex(data), [data]);
}
