export const SHOP_SECTION_ICONS = {
  featured: '/assets/shop/destaques.webp',
  packs: '/assets/shop/packs.webp',
  structures: '/assets/shop/decks-estruturais.webp',
  singles: '/assets/shop/cartas-avulsas.webp',
  cosmetics: '/assets/shop/cosmeticos.webp',
  sell: '/assets/shop/vender-cartas.webp',
  history: '/assets/shop/historico.webp',
} as const;

export type ShopActionButtonVariant =
  | 'comprar'
  | 'vender'
  | 'equipar'
  | 'desequipar'
  | 'ativar'
  | 'desativar'
  | 'cancelar';

export const SHOP_ACTION_BUTTON_ASSETS: Record<
  ShopActionButtonVariant,
  { normal: string; hover: string; label: string }
> = {
  comprar: {
    normal: '/assets/shop/comprar-normal.webp',
    hover: '/assets/shop/comprar-hover.webp',
    label: 'Comprar',
  },
  vender: {
    normal: '/assets/shop/vender-normal.webp',
    hover: '/assets/shop/vender-hover.webp',
    label: 'Vender',
  },
  equipar: {
    normal: '/assets/shop/equipar-normal.webp',
    hover: '/assets/shop/equipar-hover.webp',
    label: 'Equipar',
  },
  desequipar: {
    normal: '/assets/shop/desequipar-normal.webp',
    hover: '/assets/shop/desequipar-hover.webp',
    label: 'Desequipar',
  },
  ativar: {
    normal: '/assets/shop/ativar-normal.webp',
    hover: '/assets/shop/ativar-hover.webp',
    label: 'Ativar',
  },
  desativar: {
    normal: '/assets/shop/desativar-normal.webp',
    hover: '/assets/shop/desativar-hover.webp',
    label: 'Desativar',
  },
  cancelar: {
    normal: '/assets/shop/cancelar-normal.webp',
    hover: '/assets/shop/cancelar-hover.webp',
    label: 'Cancelar',
  },
};

export const SHOP_CONFIRMING_ANIMATED = '/assets/shop/confirmando-animado.webp';

export function ShopActionButton({
  variant,
  loading = false,
  disabled = false,
  onClick,
  ariaLabel,
  title,
  className = '',
  type = 'button',
}: {
  variant: ShopActionButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  title?: string;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const asset = SHOP_ACTION_BUTTON_ASSETS[variant];
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      className={`md-shop-img-btn md-shop-img-btn--${variant}${loading ? ' is-loading' : ''}${className ? ` ${className}` : ''}`}
      aria-label={ariaLabel || (loading ? 'Confirmando…' : asset.label)}
      title={title || (loading ? 'Confirmando…' : asset.label)}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={onClick}
    >
      {loading ? (
        <img
          className="md-shop-img-btn-loading"
          src={SHOP_CONFIRMING_ANIMATED}
          alt="Confirmando"
          decoding="async"
        />
      ) : (
        <>
          <img
            className="md-shop-img-btn-normal"
            src={asset.normal}
            alt={asset.label}
            decoding="async"
          />
          <img
            className="md-shop-img-btn-hover"
            src={asset.hover}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
        </>
      )}
    </button>
  );
}

export const SHOP_CARD_ICONS = {
  allTypes: '/assets/shop/all_types_cards.webp',
  normalMonster: '/assets/shop/normal_monster.webp',
  effectMonster: '/assets/shop/effect_monster.webp',
  spellCards: '/assets/shop/spell_cards.webp',
  trapCards: '/assets/shop/trap_cards.webp',
  spell: '/assets/shop/spell.webp',
  trap: '/assets/shop/trap.webp',
  elements: '/assets/shop/elements.webp',
  level: '/assets/shop/cards_lv.webp',
  attributes: {
    DARK: '/assets/shop/dark.webp',
    LIGHT: '/assets/shop/light.webp',
    EARTH: '/assets/shop/earth.webp',
    WATER: '/assets/shop/water.webp',
    FIRE: '/assets/shop/fire.webp',
    WIND: '/assets/shop/wind.webp',
    DIVINE: '/assets/shop/divine.webp',
  },
  subtypes: {
    continuous: '/assets/shop/continuous.webp',
    counter: '/assets/shop/counter.webp',
    equip: '/assets/shop/equip.webp',
    field: '/assets/shop/field.webp',
    quick: '/assets/shop/quick.webp',
  },
} as const;

export function getAttributeIcon(attribute?: string | null): string | null {
  const key = String(attribute || '').trim().toUpperCase();
  if (key in SHOP_CARD_ICONS.attributes) {
    return SHOP_CARD_ICONS.attributes[key as keyof typeof SHOP_CARD_ICONS.attributes];
  }
  return null;
}

export function getSpellTrapSubtypeIcon(race?: string | null): string | null {
  const lower = String(race || '').trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('continuous') || lower.includes('contínua') || lower.includes('continua')) {
    return SHOP_CARD_ICONS.subtypes.continuous;
  }
  if (lower.includes('counter') || lower.includes('resposta') || lower.includes('contra')) {
    return SHOP_CARD_ICONS.subtypes.counter;
  }
  if (lower.includes('equip') || lower.includes('equipamento')) {
    return SHOP_CARD_ICONS.subtypes.equip;
  }
  if (lower.includes('field') || lower.includes('campo')) {
    return SHOP_CARD_ICONS.subtypes.field;
  }
  if (lower.includes('quick') || lower.includes('rápida') || lower.includes('rapida')) {
    return SHOP_CARD_ICONS.subtypes.quick;
  }
  return null;
}

export function getCardTypeIcon(type?: string | null): string | null {
  const lower = String(type || '').trim().toLowerCase();
  if (!lower) return null;
  if (lower.includes('spell') || lower.includes('magia')) return SHOP_CARD_ICONS.spell;
  if (lower.includes('trap') || lower.includes('armadilha')) return SHOP_CARD_ICONS.trap;
  if (lower.includes('normal')) return SHOP_CARD_ICONS.normalMonster;
  if (lower.includes('effect') || lower.includes('efeito')) return SHOP_CARD_ICONS.effectMonster;
  if (lower.includes('monster') || lower.includes('monstro')) return SHOP_CARD_ICONS.effectMonster;
  return null;
}

export function ShopInlineIcon({
  src,
  className = '',
}: {
  src: string;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      decoding="async"
      className={`md-shop-inline-icon${className ? ` ${className}` : ''}`}
    />
  );
}

export function LevelStarsBadge({
  level,
  compact = false,
}: {
  level: number;
  compact?: boolean;
}) {
  const safeLevel = Math.max(0, Math.min(12, Math.trunc(Number(level) || 0)));
  if (safeLevel <= 0) return null;

  return (
    <span
      className={`md-level-stars${compact ? ' md-level-stars--compact' : ''}`}
      aria-label={`Nível ${safeLevel}`}
    >
      <span className="md-level-stars-num">{safeLevel}</span>
      <span className="md-level-stars-row" aria-hidden="true">
        {Array.from({ length: safeLevel }, (_, idx) => (
          <img
            key={idx}
            src={SHOP_CARD_ICONS.level}
            alt=""
            decoding="async"
            className="md-level-star-icon"
          />
        ))}
      </span>
    </span>
  );
}
