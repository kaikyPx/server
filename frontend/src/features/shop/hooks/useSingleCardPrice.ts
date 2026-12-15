import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/queryClient';
import { fetchSingleCardPrice } from '@/features/shop/services/shop.service';

export interface SingleCardPrice {
  gold: number | null;
  diamonds: number | null;
  isLoading: boolean;
  /** Motivo exibível quando a carta não pode ser comprada (venda desabilitada, fora do pool…). */
  error: string | null;
}

function finiteOrNull(...values: Array<number | undefined>): number | null {
  for (const value of values) {
    const n = Number(value);
    if (value != null && Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

/**
 * Preço atual da carta avulsa, consultado só enquanto o modal de compra está aberto.
 * O preço da listagem pode estar em cache; o servidor cobra sempre o valor desta cotação.
 */
export function useSingleCardPrice(cardId: number | null | undefined, enabled = true): SingleCardPrice {
  const id = Number(cardId);
  const valid = Number.isSafeInteger(id) && id > 0;
  const query = useQuery({
    queryKey: queryKeys.shop.singlePrice(valid ? id : 0),
    queryFn: () => fetchSingleCardPrice(id),
    enabled: enabled && valid,
    staleTime: 30 * 1000,
    gcTime: 60 * 1000,
    retry: false,
  });
  const quote = query.data;
  return {
    gold: quote ? finiteOrNull(quote.priceGold, quote.unitPrice) : null,
    diamonds: quote ? finiteOrNull(quote.priceDiamonds, quote.diamondUnitPrice) : null,
    isLoading: query.isPending && query.fetchStatus !== 'idle',
    error: query.error
      ? query.error instanceof ApiError
        ? query.error.message
        : 'Preço indisponível no momento.'
      : null,
  };
}
