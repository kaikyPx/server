import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import {
  equipCosmetic,
  fetchCosmeticsState,
  unequipCosmetic,
  type CosmeticItem,
} from '@/features/shop/services/shop.service';
import {
  EQUIPPED_FIELD,
  INVENTORY_CATEGORIES,
  type InventoryCosmeticCategory,
} from '../types/inventory.types';

function errorMessage(error: unknown): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message
    : 'Tente novamente em instantes.';
}

/**
 * Cosméticos possuídos pelo jogador, agrupados por categoria, com ativar/desativar.
 * Compartilha o cache da Loja (`queryKeys.shop.cosmetics`): ativar aqui reflete lá e no menu.
 */
export function useCosmeticInventory() {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.shop.cosmetics,
    queryFn: fetchCosmeticsState,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const ownedByCategory = useMemo(() => {
    const owned = new Set(query.data?.owned ?? []);
    const groups = Object.fromEntries(
      INVENTORY_CATEGORIES.map((c) => [c.key, [] as CosmeticItem[]]),
    ) as Record<InventoryCosmeticCategory, CosmeticItem[]>;
    for (const item of query.data?.items ?? []) {
      if (item && owned.has(item.key) && item.type in groups) {
        groups[item.type as InventoryCosmeticCategory].push(item);
      }
    }
    return groups;
  }, [query.data?.items, query.data?.owned]);

  const activeKeys = useMemo(() => {
    const equipped = query.data?.equipped ?? {};
    return Object.fromEntries(
      INVENTORY_CATEGORIES.map((c) => [c.key, equipped[EQUIPPED_FIELD[c.key]] ?? null]),
    ) as Record<InventoryCosmeticCategory, string | null>;
  }, [query.data?.equipped]);

  const activate = useMutation({
    mutationFn: (item: CosmeticItem) => equipCosmetic(item.key),
    onSuccess: async (_res, item) => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics });
      toast({ title: `${item.name} ativado!`, variant: 'success' });
    },
    onError: (error) =>
      toast({ title: 'Não foi possível ativar', description: errorMessage(error), variant: 'destructive' }),
  });

  const deactivate = useMutation({
    mutationFn: (item: CosmeticItem) => unequipCosmetic(item.type),
    onSuccess: async (_res, item) => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.cosmetics });
      toast({ title: `${item.name} desativado`, description: 'Visual padrão restaurado.' });
    },
    onError: (error) =>
      toast({ title: 'Não foi possível desativar', description: errorMessage(error), variant: 'destructive' }),
  });

  const pendingKey = activate.isPending
    ? (activate.variables?.key ?? null)
    : deactivate.isPending
      ? (deactivate.variables?.key ?? null)
      : null;

  return {
    isPending: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
    ownedByCategory,
    activeKeys,
    pendingKey,
    busy: activate.isPending || deactivate.isPending,
    activateItem: activate.mutate,
    deactivateItem: deactivate.mutate,
  };
}
