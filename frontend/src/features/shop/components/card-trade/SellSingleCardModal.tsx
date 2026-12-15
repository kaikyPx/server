import { useEffect, useState } from 'react';
import { GAME_ICONS } from '@/lib/gameIcons';
import { ShopActionButton } from '@/features/shop/components/shopIcons';
import { ShopQuantitySelect } from '@/features/shop/components/ShopQuantitySelect';
import { CardTradeModalShell } from '@/features/shop/components/card-trade/CardTradeModalShell';
import { WalletBar } from '@/features/shop/components/card-trade/WalletBar';
import { useCardNames } from '@/components/shared/card-names/useCardNames';
import type { GameCardItem } from '@/features/collection/services/collection.service';

/** Limite de cópias por venda aceito por POST /api/shop/cards/:id/sell. */
const SELL_MAX_PER_OPERATION = 99;

export function SellSingleCardModal({
  card,
  rarity,
  ownedQty,
  variantMax,
  requiredCopies,
  unitSellPrice,
  walletCoins,
  walletDiamonds,
  isPending,
  onSell,
  onClose,
}: {
  card: GameCardItem | null;
  rarity: string;
  ownedQty: number;
  variantMax: number;
  requiredCopies: number;
  unitSellPrice: number;
  walletCoins: number;
  walletDiamonds?: number;
  isPending: boolean;
  onSell: (cardId: number, rarity: string, quantity: number, currency: 'gold' | 'diamonds', expectedDiamonds?: number) => void;
  onClose: () => void;
}) {
  const cardNames = useCardNames();
  const [qty, setQty] = useState(1);
  const [currency, setCurrency] = useState<'gold' | 'diamonds'>('gold');

  useEffect(() => {
    setQty(1);
    setCurrency('gold');
  }, [card?.id, rarity]);

  if (!card) return null;

  const rarityKey = String(rarity || 'common').toLowerCase();
  // Opções ×1/×2/×3 (limitadas às cópias livres) + "Máx".
  const lots = card.diamondResaleLots ?? [];
  const diamondOwned = lots.reduce((n,l)=>n+l.quantity,0);
  const diamondMax = Math.min(variantMax, diamondOwned, SELL_MAX_PER_OPERATION);
  const hasDiamond = diamondMax>0 && lots.some(l=>l.unitPrice>0);
  const safeMax = Math.max(0, Math.min(SELL_MAX_PER_OPERATION, variantMax, currency==='diamonds'?diamondMax:variantMax));
  const safeQty = safeMax > 0 ? Math.min(Math.max(1, qty), safeMax) : 0;
  const totalGold = safeQty * unitSellPrice;
  let left=safeQty, totalDiamonds=0;
  for (const lot of lots) { const take=Math.min(left,lot.quantity); totalDiamonds+=take*lot.unitPrice; left-=take; if(!left) break; }
  const isDiamond=currency==='diamonds';
  const canSell = !isPending && safeQty >= 1 && (!isDiamond || totalDiamonds>0);

  return (
    <CardTradeModalShell
      card={card}
      rarity={rarity}
      imageSrc={card.imageUrl || null}
      ownedQty={ownedQty}
      titleId="md-sell-modal-title"
      onClose={onClose}
    >
      {hasDiamond ? <div className="md-trade-summary" role="group" aria-label="Moeda de revenda">
        <button type="button" className={`md-buy-currency-btn md-buy-currency-btn--gold${!isDiamond?' is-selected':''}`} aria-pressed={!isDiamond} disabled={isPending} onClick={()=>{setCurrency('gold');setQty(1);}}>Ouro · 10%</button>
        <button type="button" className={`md-buy-currency-btn md-buy-currency-btn--diamond${isDiamond?' is-selected':''}`} aria-pressed={isDiamond} disabled={isPending} onClick={()=>{setCurrency('diamonds');setQty(1);}}>Diamantes · 50%</button>
      </div> : null}
      {hasDiamond ? <p className="md-trade-notice">{diamondOwned} cópia(s) comprada(s) com Diamantes. A revenda em Diamantes usa 50% do valor pago por cópia (arredondado para baixo). Ao vender em Ouro, as demais cópias são usadas primeiro.</p> : null}
      {safeMax > 0 ? (
        <ShopQuantitySelect
          label="Quantidade para vender"
          value={safeQty}
          max={safeMax}
          showMax
          disabled={isPending}
          onChange={setQty}
        />
      ) : (
        <p className="md-trade-notice" role="status">
          Todas as cópias estão reservadas em decks ({requiredCopies}).
        </p>
      )}

      <div className="md-trade-summary">
        <div className="md-trade-summary-item">
          <small>{isDiamond?'Origem':'Por cópia'}</small>
          <span className="md-trade-price">
            <img src={isDiamond?GAME_ICONS.diamantes:GAME_ICONS.ouro} alt="" aria-hidden="true" />
            {isDiamond?'50% do pago':unitSellPrice.toLocaleString('pt-BR')}
          </span>
        </div>
        <div className="md-trade-summary-item md-trade-summary-item--total">
          <small>Total ({safeQty}×)</small>
          <span className="md-trade-price">
            <img src={isDiamond?GAME_ICONS.diamantes:GAME_ICONS.ouro} alt={isDiamond?'Diamantes':'Ouro'} />+{(isDiamond?totalDiamonds:totalGold).toLocaleString('pt-BR')}
          </span>
        </div>
      </div>

      <div className="md-modal-img-btn-row">
        <ShopActionButton
          variant="vender"
          loading={isPending}
          disabled={!canSell}
          ariaLabel={`Confirmar venda de ${safeQty} cópia(s) de ${cardNames.name(card)}`}
          onClick={() => onSell(card.id, rarityKey, safeQty, currency, isDiamond?totalDiamonds:undefined)}
        />
        <ShopActionButton variant="cancelar" disabled={isPending} onClick={onClose} />
      </div>

      <WalletBar coins={walletCoins} diamonds={walletDiamonds} />
    </CardTradeModalShell>
  );
}
