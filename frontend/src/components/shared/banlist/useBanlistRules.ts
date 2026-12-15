import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { fetchPublicBanlist } from '@/features/decks/services/decks.service';

// Um cache compartilhado, sem consultas individuais por carta.
function useBanlistQuery(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.cards.banlist,
    queryFn: fetchPublicBanlist,
    enabled,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
}

export function useBanlistRules(enabled = true) {
  const query = useBanlistQuery(enabled);
  return useMemo(() => new Map(
    (query.data?.resolvedEntries ?? query.data?.entries ?? []).map(entry => [Number(entry.cardId), entry]),
  ), [query.data]);
}

export function useDeckCopyIdentities(enabled = true) {
  const query = useBanlistQuery(enabled);
  return query.data?.copyIdentities;
}
