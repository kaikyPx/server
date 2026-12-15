import type { ShopFilterOption } from '@/features/shop/components/ShopFilterSelect';
import {
  LevelStarsBadge,
  SHOP_CARD_ICONS,
  ShopInlineIcon,
} from '@/features/shop/components/shopIcons';

/** Valores dos filtros de cartas (mesmos parâmetros aceitos por GET /api/shop/catalog). */
export interface CardFilterValues {
  type: string;
  attribute: string;
  race: string;
  level: string;
  sort: string;
}

export const DEFAULT_CARD_FILTERS: CardFilterValues = {
  type: 'all',
  attribute: 'all',
  race: 'all',
  level: 'all',
  sort: 'name',
};

const iconOption = (value: string, label: string, icon: string): ShopFilterOption => ({
  value,
  label,
  renderContent: () => (
    <>
      <ShopInlineIcon src={icon} />
      <span>{label}</span>
    </>
  ),
});

export const TYPE_FILTER_OPTIONS: ShopFilterOption[] = [
  iconOption('all', 'Tipo: Todos', SHOP_CARD_ICONS.allTypes),
  iconOption('monster', 'Monstros', SHOP_CARD_ICONS.effectMonster),
  iconOption('normal_monster', 'Normais', SHOP_CARD_ICONS.normalMonster),
  iconOption('effect_monster', 'Efeito', SHOP_CARD_ICONS.effectMonster),
  iconOption('spell', 'Magias', SHOP_CARD_ICONS.spellCards),
  iconOption('trap', 'Armadilhas', SHOP_CARD_ICONS.trapCards),
  iconOption('extra', 'Extra Deck', SHOP_CARD_ICONS.allTypes),
];

export const ATTRIBUTE_FILTER_OPTIONS: ShopFilterOption[] = [
  iconOption('all', 'Atributo: Todos', SHOP_CARD_ICONS.elements),
  ...(['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'] as const).map((attr) =>
    iconOption(attr, attr, SHOP_CARD_ICONS.attributes[attr]),
  ),
];

export const LEVEL_FILTER_OPTIONS: ShopFilterOption[] = [
  iconOption('all', 'Nível: Todos', SHOP_CARD_ICONS.level),
  ...Array.from({ length: 12 }, (_, idx) => {
    const lv = idx + 1;
    return {
      value: String(lv),
      label: `Nível ${lv}`,
      renderContent: () => <LevelStarsBadge level={lv} />,
      renderTrigger: () => <LevelStarsBadge level={lv} compact />,
    };
  }),
];

export const RACE_FILTER_OPTIONS: ShopFilterOption[] = [
  { value: 'all', label: 'Raça: Todas' },
  ...[
    'Dragon',
    'Spellcaster',
    'Warrior',
    'Fiend',
    'Fairy',
    'Beast',
    'Beast-Warrior',
    'Machine',
    'Aqua',
    'Zombie',
    'Reptile',
    'Plant',
    'Dinosaur',
    'Insect',
    'Winged Beast',
    'Pyro',
    'Thunder',
    'Rock',
    'Sea Serpent',
    'Fish',
  ].map((race) => ({ value: race, label: race })),
];

export const SORT_FILTER_OPTIONS: ShopFilterOption[] = [
  { value: 'name', label: 'Ordem: A–Z' },
  { value: 'attack', label: 'Maior ATK' },
  { value: 'attack_asc', label: 'Menor ATK' },
  { value: 'defense', label: 'Maior DEF' },
  { value: 'defense_asc', label: 'Menor DEF' },
  { value: 'price_asc', label: 'Menor preço' },
  { value: 'price_desc', label: 'Maior preço' },
  { value: 'level', label: 'Maior nível' },
  { value: 'level_asc', label: 'Menor nível' },
];
