import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { fetchStarterChoiceStatus } from '@/features/auth/services/starter.service';

/**
 * A escolha pendente é marcada pelo servidor no cadastro (starterChoicePending).
 * Uma falha de rede não conta como "já escolhido": a query só fica sem dado.
 */
export function useStarterChoiceStatus(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.auth.starterStatus,
    queryFn: fetchStarterChoiceStatus,
    enabled,
    staleTime: Infinity,
    retry: 2,
  });
}
