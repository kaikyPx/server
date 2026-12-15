import { MutationCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { toast } from '@/lib/toast';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      /** Toast de sucesso automático (título [+ descrição]). */
      successToast?: { title: string; description?: string };
      /** Título do toast de erro automático. */
      errorTitle?: string;
      /** Não mostrar nenhum toast automático para esta mutation. */
      silent?: boolean;
    };
  }
}

/** Erros que `apiFetch` já anunciou (sem permissão, limite, servidor). */
function alreadyAnnounced(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 429 || error.status >= 500);
}

/**
 * Rede de segurança: toda mutation sem `onError` próprio ainda avisa o jogador quando falha,
 * e `meta.successToast` dá o aviso de sucesso sem repetir código em cada tela.
 */
const mutationCache = new MutationCache({
  onError: (error, _vars, _ctx, mutation) => {
    if (mutation.meta?.silent || mutation.options.onError || alreadyAnnounced(error)) return;
    toast({
      title: mutation.meta?.errorTitle ?? 'Ação não concluída',
      description: error instanceof Error && error.message ? error.message : 'Tente novamente em instantes.',
      variant: 'error',
    });
  },
  onSuccess: (_data, _vars, _ctx, mutation) => {
    const success = mutation.meta?.successToast;
    if (!success || mutation.meta?.silent) return;
    toast({ ...success, variant: 'success' });
  },
});

/**
 * Política de cache em 3 camadas (redução de carga/custo na VPS):
 * - STATIC: dados quase estáticos (catálogo de cartas, banlist, cosméticos, banners, decks estruturais).
 * - USER: dados do jogador que mudam por ação (perfil, coleção, decks, ranking, missões) + invalidateQueries.
 * - REALTIME: dados voláteis (arena, lobby, chat, monitor ao vivo, confirmação Pix).
 */
export const CACHE_TIMES = {
  STATIC: {
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  },
  USER: {
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  },
  REALTIME: {
    staleTime: 0,
    gcTime: 60 * 1000,
  },
} as const;

export const queryKeys = {
  health: ['system', 'health'] as const,
  legal: {
    meta: ['legal', 'meta'] as const,
  },
  auth: {
    session: ['auth', 'session'] as const,
    starterStatus: ['auth', 'starter-status'] as const,
  },
  admin: {
    access: ['admin', 'access'] as const,
    live: ['admin', 'live'] as const,
  },
  rarities: {
    cards: (q: string, page: number) => ['rarities', 'cards', q, page] as const,
  },
  cards: {
    all: ['cards', 'catalog'] as const,
    banlist: ['cards', 'banlist'] as const,
    localizedNames: ['cards', 'localized-names'] as const,
  },
  cosmetics: {
    catalog: ['cosmetics', 'catalog'] as const,
  },
  collection: {
    mine: ['collection', 'mine'] as const,
  },
  decks: {
    mine: ['decks', 'mine'] as const,
    detail: (deckId: number) => ['decks', 'detail', deckId] as const,
  },
  shop: {
    catalog: ['shop', 'catalog'] as const,
    cosmetics: ['shop', 'cosmetics'] as const,
    singlePrice: (cardId: number) => ['shop', 'single-price', cardId] as const,
  },
  ranking: {
    current: ['ranking', 'current'] as const,
  },
  missions: {
    all: ['missions', 'all'] as const,
    daily: ['missions', 'daily'] as const,
  },
  tournaments: {
    list: ['tournaments', 'list'] as const,
    hub: ['tournaments', 'central-summary'] as const,
    banners: ['tournaments', 'category-banners'] as const,
    cards: ['tournaments', 'cards'] as const,
    detail: (id: number) => ['tournaments', 'detail', id] as const,
  },
  clans: {
    mine: ['clans', 'mine'] as const,
    list: ['clans', 'list'] as const,
  },
  profile: {
    public: (username: string) => ['profile', 'public', username] as const,
  },
} as const;

export const queryClient = new QueryClient({
  mutationCache,
  defaultOptions: {
    queries: {
      staleTime: CACHE_TIMES.USER.staleTime,
      gcTime: CACHE_TIMES.USER.gcTime,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 2;
      },
    },
    mutations: {
      retry: false,
    },
  },
});
