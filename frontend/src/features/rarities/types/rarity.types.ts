export type CardRarity = 'common' | 'rare' | 'super rare' | 'ultra rare' | 'secret rare';

export interface RarityCardItem {
  id: number;
  name: string;
  imageUrl: string | null;
  type: string | null;
  rarity: CardRarity;
  defaultRarity: CardRarity;
  customized: boolean;
}

export interface RarityCardsResponse {
  data: RarityCardItem[];
  page: number;
  limit: number;
  total: number;
  rarities: CardRarity[];
}

export const RARITY_OPTIONS: Array<{ value: CardRarity; label: string; badgeClass: string }> = [
  {
    value: 'common',
    label: 'Comum',
    badgeClass: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
  },
  {
    value: 'rare',
    label: 'Rara',
    badgeClass: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
  },
  {
    value: 'super rare',
    label: 'Super Rara',
    badgeClass: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  },
  {
    value: 'ultra rare',
    label: 'Ultra Rara',
    badgeClass: 'border-gold/55 bg-gold/20 text-gold-bright',
  },
  {
    value: 'secret rare',
    label: 'Secreta',
    badgeClass: 'border-fuchsia-400/55 bg-fuchsia-500/20 text-fuchsia-200',
  },
];

export const RARITY_LABEL_MAP: Record<CardRarity, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super Rara',
  'ultra rare': 'Ultra Rara',
  'secret rare': 'Secreta',
};

export const RARITY_BADGE_MAP: Record<CardRarity, string> = {
  common: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
  rare: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
  'super rare': 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  'ultra rare': 'border-gold/55 bg-gold/20 text-gold-bright',
  'secret rare': 'border-fuchsia-400/55 bg-fuchsia-500/20 text-fuchsia-200',
};
