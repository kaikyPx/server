import { useEffect, useState } from 'react';
import { GAME_ICONS } from '@/lib/gameIcons';
import { ShopActionButton } from '@/features/shop/components/shopIcons';
import { ShopQuantitySelect } from '@/features/shop/components/ShopQuantitySelect';
import { CardTradeModalShell } from '@/features/shop/components/card-trade/CardTradeModalShell';
import { WalletBar } from '@/features/shop/components/card-trade/WalletBar';
import { useSingleCardPrice } from '@/features/shop/hooks/useSingleCardPrice';
import type { ShopSingleCard } from '@/features/shop/services/shop.service';

type Currency = 'gold' | 'diamonds';

export function BuySingleCardModal({
  card,
  ownedCount,
  walletCoins,
  walletDiamonds,
  isPending,
  onBuy,
  onClose,
}: {
  card: ShopSingleCard | null;
  ownedCount: number;
  walletCoins: number;
  walletDiamonds: number;
  isPending: boolean;
  onBuy: (cardId: number, currency: Currency, quantity: number) => void;
  onClose: () => void;
}) {
  const quote = useSingleCardPrice(card?.id, Boolean(card));
  const [qty, setQty] = useState(1);
  const [currency, setCurrency] = useState<Currency | null>(null);
  const [showCurrencyAlert, setShowCurrencyAlert] = useState(false);

  // Cada carta abre com ×1 e sem moeda escolhida.
  useEffect(() => {
    setQty(1);
    setCurrency(null);
    setShowCurrencyAlert(false);
  }, [card?.id]);

  if (!card) return null;

  // A cotação do servidor prevalece sobre o preço da listagem (que pode estar em cache).
  const quoteReady = quote.gold !== null || quote.diamonds !== null;
  const goldUnit = Number(quoteReady ? (quote.gold ?? 0) : card.priceGold || 0);
  const diamondUnit = Number(quoteReady ? (quote.diamonds ?? 0) : card.priceDiamonds || 0);
  // Uma única requisição com `quantity`: o servidor cobra preço unitário × quantidade.
  const totals: Record<Currency, number> = { gold: goldUnit * qty, diamonds: diamondUnit * qty };
  const affordable: Record<Currency, boolean> = {
    gold: goldUnit > 0 && walletCoins >= totals.gold,
    diamonds: diamondUnit > 0 && walletDiamonds >= totals.diamonds,
  };
  const saleBlocked = Boolean(quote.error);
  const priceUnavailable = saleBlocked || quote.isLoading;

  // Trocar a quantidade pode deixar a moeda escolhida sem saldo: desmarca.
  const selected = currency && affordable[currency] ? currency : null;

  const handleBuy = () => {
    if (!selected) {
      setShowCurrencyAlert(true);
      return;
    }
    onBuy(card.id, selected, qty);
  };

  const currencyOption = (value: Currency, icon: string, label: string) => {
    const insufficient = !affordable[value];
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected === value}
        aria-label={`${label}: ${totals[value].toLocaleString('pt-BR')}${insufficient ? ' (saldo insuficiente)' : ''}`}
        title={insufficient ? `${label} insuficiente` : `Pagar com ${label}`}
        className={`md-buy-currency-btn md-buy-currency-btn--${value === 'gold' ? 'gold' : 'diamond'}${selected === value ? ' is-selected' : ''}`}
        disabled={isPending || priceUnavailable || insufficient}
        onClick={() => {
          setCurrency(value);
          setShowCurrencyAlert(false);
        }}
      >
        <img className="md-buy-currency-icon" src={icon} alt="" aria-hidden="true" />
        <strong className="md-buy-currency-value">{totals[value].toLocaleString('pt-BR')}</strong>
      </button>
    );
  };

  return (
    <CardTradeModalShell
      card={card}
      rarity={String(card.rarity || 'common')}
      imageSrc={card.imageLarge || card.imageUrl || null}
      ownedQty={ownedCount}
      titleId="md-buy-modal-title"
      onClose={onClose}
    >
      {saleBlocked ? (
        <p className="md-trade-notice" role="status">
          Preço indisponível: {quote.error}
        </p>
      ) : null}

      <ShopQuantitySelect
        label="Quantidade para comprar"
        value={qty}
        disabled={isPending}
        onChange={setQty}
      />

      <div className="md-buy-modal-actions" role="radiogroup" aria-label="Moeda de pagamento">
        {currencyOption('gold', GAME_ICONS.ouro, 'Ouro')}
        {currencyOption('diamonds', GAME_ICONS.diamantes, 'Diamantes')}
      </div>

      {showCurrencyAlert && !selected ? (
        <p className="md-trade-notice md-trade-notice--alert" role="alert">
          Selecione Ouro ou Diamantes antes de comprar.
        </p>
      ) : null}

      <div className="md-modal-img-btn-row">
        <ShopActionButton
          variant="comprar"
          loading={isPending}
          disabled={priceUnavailable}
          ariaLabel={`Comprar ${qty} cópia(s)`}
          onClick={handleBuy}
        />
        <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
      </div>

      <WalletBar coins={walletCoins} diamonds={walletDiamonds} />
    </CardTradeModalShell>
  );
}
