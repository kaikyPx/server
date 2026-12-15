import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules } from '@/components/shared/banlist/useBanlistRules';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  LevelStarsBadge,
  SHOP_CARD_ICONS,
  ShopInlineIcon,
  getAttributeIcon,
  getCardTypeIcon,
  getSpellTrapSubtypeIcon,
} from '@/features/shop/components/shopIcons';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import type { GameCardItem } from '@/features/collection/services/collection.service';
import './cardTradeModal.css';

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
};

/** Campos comuns entre carta da loja (ShopSingleCard) e carta da coleção (GameCardItem). */
export type TradeCard = Pick<
  GameCardItem,
  'id' | 'name' | 'type' | 'race' | 'attribute' | 'level' | 'atk' | 'def' | 'description'
>;

/**
 * Estrutura comum dos modais de compra e venda de carta avulsa: arte, nome, tags,
 * ATK/DEF e descrição ("NOME - descrição"). O conteúdo de ação entra em `children`.
 *
 * Layout (cardTradeModal.css): desktop com arte à esquerda; mobile vertical com as
 * tags à direita da arte (1 ou 2 colunas); mobile horizontal com a arte maior em cima
 * e as tags abaixo dela.
 */
export function CardTradeModalShell({
  card,
  rarity,
  imageSrc,
  ownedQty,
  titleId,
  onClose,
  children,
}: {
  card: TradeCard;
  rarity: string;
  imageSrc: string | null;
  ownedQty: number;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const cardNames = useCardNames();
  const banlistMap = useBanlistRules();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const tagsRef = useRef<HTMLDivElement | null>(null);

  // Mobile vertical: a arte acompanha a altura da coluna de tags (--trade-tags-h no CSS).
  useEffect(() => {
    const tags = tagsRef.current;
    const grid = gridRef.current;
    if (!tags || !grid || typeof ResizeObserver === 'undefined') return;
    const sync = () => grid.style.setProperty('--trade-tags-h', `${tags.offsetHeight}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(tags);
    return () => observer.disconnect();
  }, [card.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const name = cardNames.name(card);
  const description = cardNames.description(card);
  const rarityKey = String(rarity || 'common').toLowerCase();
  const lowerType = String(card.type || '').toLowerCase();
  const isMonster = lowerType.includes('monster') || lowerType.includes('monstro');
  const isSpell = lowerType.includes('spell') || lowerType.includes('magia');
  const isTrap = lowerType.includes('trap') || lowerType.includes('armadilha');
  const attrIcon = getAttributeIcon(card.attribute);
  const subtypeIcon = isSpell || isTrap ? getSpellTrapSubtypeIcon(card.race) : null;
  const cardTypeIcon = getCardTypeIcon(card.type);

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-buy-modal-card md-trade-modal">
        <button type="button" className="md-buy-modal-close" aria-label="Fechar modal" onClick={onClose}>
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-buy-modal-grid" ref={gridRef}>
          <div className="md-buy-modal-art-stage">
            <span className={`md-buy-modal-rarity rarity-${rarityKey.replace(/\s+/g, '-')}`}>
              {RARITY_LABELS[rarityKey] || rarity}
            </span>
            {imageSrc ? (
              <img className="md-buy-modal-art-img" src={imageSrc} alt={name} referrerPolicy="no-referrer" />
            ) : (
              <span className="md-buy-modal-no-art">✧</span>
            )}
            <BanlistBadge status={banlistMap.get(card.id)?.status} corner="top-right" />
          </div>

          <div className="md-buy-modal-meta">
            <div className="md-buy-modal-tags" ref={tagsRef}>
              {isSpell || isTrap ? (
                <>
                  <span className={`md-buy-tag md-buy-tag--${isSpell ? 'spell' : 'trap'}`}>
                    <ShopInlineIcon src={isSpell ? SHOP_CARD_ICONS.spell : SHOP_CARD_ICONS.trap} />
                    <span>{isSpell ? 'Spell' : 'Trap'}</span>
                  </span>
                  {card.race ? (
                    <span className="md-buy-tag">
                      {subtypeIcon ? <ShopInlineIcon src={subtypeIcon} /> : null}
                      <span>{card.race}</span>
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  {card.attribute ? (
                    <span className="md-buy-tag md-buy-tag--attr">
                      {attrIcon ? <ShopInlineIcon src={attrIcon} /> : null}
                      <span>{card.attribute}</span>
                    </span>
                  ) : null}
                  {card.race ? <span className="md-buy-tag">{card.race}</span> : null}
                  {card.level != null && Number(card.level) > 0 ? (
                    <span className="md-buy-tag md-buy-tag--level">
                      <LevelStarsBadge level={Number(card.level)} />
                    </span>
                  ) : null}
                  {card.type ? (
                    <span className="md-buy-tag">
                      {cardTypeIcon ? <ShopInlineIcon src={cardTypeIcon} /> : null}
                      <span>{card.type}</span>
                    </span>
                  ) : null}
                </>
              )}
              {isMonster && (card.atk != null || card.def != null) ? (
                <>
                  <span className="md-buy-tag md-buy-tag--stat">
                    <small>ATK</small>
                    <strong>{card.atk ?? '—'}</strong>
                  </span>
                  <span className="md-buy-tag md-buy-tag--stat">
                    <small>DEF</small>
                    <strong>{card.def ?? '—'}</strong>
                  </span>
                </>
              ) : null}
              <span className="md-buy-tag md-buy-tag--owned">Na coleção: ×{ownedQty}</span>
            </div>
          </div>

          <div className="md-buy-modal-body">
            {/* O nome da carta só aparece aqui, no início da descrição. */}
            <div className="md-buy-modal-desc">
              <p>
                <strong id={titleId} className="md-trade-desc-name">
                  {name}
                </strong>
                {description ? <> - {description}</> : null}
              </p>
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
