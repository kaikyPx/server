import { BanlistBadge } from '@/components/shared/banlist/BanlistBadge';
import { useBanlistRules } from '@/components/shared/banlist/useBanlistRules';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { GAME_ICONS } from '@/lib/gameIcons';
import {
  LevelStarsBadge,
  SHOP_CARD_ICONS,
  SHOP_CONFIRMING_ANIMATED,
  ShopActionButton,
  ShopInlineIcon,
  getAttributeIcon,
  getCardTypeIcon,
} from '@/features/shop/components/shopIcons';
import type {
  CosmeticItem,
  ShopPack,
  ShopStructure,
} from '@/features/shop/services/shop.service';
import { useCardNames } from '@/components/shared/card-names/useCardNames';


const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
};

const COSMETIC_CATEGORY_LABELS: Record<string, string> = {
  deckbox: 'Deckbox',
  sleeve: 'Sleeves',
  playmat: 'Playmats',
  color: 'Cores de Nicknames',
  frame: 'Molduras',
};

export function StructureCardsModal({
  structure,
  onClose,
}: {
  structure: ShopStructure | null;
  onClose: () => void;
}) {
  const cardNames = useCardNames();
  const banlistMap = useBanlistRules(Boolean(structure));
  useEffect(() => {
    if (!structure) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [structure, onClose]);

  if (!structure) return null;
  const cards = Array.isArray(structure.cards) ? structure.cards : [];
  const totalCopies = cards.reduce((sum, c) => sum + Number(c.quantity || 1), 0);

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Cartas de ${structure.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-pack-modal-card md-pack-modal-card--structure">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-pack-modal-header md-pack-modal-header--compact">
          <div className="md-pack-modal-header-copy">
            <span className="md-pack-modal-eyebrow">DECK ESTRUTURAL · {totalCopies} CARTAS</span>
            <h3 className="md-buy-modal-title">{structure.name}</h3>
            {structure.description ? (
              <p className="md-pack-modal-desc">{structure.description}</p>
            ) : null}
          </div>
        </div>

        <div className="md-pack-modal-body">
          {!cards.length ? (
            <p className="md-pack-modal-empty">Lista de cartas indisponível no momento.</p>
          ) : (
            <div className="md-pack-cards-grid">
              {cards.map((c, idx) => {
                const rKey = String(c.rarity || 'common').toLowerCase();
                return (
                  <article
                    key={`${c.cardId ?? c.id ?? idx}-${c.deckSection ?? 'main'}`}
                    className="md-pack-card-tile"
                  >
                    <div className="md-pack-card-art">
                      {c.imageUrl ? (
                        <img
                          src={c.imageUrl}
                          alt={cardNames.name(c)}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="md-pack-card-no-art">✧</span>
                      )}
                      <BanlistBadge status={banlistMap.get(Number(c.cardId ?? c.id))?.status} corner="bottom-right" />
                      <span className="md-pack-card-qty-badge">×{Number(c.quantity || 1)}</span>
                      {c.rarity ? (
                        <span
                          className={`md-pack-card-rarity-badge rarity-${rKey.replace(/\s+/g, '-')}`}
                        >
                          {RARITY_LABELS[rKey] || c.rarity}
                        </span>
                      ) : null}
                    </div>
                    <strong className="md-pack-card-name" title={cardNames.name(c)}>
                      {cardNames.name(c)}
                    </strong>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export function CosmeticPreviewDialog({
  item,
  owned,
  equipped,
  isPending,
  onBuy,
  onEquip,
  onUnequip,
  onClose,
}: {
  item: CosmeticItem | null;
  owned: boolean;
  equipped: boolean;
  isPending: boolean;
  onBuy: (key: string, currency: 'coins' | 'diamonds') => void;
  onEquip: (key: string) => void;
  onUnequip: (type: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  const itemCoins = Number(item?.priceCoins ?? item?.price ?? 0);
  const itemDiamonds = Number(item?.priceDiamonds ?? 0);
  const descByType: Record<string, string> = {
    deckbox: 'Personalização visual da caixa do seu deck.',
    sleeve: 'Personalização do verso das cartas.',
    playmat: 'Arte do campo durante o duelo.',
    color: 'Cor aplicada ao nickname do duelista.',
    frame: 'Moldura para seu perfil e avatar.',
  };

  return (
    <dialog
      ref={dialogRef}
      id="md-cosmetics-preview-dialog"
      className="md-cosmetics-preview-dialog"
      aria-labelledby="md-cosmetics-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <button
        type="button"
        id="md-cosmetics-preview-close"
        className="md-cosmetics-dialog-close"
        aria-label="Fechar pré-visualização"
        onClick={onClose}
      >
        ×
      </button>
      {item ? (
        <div id="md-cosmetics-preview-content">
          <div className={`md-cosmetics-preview-art md-preview-${item.key}`}>
            {item.imageUrl ? (
              <img src={item.imageUrl} alt={`Prévia: ${item.name}`} />
            ) : (
              <div className="md-cosmetics-color-sample">Aa</div>
            )}
          </div>
          <div className="md-cosmetics-preview-meta">
            <small>
              {(COSMETIC_CATEGORY_LABELS[item.type] || 'Cosmético').toUpperCase()}
              {item.exclusive ? ' · EDIÇÃO EXCLUSIVA' : ''}
            </small>
            <h3 id="md-cosmetics-preview-title">{item.name}</h3>
            <p>{descByType[item.type] || 'Cosmético do duelista.'}</p>
            <p className="md-cosmetics-preview-status">
              {equipped
                ? '✓ Item equipado'
                : owned
                  ? '✓ Item adquirido'
                  : item.exclusive
                    ? '✦ Edição exclusiva'
                    : 'Disponível no catálogo'}
            </p>
            <div className="md-cosmetics-preview-actions">
              {owned ? (
                equipped ? (
                  <ShopActionButton
                    variant="desequipar"
                    loading={isPending}
                    onClick={() => onUnequip(item.type)}
                  />
                ) : (
                  <ShopActionButton
                    variant="equipar"
                    loading={isPending}
                    onClick={() => onEquip(item.key)}
                  />
                )
              ) : item.active !== false ? (
                <>
                  {itemCoins > 0 ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={isPending}
                      onClick={() => onBuy(item.key, 'coins')}
                    >
                      {isPending
                        ? 'Confirmando…'
                        : `Comprar · ${itemCoins.toLocaleString('pt-BR')} Ouro`}
                    </button>
                  ) : null}
                  {itemDiamonds > 0 ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={isPending}
                      onClick={() => onBuy(item.key, 'diamonds')}
                    >
                      {isPending
                        ? 'Confirmando…'
                        : `Comprar · ${itemDiamonds.toLocaleString('pt-BR')} Diamantes`}
                    </button>
                  ) : null}
                </>
              ) : (
                <span>Item indisponível para compra</span>
              )}
              <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

export function PackDetailsModal({
  pack,
  walletCoins,
  walletTournamentChips,
  isPending,
  onBuy,
  onClose,
}: {
  pack: ShopPack | null;
  walletCoins: number;
  walletTournamentChips: number;
  isPending: boolean;
  onBuy: (pack: ShopPack, quantity: 1 | 10) => void;
  onClose: () => void;
}) {
  const cardNames = useCardNames();
  const banlistMap = useBanlistRules(Boolean(pack));
  const [selectedRarity, setSelectedRarity] = useState<string>('all');
  const [inspectedCard, setInspectedCard] = useState<
    (NonNullable<ShopPack['rarityGroups']> extends Array<infer G>
      ? G extends { cards: Array<infer C> }
        ? C
        : never
      : never) | null
  >(null);

  useEffect(() => {
    if (pack) {
      setSelectedRarity('all');
      setInspectedCard(null);
    }
  }, [pack?.id]);

  useEffect(() => {
    if (!pack) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectedCard) setInspectedCard(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pack, inspectedCard, onClose]);

  if (!pack) return null;

  const isChips = pack.priceCurrency === 'tournament_chips';
  const currencyLabel = isChips ? 'Chips' : 'Ouro';
  const currencyIcon = isChips ? GAME_ICONS.chips : GAME_ICONS.ouro;
  const unitPrice = Math.max(
    0,
    Number(isChips ? pack.priceTournamentChips : pack.priceCoins) || 0,
  );
  const funds = isChips ? walletTournamentChips : walletCoins;
  const canBuyOne = !isPending && unitPrice > 0 && funds >= unitPrice;
  const canBuyTen = !isPending && unitPrice > 0 && funds >= unitPrice * 10;
  const groups = Array.isArray(pack.rarityGroups) ? pack.rarityGroups : [];
  const totalCardsInGroups = groups.reduce((acc, g) => acc + (g.cards?.length ?? g.count ?? 0), 0);
  const possibleCount = Number(pack.possibleCardCount ?? pack.uniqueCards ?? totalCardsInGroups);
  const visibleGroups =
    selectedRarity === 'all'
      ? groups
      : groups.filter((g) => String(g.rarity || '').toLowerCase() === selectedRarity);

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Cartas do booster ${pack.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-pack-modal-card">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-pack-modal-header">
          <div className="md-pack-modal-cover">
            {pack.coverImage ? (
              <img
                src={pack.coverImage}
                alt={`Capa do booster ${pack.name}`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="md-pack-modal-cover-fallback">𓂀</span>
            )}
          </div>

          <div className="md-pack-modal-header-copy">
            <span className="md-pack-modal-eyebrow">
              {isChips ? 'EDIÇÃO DE TORNEIO' : 'BOOSTER CLÁSSICO'} · {pack.cardsPerPack} CARTAS/PACK
              {possibleCount > 0 ? ` · ${possibleCount} CARTAS NO POOL` : ''}
            </span>
            <h3 className="md-buy-modal-title">{pack.name}</h3>
            {pack.description ? <p className="md-pack-modal-desc">{pack.description}</p> : null}

            <div className="md-pack-modal-cta-row">
              <button
                type="button"
                className="md-buy-currency-btn md-buy-currency-btn--gold md-pack-modal-cta"
                disabled={!canBuyOne}
                onClick={() => {
                  onClose();
                  onBuy(pack, 1);
                }}
              >
                <img className="md-buy-currency-icon" src={currencyIcon} alt="" aria-hidden="true" />
                <span className="md-buy-currency-copy">
                  <small>
                    Comprar 1{!canBuyOne ? ` · ${currencyLabel} insuficiente` : ''}
                  </small>
                  <strong>{unitPrice.toLocaleString('pt-BR')}</strong>
                </span>
              </button>

              <button
                type="button"
                className="md-buy-currency-btn md-buy-currency-btn--gold-multi md-pack-modal-cta"
                disabled={!canBuyTen}
                onClick={() => {
                  onClose();
                  onBuy(pack, 10);
                }}
              >
                <img className="md-buy-currency-icon" src={currencyIcon} alt="" aria-hidden="true" />
                <span className="md-buy-currency-copy">
                  <small>
                    Comprar 10{!canBuyTen ? ` · ${currencyLabel} insuficiente` : ''}
                  </small>
                  <strong>{(unitPrice * 10).toLocaleString('pt-BR')}</strong>
                </span>
              </button>

              <span className="md-pack-modal-wallet">
                <span>Saldo:</span>
                <img src={currencyIcon} alt="" aria-hidden="true" />
                <strong>{funds.toLocaleString('pt-BR')}</strong>
              </span>
            </div>
          </div>
        </div>

        {groups.length > 1 ? (
          <div className="md-pack-rarity-tabs" role="tablist" aria-label="Filtrar por raridade">
            <button
              type="button"
              role="tab"
              aria-selected={selectedRarity === 'all'}
              className={`md-pack-rarity-tab${selectedRarity === 'all' ? ' is-active' : ''}`}
              onClick={() => setSelectedRarity('all')}
            >
              Todas <span>({totalCardsInGroups})</span>
            </button>
            {groups.map((group) => {
              const rKey = String(group.rarity || 'common').toLowerCase();
              const isActive = selectedRarity === rKey;
              return (
                <button
                  key={group.rarity}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`md-pack-rarity-tab rarity-${rKey.replace(/\s+/g, '-')}${isActive ? ' is-active' : ''}`}
                  onClick={() => setSelectedRarity(rKey)}
                >
                  {RARITY_LABELS[rKey] || group.rarity}{' '}
                  <span>({group.cards?.length ?? group.count})</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="md-pack-modal-body">
          {visibleGroups.length > 0 ? (
            <div className="md-pack-groups-stack">
              {visibleGroups.map((group) => {
                const rKey = String(group.rarity || 'common').toLowerCase();
                return (
                  <section key={group.rarity} className="md-pack-rarity-section">
                    <div className="md-pack-rarity-heading">
                      <span className={`rarity-badge rarity-${rKey.replace(/\s+/g, '-')}`}>
                        {RARITY_LABELS[rKey] || group.rarity}
                      </span>
                      <small>{group.count} carta(s)</small>
                    </div>
                    <div className="md-pack-cards-grid">
                      {group.cards.map((c) => {
                        const lowerT = String(c.type || '').toLowerCase();
                        const isSpell = lowerT.includes('spell') || lowerT.includes('magia');
                        const isTrap = lowerT.includes('trap') || lowerT.includes('armadilha');
                        const icon = isSpell
                          ? SHOP_CARD_ICONS.spell
                          : isTrap
                            ? SHOP_CARD_ICONS.trap
                            : getAttributeIcon(c.attribute);
                        return (
                          <button
                            key={`${group.rarity}-${c.id}`}
                            type="button"
                            className="md-pack-card-tile"
                            onClick={() => setInspectedCard(c)}
                          >
                            <div className="md-pack-card-art">
                              {c.imageUrl ? (
                                <img
                                  src={c.imageUrl}
                                  alt={cardNames.name(c)}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <span className="md-pack-card-no-art">✧</span>
                              )}
                              <BanlistBadge status={banlistMap.get(c.id)?.status} corner="bottom-right" />
                              <span
                                className={`md-pack-card-rarity-badge rarity-${rKey.replace(/\s+/g, '-')}`}
                              >
                                {RARITY_LABELS[rKey] || c.rarity}
                              </span>
                            </div>
                            <strong className="md-pack-card-name" title={cardNames.name(c)}>
                              {icon ? <ShopInlineIcon src={icon} /> : null}
                              <span>{cardNames.name(c)}</span>
                            </strong>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="md-pack-modal-empty">Lista de cartas indisponível no momento.</p>
          )}
        </div>

        {inspectedCard ? (
          <div
            className="md-pack-zoom-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setInspectedCard(null);
            }}
          >
            <div className="md-pack-zoom-card">
              <button
                type="button"
                className="md-buy-modal-close"
                aria-label="Fechar detalhes da carta"
                onClick={() => setInspectedCard(null)}
              >
                <X size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
              <div className="md-pack-zoom-grid">
                <div className="md-pack-zoom-art">
                  {inspectedCard.imageUrl ? (
                    <img
                      src={inspectedCard.imageUrl}
                      alt={cardNames.name(inspectedCard)}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="md-pack-card-no-art">✧</span>
                  )}
                  <BanlistBadge status={banlistMap.get(inspectedCard.id)?.status} corner="top-right" />
                </div>
                <div className="md-pack-zoom-info">
                  <span
                    className={`rarity-badge rarity-${String(inspectedCard.rarity || 'common').toLowerCase().replace(/\s+/g, '-')}`}
                  >
                    {RARITY_LABELS[String(inspectedCard.rarity || 'common').toLowerCase()] ||
                      inspectedCard.rarity}
                  </span>
                  <h4>{cardNames.name(inspectedCard)}</h4>
                  <div className="md-buy-modal-tags">
                    {inspectedCard.attribute ? (
                      <span className="md-buy-tag md-buy-tag--attr">
                        {getAttributeIcon(inspectedCard.attribute) ? (
                          <ShopInlineIcon src={getAttributeIcon(inspectedCard.attribute)!} />
                        ) : null}
                        <span>{inspectedCard.attribute}</span>
                      </span>
                    ) : null}
                    {inspectedCard.level != null && Number(inspectedCard.level) > 0 ? (
                      <span className="md-buy-tag md-buy-tag--level">
                        <LevelStarsBadge level={Number(inspectedCard.level)} />
                      </span>
                    ) : null}
                    {inspectedCard.type ? (
                      <span className="md-buy-tag">
                        {getCardTypeIcon(inspectedCard.type) ? (
                          <ShopInlineIcon src={getCardTypeIcon(inspectedCard.type)!} />
                        ) : null}
                        <span>{inspectedCard.type}</span>
                      </span>
                    ) : null}
                  </div>
                  {inspectedCard.atk != null || inspectedCard.def != null ? (
                    <div className="md-buy-modal-stats">
                      <div className="md-buy-stat-box">
                        <small>ATK</small>
                        <strong>{inspectedCard.atk ?? '—'}</strong>
                      </div>
                      <div className="md-buy-stat-box">
                        <small>DEF</small>
                        <strong>{inspectedCard.def ?? '—'}</strong>
                      </div>
                    </div>
                  ) : null}
                  {cardNames.description(inspectedCard) ? (
                    <div className="md-buy-modal-desc">
                      <p>{cardNames.description(inspectedCard)}</p>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export function BuyCosmeticModal({
  item,
  artUrl,
  owned,
  equipped,
  walletCoins,
  walletDiamonds,
  isPending,
  onBuy,
  onEquip,
  onUnequip,
  onClose,
}: {
  item: CosmeticItem | null;
  artUrl: string;
  owned: boolean;
  equipped: boolean;
  walletCoins: number;
  walletDiamonds: number;
  isPending: boolean;
  onBuy: (key: string, currency: 'coins' | 'diamonds') => void;
  onEquip: (key: string) => void;
  onUnequip: (type: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const itemCoins = Number(item.priceCoins ?? item.price ?? 0);
  const itemDiamonds = Number(item.priceDiamonds ?? 0);
  const canGold = !isPending && itemCoins > 0 && walletCoins >= itemCoins;
  const canDiamonds = !isPending && itemDiamonds > 0 && walletDiamonds >= itemDiamonds;
  const descByType: Record<string, string> = {
    deckbox: 'Personalização visual da caixa do seu deck no Deck Lab e nos menus.',
    sleeve: 'Personalização exclusiva para o verso das suas cartas na arena.',
    playmat: 'Arte personalizada para o campo de duelo durante suas partidas.',
    color: 'Cor especial aplicada ao seu nickname no chat, ranking e arena.',
    frame: 'Moldura exclusiva aplicada ao seu perfil e avatar de duelista.',
  };
  const showBothCurrencies = itemCoins > 0 && itemDiamonds > 0;

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-cosmetic-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-buy-modal-card">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-buy-modal-grid">
          <div className="md-buy-modal-art-stage">
            <div className={`md-cosmetic-modal-preview md-preview-${item.key}`}>
              {artUrl ? (
                <img src={artUrl} alt={item.name} />
              ) : (
                <span className="md-cosmetic-modal-symbol" aria-hidden="true">
                  {item.type === 'color' ? 'Aa' : '✧'}
                </span>
              )}
            </div>
          </div>

          <h3 id="md-cosmetic-modal-title" className="md-buy-modal-title">
            {item.name}
          </h3>

          <div className="md-buy-modal-meta">
            <div className="md-buy-modal-tags">
              <span className="md-buy-tag md-buy-tag--attr">
                {COSMETIC_CATEGORY_LABELS[item.type] || 'Cosmético'}
              </span>
              {item.exclusive ? (
                <span className="md-buy-tag md-buy-tag--level">✦ Exclusivo</span>
              ) : null}
              {equipped ? (
                <span className="md-buy-tag md-buy-tag--spell">✓ Equipado</span>
              ) : owned ? (
                <span className="md-buy-tag md-buy-tag--owned">✓ Adquirido</span>
              ) : null}
            </div>
          </div>

          <div className="md-buy-modal-body">
            <div className="md-buy-modal-desc">
              <p>{descByType[item.type] || 'Item cosmético exclusivo do duelista.'}</p>
            </div>

            {owned ? (
              <div className="md-modal-img-btn-row">
                {equipped ? (
                  <ShopActionButton
                    variant="desequipar"
                    loading={isPending}
                    ariaLabel={`Desequipar ${item.name}`}
                    onClick={() => onUnequip(item.type)}
                  />
                ) : (
                  <ShopActionButton
                    variant="equipar"
                    loading={isPending}
                    ariaLabel={`Equipar ${item.name}`}
                    onClick={() => onEquip(item.key)}
                  />
                )}
                <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
              </div>
            ) : item.active !== false && (itemCoins > 0 || itemDiamonds > 0) ? (
              <>
                <div
                  className={`md-buy-modal-actions${showBothCurrencies ? '' : ' md-buy-modal-actions--single'}`}
                >
                  {itemCoins > 0 ? (
                    <button
                      type="button"
                      className="md-buy-currency-btn md-buy-currency-btn--gold"
                      disabled={!canGold}
                      onClick={() => onBuy(item.key, 'coins')}
                    >
                      {isPending ? (
                        <img
                          className="md-buy-currency-confirming"
                          src={SHOP_CONFIRMING_ANIMATED}
                          alt="Confirmando"
                          decoding="async"
                        />
                      ) : (
                        <>
                          <img
                            className="md-buy-currency-icon"
                            src={GAME_ICONS.ouro}
                            alt=""
                            aria-hidden="true"
                          />
                          <span className="md-buy-currency-copy">
                            <small>
                              {walletCoins < itemCoins ? 'Ouro insuficiente' : 'Comprar com Ouro'}
                            </small>
                            <strong>{itemCoins.toLocaleString('pt-BR')}</strong>
                          </span>
                        </>
                      )}
                    </button>
                  ) : null}

                  {itemDiamonds > 0 ? (
                    <button
                      type="button"
                      className="md-buy-currency-btn md-buy-currency-btn--diamond"
                      disabled={!canDiamonds}
                      onClick={() => onBuy(item.key, 'diamonds')}
                    >
                      {isPending ? (
                        <img
                          className="md-buy-currency-confirming"
                          src={SHOP_CONFIRMING_ANIMATED}
                          alt="Confirmando"
                          decoding="async"
                        />
                      ) : (
                        <>
                          <img
                            className="md-buy-currency-icon"
                            src={GAME_ICONS.diamantes}
                            alt=""
                            aria-hidden="true"
                          />
                          <span className="md-buy-currency-copy">
                            <small>
                              {walletDiamonds < itemDiamonds
                                ? 'Diamantes insuficientes'
                                : 'Comprar com Diamantes'}
                            </small>
                            <strong>{itemDiamonds.toLocaleString('pt-BR')}</strong>
                          </span>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
                <div className="md-modal-img-btn-row">
                  <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
                </div>
              </>
            ) : (
              <p className="text-sm opacity-75 m-0">Este item é exclusivo ou está fora de venda.</p>
            )}

            <div className="md-buy-modal-wallet-bar">
              <span>Seu saldo:</span>
              <span className="md-buy-wallet-chip">
                <img src={GAME_ICONS.ouro} alt="" aria-hidden="true" />
                <strong>{walletCoins.toLocaleString('pt-BR')}</strong>
              </span>
              <span className="md-buy-wallet-chip">
                <img src={GAME_ICONS.diamantes} alt="" aria-hidden="true" />
                <strong>{walletDiamonds.toLocaleString('pt-BR')}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export function ConfirmPackBuyModal({
  pack,
  walletCoins,
  walletTournamentChips,
  isPending,
  onConfirm,
  onClose,
}: {
  pack: ShopPack | null;
  walletCoins: number;
  walletTournamentChips: number;
  isPending: boolean;
  onConfirm: (pack: ShopPack, quantity: 1 | 10) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!pack) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pack, onClose]);

  if (!pack) return null;

  const isChips = pack.priceCurrency === 'tournament_chips';
  const currencyIcon = isChips ? GAME_ICONS.chips : GAME_ICONS.ouro;
  const currencyLabel = isChips ? 'Chips' : 'Ouro';
  const unitPrice = Math.max(
    0,
    Number(isChips ? pack.priceTournamentChips : pack.priceCoins) || 0,
  );
  const funds = isChips ? walletTournamentChips : walletCoins;
  const canOne = !isPending && unitPrice > 0 && funds >= unitPrice;
  const canTen = !isPending && unitPrice > 0 && funds >= unitPrice * 10;

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-pack-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-buy-modal-card">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-buy-modal-grid">
          <div className="md-buy-modal-art-stage">
            {pack.coverImage ? (
              <img
                className="md-buy-modal-art-img"
                src={pack.coverImage}
                alt={pack.name}
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="md-buy-modal-no-art">𓂀</span>
            )}
          </div>

          <h3 id="md-pack-confirm-title" className="md-buy-modal-title">
            {pack.name}
          </h3>

          <div className="md-buy-modal-meta">
            <div className="md-buy-modal-tags">
              <span className="md-buy-tag md-buy-tag--attr">
                {isChips ? 'Edição de Torneio' : 'Booster Clássico'}
              </span>
              <span className="md-buy-tag">
                {Number(pack.cardsPerPack || 0).toLocaleString('pt-BR')} cartas/pack
              </span>
            </div>
          </div>

          <div className="md-buy-modal-body">
            {pack.description ? (
              <div className="md-buy-modal-desc">
                <p>{pack.description}</p>
              </div>
            ) : null}

            <div className="md-buy-modal-actions">
              <button
                type="button"
                className="md-buy-currency-btn md-buy-currency-btn--gold"
                disabled={!canOne}
                onClick={() => onConfirm(pack, 1)}
              >
                {isPending ? (
                  <img
                    className="md-buy-currency-confirming"
                    src={SHOP_CONFIRMING_ANIMATED}
                    alt="Confirmando"
                    decoding="async"
                  />
                ) : (
                  <>
                    <img
                      className="md-buy-currency-icon"
                      src={currencyIcon}
                      alt=""
                      aria-hidden="true"
                    />
                    <span className="md-buy-currency-copy">
                      <small>
                        Comprar 1{!canOne ? ` · ${currencyLabel} insuficiente` : ''}
                      </small>
                      <strong>{unitPrice.toLocaleString('pt-BR')}</strong>
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="md-buy-currency-btn md-buy-currency-btn--gold-multi"
                disabled={!canTen}
                onClick={() => onConfirm(pack, 10)}
              >
                {isPending ? (
                  <img
                    className="md-buy-currency-confirming"
                    src={SHOP_CONFIRMING_ANIMATED}
                    alt="Confirmando"
                    decoding="async"
                  />
                ) : (
                  <>
                    <img
                      className="md-buy-currency-icon"
                      src={currencyIcon}
                      alt=""
                      aria-hidden="true"
                    />
                    <span className="md-buy-currency-copy">
                      <small>
                        Comprar 10{!canTen ? ` · ${currencyLabel} insuficiente` : ''}
                      </small>
                      <strong>{(unitPrice * 10).toLocaleString('pt-BR')}</strong>
                    </span>
                  </>
                )}
              </button>
            </div>

            <div className="md-modal-img-btn-row">
              <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
            </div>

            <div className="md-buy-modal-wallet-bar">
              <span>Seu saldo:</span>
              <span className="md-buy-wallet-chip">
                <img src={currencyIcon} alt="" aria-hidden="true" />
                <strong>{funds.toLocaleString('pt-BR')}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export function ConfirmStructureBuyModal({
  structure,
  coverArt,
  walletCoins,
  isPending,
  onConfirm,
  onClose,
}: {
  structure: ShopStructure | null;
  coverArt: string | null;
  walletCoins: number;
  isPending: boolean;
  onConfirm: (slug: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!structure) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [structure, onClose]);

  if (!structure) return null;

  const price = Math.max(0, Number(structure.priceCoins || 0));
  const available = structure.available !== false;
  const enough = walletCoins >= price;
  const canBuy = !isPending && available && enough;
  const cardCount = Math.max(1, Number(structure.cardCount || structure.availableCards || 40));

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-structure-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-buy-modal-card">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-buy-modal-grid">
          <div className="md-buy-modal-art-stage">
            {coverArt ? (
              <img className="md-buy-modal-art-img" src={coverArt} alt={structure.name} />
            ) : (
              <span className="md-buy-modal-no-art">{structure.emblem || '♜'}</span>
            )}
          </div>

          <h3 id="md-structure-confirm-title" className="md-buy-modal-title">
            {structure.name}
          </h3>

          <div className="md-buy-modal-meta">
            <div className="md-buy-modal-tags">
              <span className="md-buy-tag md-buy-tag--attr">Deck Estrutural</span>
              <span className="md-buy-tag">{cardCount} cartas</span>
            </div>
          </div>

          <div className="md-buy-modal-body">
            {structure.description ? (
              <div className="md-buy-modal-desc">
                <p>{structure.description}</p>
              </div>
            ) : null}

            <div className="md-modal-price-banner">
              <span>
                {!available ? (
                  <span className="is-insufficient">Indisponível no momento</span>
                ) : !enough ? (
                  <span className="is-insufficient">Ouro insuficiente</span>
                ) : (
                  'Valor do deck estrutural:'
                )}
              </span>
              <strong className="md-price-inline">
                <img className="md-price-icon" src={GAME_ICONS.ouro} alt="" aria-hidden="true" />
                <span>{price.toLocaleString('pt-BR')}</span>
              </strong>
            </div>

            <div className="md-modal-img-btn-row">
              <ShopActionButton
                variant="comprar"
                loading={isPending}
                disabled={!canBuy}
                ariaLabel={`Confirmar compra de ${structure.name}`}
                onClick={() => onConfirm(structure.slug)}
              />
              <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
            </div>

            <div className="md-buy-modal-wallet-bar">
              <span>Seu saldo:</span>
              <span className="md-buy-wallet-chip">
                <img src={GAME_ICONS.ouro} alt="" aria-hidden="true" />
                <strong>{walletCoins.toLocaleString('pt-BR')}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export function ConfirmRenameModal({
  open,
  newName,
  priceDiamonds,
  walletDiamonds,
  isPending,
  onConfirm,
  onClose,
}: {
  open: boolean;
  newName: string;
  priceDiamonds: number;
  walletDiamonds: number;
  isPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const canBuy = !isPending && walletDiamonds >= priceDiamonds;

  const modalNode = (
    <div
      className="md-buy-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-rename-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="md-buy-modal-card md-buy-modal-card--compact">
        <button
          type="button"
          className="md-buy-modal-close"
          aria-label="Fechar modal"
          onClick={onClose}
        >
          <X size={19} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="md-confirm-simple-body">
          <h3 id="md-rename-confirm-title" className="md-buy-modal-title">
            Confirmar troca de nickname
          </h3>
          <p className="md-confirm-simple-text">
            Seu nome de duelista será alterado para <strong>{newName}</strong>.
          </p>

          <div className="md-modal-price-banner">
            <span>
              {canBuy ? (
                'Custo da alteração:'
              ) : (
                <span className="is-insufficient">Diamantes insuficientes</span>
              )}
            </span>
            <strong className="md-price-inline">
              <img
                className="md-price-icon"
                src={GAME_ICONS.diamantes}
                alt=""
                aria-hidden="true"
              />
              <span>{priceDiamonds.toLocaleString('pt-BR')}</span>
            </strong>
          </div>

          <div className="md-modal-img-btn-row">
            <ShopActionButton
              variant="ativar"
              loading={isPending}
              disabled={!canBuy}
              ariaLabel="Confirmar troca de nickname"
              onClick={onConfirm}
            />
            <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
          </div>

          <div className="md-buy-modal-wallet-bar">
            <span>Seu saldo:</span>
            <span className="md-buy-wallet-chip">
              <img src={GAME_ICONS.diamantes} alt="" aria-hidden="true" />
              <strong>{walletDiamonds.toLocaleString('pt-BR')}</strong>
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

export { BuySingleCardModal } from '@/features/shop/components/card-trade/BuySingleCardModal';
export { SellSingleCardModal } from '@/features/shop/components/card-trade/SellSingleCardModal';
