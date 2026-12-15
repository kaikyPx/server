import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import {
  batchUpdateCardRarities,
  fetchRarityCards,
  restoreCardRarity,
  saveCardRarity,
} from '@/features/rarities/services/rarities.service';
import {
  RARITY_LABEL_MAP,
  type CardRarity,
  type RarityCardItem,
} from '@/features/rarities/types/rarity.types';

function formatError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function useRaritiesEditor() {
  const qc = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [batchRarity, setBatchRarity] = useState<CardRarity>('common');
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);

  const cardsQuery = useQuery({
    queryKey: queryKeys.rarities.cards(appliedQuery, page),
    queryFn: () => fetchRarityCards({ q: appliedQuery, page }),
    staleTime: CACHE_TIMES.USER.staleTime,
    gcTime: CACHE_TIMES.USER.gcTime,
  });

  const rows = cardsQuery.data?.data ?? [];
  const total = cardsQuery.data?.total ?? 0;
  const limit = cardsQuery.data?.limit ?? 36;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const allPageSelected = rows.length > 0 && rows.every((item) => selectedIds.has(item.id));

  function submitSearch() {
    setPage(1);
    setSelectedIds(new Set());
    setAppliedQuery(searchInput.trim());
  }

  function goToPage(nextPage: number) {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    setSelectedIds(new Set());
  }

  function toggleCardSelection(id: number, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSelectPage(checked: boolean) {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(rows.map((item) => item.id)));
  }

  const saveOneMutation = useMutation({
    mutationFn: ({ card, rarity }: { card: RarityCardItem; rarity: CardRarity }) =>
      saveCardRarity(card.id, rarity),
    onSuccess: async (_res, { card, rarity }) => {
      await qc.invalidateQueries({ queryKey: ['rarities', 'cards'] });
      toast({
        title: 'Raridade salva',
        description: `${card.name}: ${RARITY_LABEL_MAP[rarity]} aplicada.`,
        variant: 'success',
      });
    },
    onError: (error) => {
      toast({
        title: 'Erro ao salvar raridade',
        description: formatError(error, 'Não foi possível atualizar a carta.'),
        variant: 'destructive',
      });
    },
  });

  const restoreOneMutation = useMutation({
    mutationFn: (card: RarityCardItem) => restoreCardRarity(card.id),
    onSuccess: async (_res, card) => {
      await qc.invalidateQueries({ queryKey: ['rarities', 'cards'] });
      toast({
        title: 'Raridade restaurada',
        description: `${card.name} voltou para a raridade original.`,
        variant: 'default',
      });
    },
    onError: (error) => {
      toast({
        title: 'Erro ao restaurar',
        description: formatError(error, 'Não foi possível restaurar a carta.'),
        variant: 'destructive',
      });
    },
  });

  const batchMutation = useMutation({
    mutationFn: ({ ids, rarity }: { ids: number[]; rarity: CardRarity }) =>
      batchUpdateCardRarities(ids, rarity),
    onSuccess: async (_res, { ids, rarity }) => {
      setBatchDialogOpen(false);
      setSelectedIds(new Set());
      await qc.invalidateQueries({ queryKey: ['rarities', 'cards'] });
      toast({
        title: 'Lote atualizado',
        description: `${ids.length} carta(s) atualizadas para ${RARITY_LABEL_MAP[rarity]}.`,
        variant: 'success',
      });
    },
    onError: (error) => {
      toast({
        title: 'Erro na atualização em lote',
        description: formatError(error, 'Não foi possível aplicar a raridade no lote.'),
        variant: 'destructive',
      });
    },
  });

  function confirmBatchUpdate() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    batchMutation.mutate({ ids, rarity: batchRarity });
  }

  return {
    searchInput,
    setSearchInput,
    submitSearch,
    page,
    total,
    totalPages,
    rows,
    cardsQuery,
    goToPage,
    selectedIds,
    allPageSelected,
    toggleCardSelection,
    toggleSelectPage,
    batchRarity,
    setBatchRarity,
    batchDialogOpen,
    setBatchDialogOpen,
    confirmBatchUpdate,
    saveOneMutation,
    restoreOneMutation,
    batchMutation,
  };
}
