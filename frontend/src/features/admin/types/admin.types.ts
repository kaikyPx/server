export type PegasusTabId =
  | 'initial-accounts'
  | 'launch-reset'
  | 'bots'
  | 'overview'
  | 'live'
  | 'analytics'
  | 'players'
  | 'rarities'
  | 'banlist'
  | 'tournaments'
  | 'seasons'
  | 'shop-featured'
  | 'shop-structures'
  | 'shop-packs'
  | 'cosmetics'
  | 'starter-decks'
  | 'battle-pass'
  | 'reward-mail'
  | 'pantheon'
  | 'secret-missions'
  | 'missions'
  | 'clan-missions'
  | 'diamond-shop'
  | 'finance'
  | 'shop-single-sales'
  | 'daily-news'
  | 'site';

export interface PegasusTabMeta {
  id: PegasusTabId;
  label: string;
  symbol: string;
  group: 'Monitoramento' | 'Jogadores & Competitivo' | 'Loja & Economia' | 'Conteúdo & Progressão';
}

export const PEGASUS_TABS: PegasusTabMeta[] = [
  { id: 'launch-reset', label: 'Preparação de lançamento', symbol: '⚑', group: 'Monitoramento' },
  { id: 'overview', label: 'Visão geral', symbol: '◈', group: 'Monitoramento' },
  { id: 'live', label: 'Ao vivo', symbol: '●', group: 'Monitoramento' },
  { id: 'analytics', label: 'Pegasus Analytics', symbol: '▥', group: 'Monitoramento' },
  { id: 'bots', label: 'Bots e IA', symbol: '◆', group: 'Jogadores & Competitivo' },
  { id: 'initial-accounts', label: 'Contas iniciais', symbol: '♟', group: 'Jogadores & Competitivo' },
  { id: 'players', label: 'Jogadores', symbol: '♟', group: 'Jogadores & Competitivo' },
  { id: 'rarities', label: 'Raridades', symbol: '✦', group: 'Jogadores & Competitivo' },
  { id: 'banlist', label: 'Banlist', symbol: '⚖', group: 'Jogadores & Competitivo' },
  { id: 'tournaments', label: 'Torneios', symbol: '♛', group: 'Jogadores & Competitivo' },
  { id: 'seasons', label: 'Temporadas', symbol: '♜', group: 'Jogadores & Competitivo' },
  { id: 'shop-featured', label: 'Destaques da loja', symbol: '✦', group: 'Loja & Economia' },
  { id: 'shop-structures', label: 'Decks estruturais', symbol: '♜', group: 'Loja & Economia' },
  { id: 'shop-packs', label: 'Booster packs', symbol: '▣', group: 'Loja & Economia' },
  { id: 'cosmetics', label: 'Cosméticos', symbol: '◉', group: 'Conteúdo & Progressão' },
  { id: 'starter-decks', label: 'Decks iniciais', symbol: '♜', group: 'Conteúdo & Progressão' },
  { id: 'battle-pass', label: 'Passe de batalha', symbol: '✦', group: 'Conteúdo & Progressão' },
  { id: 'pantheon', label: 'Reino dos Duelistas', symbol: '♛', group: 'Conteúdo & Progressão' },
  { id: 'secret-missions', label: 'Missões Secretas', symbol: '◆', group: 'Conteúdo & Progressão' },
  { id: 'reward-mail', label: 'Correios', symbol: '✉', group: 'Conteúdo & Progressão' },
  { id: 'missions', label: 'Missões e recompensas', symbol: '✧', group: 'Conteúdo & Progressão' },
  { id: 'clan-missions', label: 'Missões de Clãs', symbol: '♜', group: 'Conteúdo & Progressão' },
  { id: 'diamond-shop', label: 'Loja de Diamantes', symbol: '◆', group: 'Loja & Economia' },
  { id: 'finance', label: 'Auditoria financeira', symbol: '▤', group: 'Loja & Economia' },
  { id: 'shop-single-sales', label: 'Venda de cartas', symbol: '◈', group: 'Loja & Economia' },
  { id: 'daily-news', label: 'Notícias diárias', symbol: '▤', group: 'Conteúdo & Progressão' },
  { id: 'site', label: 'Gerenciar site', symbol: '▧', group: 'Conteúdo & Progressão' },
];

export const PEGASUS_GROUPS: PegasusTabMeta['group'][] = [
  'Monitoramento',
  'Jogadores & Competitivo',
  'Loja & Economia',
  'Conteúdo & Progressão',
];

export interface AdminOverviewResponse {
  generatedAt: string;
  periodDays: number;
  players: { total: number; new_users: number; high_ranked: number };
  duels: {
    total: number;
    completed: number;
    active: number;
    ranked: number;
    recent: number;
    recent_finished: number;
  };
  cards: { total: number; active: number };
  tournaments: { total: number; scheduled: number; live: number; completed: number };
  sales: Array<{
    type: string;
    transactions: number;
    units: number;
    goldSpent: number;
    diamondsSpent: number;
    chipsSpent: number;
  }>;
  topCards: Array<{
    id: number;
    name: string;
    imageUrl: string | null;
    decks: number;
    copies: number;
  }>;
  topPacks: Array<{
    name: string;
    slug: string;
    purchases: number;
    packs: number;
    goldSpent: number;
  }>;
  topPurchased: Array<{
    id: number;
    name: string;
    imageUrl: string | null;
    copies: number;
    orders: number;
  }>;
  duelTrend: Array<{ day: string; total: number; finished: number }>;
}

export interface AdminLiveResponse {
  generatedAt: string;
  totals: {
    online: number;
    activeDuels: number;
    inDuel: number;
    queue: number;
    janken: number;
  };
  truncated?: { players?: boolean; duels?: boolean };
  players: Array<{
    id: number;
    username: string;
    status: 'dueling' | 'janken' | 'queue' | 'online';
    connections: number;
  }>;
  duels: Array<{
    id: number;
    mode: string;
    turn: number;
    phase: string;
    activePlayerId: number;
    startedAt?: string;
    players: Array<{
      id: number;
      username: string;
      connected: boolean;
      lifePoints: number;
    }>;
  }>;
}

export interface AdminAnalyticsResponse {
  generatedAt: string;
  days: number;
  players: { total: number; newUsers: number };
  activity: { dau: number; wau: number; mau: number; periodActive: number };
  retention: { cohort: number; returnedD1: number; returnedD7: number };
  duels: {
    started: number;
    finished: number;
    rankedFinished: number;
    abandoned: number;
    avgMinutes: number | null;
  };
  results: { draws: number };
  duelTrend: Array<{ day: string; started: number; finished: number }>;
  sales: Array<{ actionType: string; orders: number; gold: number; diamonds: number }>;
  payments: {
    orders: number;
    approved: number;
    credited: number;
    reviewRequired: number;
    creditedCents: number;
  };
  errors: {
    total5xx: number;
    total4xx: number;
    startedAt: string;
    lastErrorAt: string | null;
    groups: Array<{ category: string; route: string; count: number }>;
  };
  methodology?: Record<string, string>;
}
