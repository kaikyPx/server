import { GAME_ICONS } from '@/lib/gameIcons';

/** Saldo do jogador no rodapé dos modais de compra/venda de carta. */
export function WalletBar({ coins, diamonds }: { coins: number; diamonds?: number }) {
  return (
    <div className="md-buy-modal-wallet-bar">
      <span>Seu saldo:</span>
      <span className="md-buy-wallet-chip">
        <img src={GAME_ICONS.ouro} alt="" aria-hidden="true" />
        <strong>{coins.toLocaleString('pt-BR')}</strong>
      </span>
      {diamonds != null ? (
        <span className="md-buy-wallet-chip">
          <img src={GAME_ICONS.diamantes} alt="" aria-hidden="true" />
          <strong>{diamonds.toLocaleString('pt-BR')}</strong>
        </span>
      ) : null}
    </div>
  );
}
