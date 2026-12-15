import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { GAME_ICONS } from '@/lib/gameIcons';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { toast } from '@/lib/toast';
import {
  createDiamondCheckout,
  createPixTopup,
  fetchDiamondOrders,
  fetchDiamondPackages,
  fetchDiamondPixDetails,
  syncDiamondOrders,
  type PixTopupResponse,
} from '@/features/diamonds/services/diamonds.service';

const DIAMOND_STATUS_LABELS: Record<string, string> = {
  created: 'Iniciada',
  pending: 'Aguardando aprovação',
  approved: 'Creditada',
  rejected: 'Recusada',
  cancelled: 'Cancelada',
  error: 'Não iniciada',
  refunded: 'Estornada — revisão',
  charged_back: 'Contestada — revisão',
};

function formatBrl(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function DiamondsShopPanel() {
  const qc = useQueryClient();

  const [cpf, setCpf] = useState('');
  const [activePix, setActivePix] = useState<PixTopupResponse | null>(null);

  const diamondsQuery = useQuery({
    queryKey: ['shop', 'diamonds'],
    queryFn: fetchDiamondPackages,
    staleTime: CACHE_TIMES.STATIC.staleTime,
  });

  const diamondShopEnabled = diamondsQuery.data?.shopEnabled === true;

  const diamondOrdersQuery = useQuery({
    queryKey: ['shop', 'diamond-orders'],
    queryFn: fetchDiamondOrders,
    enabled: diamondShopEnabled,
    staleTime: CACHE_TIMES.REALTIME.staleTime,
    refetchInterval: (query) => {
      const orders = query.state.data?.orders ?? [];
      const hasPending = orders.some((o) => o.status === 'created' || o.status === 'pending');
      return hasPending ? 12_000 : false;
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: (diamonds: number) => createDiamondCheckout(diamonds),
    onSuccess: (res) => {
      const targetUrl = res.checkoutUrl || res.initPoint || res.sandboxInitPoint;
      if (targetUrl) {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      }
      void qc.invalidateQueries({ queryKey: ['shop', 'diamond-orders'] });
    },
    onError: (err) => {
      toast({
        title: 'Erro ao iniciar checkout',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const pixMutation = useMutation({
    mutationFn: (diamonds: number) => createPixTopup(diamonds, cpf),
    onSuccess: (res) => {
      setActivePix(res);
      void qc.invalidateQueries({ queryKey: ['shop', 'diamond-orders'] });
      toast({
        title: 'Pix gerado!',
        description: 'Escaneie o QR Code ou copie o código Pix para concluir.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível gerar Pix',
        description: err instanceof ApiError ? err.message : 'Verifique os dados.',
        variant: 'destructive',
      });
    },
  });

  const reopenPixMutation = useMutation({
    mutationFn: (orderId: number) => fetchDiamondPixDetails(orderId),
    onSuccess: (res) => {
      setActivePix(res);
    },
    onError: (err) => {
      toast({
        title: 'Não foi possível abrir o PIX',
        description: err instanceof ApiError ? err.message : 'Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const syncPixMutation = useMutation({
    mutationFn: syncDiamondOrders,
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.auth.session }),
        qc.invalidateQueries({ queryKey: ['shop', 'diamond-orders'] }),
      ]);
      toast({
        title: 'Recargas verificadas',
        description:
          res.credited && res.credited > 0
            ? `${res.credited} pedido(s) creditado(s)!`
            : 'Nenhuma nova confirmação pendente no momento.',
        variant: 'success',
      });
    },
  });

  return (
    <section
      className="market-page active"
      id="shop-page-diamonds"
      role="tabpanel"
      aria-label="Recarga de Diamantes"
    >
      <header className="diamond-checkout-hero">
        <div>
          <span className="market-kicker">METADUEL · RECARGA OFICIAL</span>
          <h2>
            Recarregue seus <span>Diamantes</span>
          </h2>
          <p>
            Pagamento protegido pelo Mercado Pago. Seus Diamantes são creditados na sua conta após
            confirmação do pagamento pelo servidor.
          </p>
        </div>
        <div className="diamond-checkout-symbol" aria-hidden="true">
          <img src={GAME_ICONS.diamantes} alt="" />
        </div>
      </header>

      {diamondsQuery.isFetched && !diamondShopEnabled ? (
        <div className="diamond-checkout-notice" role="status" aria-live="polite">
          A recarga de Diamantes está temporariamente desativada pelo administrador. Volte em breve
          ou acompanhe os avisos oficiais do MetaDuel.
        </div>
      ) : (
        <>
          <div
            className="diamond-checkout-notice"
            id="diamond-checkout-notice"
            role="status"
            aria-live="polite"
          >
            {diamondsQuery.isPending
              ? 'Verificando disponibilidade do pagamento…'
              : diamondsQuery.data?.checkoutAvailable
                ? 'Escolha pagar diretamente com PIX (QR Code e copia e cola) ou acesse o checkout do Mercado Pago. Diamantes são liberados apenas após a confirmação oficial.'
                : 'A recarga de diamantes está temporariamente indisponível. Nenhuma cobrança será iniciada.'}
          </div>

          <div className="panel market-search-panel">
            <div className="store-filter-grid">
              <label>
                <span>CPF PARA PIX (OPCIONAL)</span>
                <input
                  className="form-control"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  maxLength={14}
                />
              </label>
            </div>
          </div>

          {activePix ? (
            <section className="diamond-checkout-history panel">
              <div className="market-section-heading">
                <div>
                  <h3>Pix gerado — Pedido #{activePix.orderId}</h3>
                  <p>Status: {DIAMOND_STATUS_LABELS[activePix.status] || activePix.status}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => setActivePix(null)}
                >
                  Fechar
                </button>
              </div>
              {activePix.qrCodeBase64 ? (
                <div className="diamond-pix-qr-wrap">
                  <img
                    src={`data:image/png;base64,${activePix.qrCodeBase64}`}
                    alt="QR Code PIX"
                  />
                </div>
              ) : null}
              {activePix.qrCode ? (
                <div className="diamond-pix-actions">
                  <textarea className="form-control" readOnly rows={2} value={activePix.qrCode} />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activePix.qrCode || '');
                      toast({ title: 'Código Pix copiado!', variant: 'success' });
                    }}
                  >
                    Copiar código PIX
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="diamond-checkout-grid" id="diamond-checkout-grid">
            {diamondsQuery.isPending ? (
              <p>Carregando pacotes…</p>
            ) : !(diamondsQuery.data?.packages?.length) ? (
              <p>Nenhum pacote disponível no momento.</p>
            ) : (
              diamondsQuery.data.packages.map((pkg, index) => {
                const amount = Number(pkg.diamonds || 0);
                const brlValue =
                  pkg.priceBrl != null
                    ? Number(pkg.priceBrl)
                    : pkg.priceCents != null
                      ? Number(pkg.priceCents) / 100
                      : 0;
                const available = Boolean(diamondsQuery.data?.checkoutAvailable);
                const busy = pixMutation.isPending || checkoutMutation.isPending;

                return (
                  <article
                    key={pkg.code || index}
                    className={`diamond-package-card${index === 2 ? ' diamond-package-featured' : ''}`}
                  >
                    {index === 2 ? <span className="diamond-package-tag">POPULAR</span> : null}
                    <div className="diamond-package-art" aria-hidden="true">
                      <img src={GAME_ICONS.diamantes} alt="" />
                    </div>
                    <span className="diamond-package-kicker">RECARGA DIGITAL</span>
                    <strong className="diamond-package-amount">
                      {amount.toLocaleString('pt-BR')} <small>◆</small>
                    </strong>
                    <span className="diamond-package-caption">Diamantes na sua conta</span>
                    <strong className="diamond-package-price">{formatBrl(brlValue)}</strong>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!available || busy}
                      onClick={() => checkoutMutation.mutate(amount)}
                    >
                      {available ? 'Pagar no Mercado Pago ↗' : 'Indisponível'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={!available || busy}
                      onClick={() => pixMutation.mutate(amount)}
                    >
                      ◆ Pagar com PIX
                    </button>
                  </article>
                );
              })
            )}
          </div>

          <section className="diamond-checkout-history panel" aria-label="Minhas recargas">
            <div className="market-section-heading">
              <div>
                <h3>Minhas recargas</h3>
                <p>
                  O retorno do Mercado Pago não confirma sozinho o pagamento. O crédito acontece
                  somente após a verificação oficial da API.
                </p>
              </div>
              <button
                className="btn btn-outline btn-small"
                id="diamond-checkout-refresh"
                type="button"
                disabled={syncPixMutation.isPending}
                onClick={() => syncPixMutation.mutate()}
              >
                ↻ Atualizar
              </button>
            </div>
            <div
              id="diamond-checkout-orders"
              className="diamond-checkout-orders"
              aria-live="polite"
            >
              {diamondOrdersQuery.isPending ? (
                <p>Carregando histórico…</p>
              ) : !(diamondOrdersQuery.data?.orders?.length) ? (
                <p>Você ainda não realizou recargas pelo Mercado Pago.</p>
              ) : (
                diamondOrdersQuery.data.orders.map((order) => {
                  const status = String(order.status || 'pending');
                  const date = order.createdAt
                    ? new Date(order.createdAt).toLocaleString('pt-BR')
                    : '';
                  return (
                    <div key={order.id} className="diamond-checkout-order">
                      <span>
                        <strong>
                          ◆ {Number(order.diamonds || 0).toLocaleString('pt-BR')} Diamantes
                        </strong>
                        <small>
                          {date} · {formatBrl(Number(order.priceBrl || 0))} ·{' '}
                          {order.method === 'pix' ? 'PIX' : 'Checkout'}
                        </small>
                      </span>
                      {order.method === 'pix' && status === 'pending' ? (
                        <button
                          className="btn btn-outline btn-small diamond-pix-reopen"
                          type="button"
                          disabled={reopenPixMutation.isPending}
                          onClick={() => reopenPixMutation.mutate(order.id)}
                        >
                          Ver PIX
                        </button>
                      ) : null}
                      <b className={`diamond-order-status diamond-status-${status}`}>
                        {DIAMOND_STATUS_LABELS[status] || 'Em análise'}
                      </b>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}
    </section>
  );
}

export default function DiamondsPage() {
  return (
    <section className="view active market-view" id="view-diamantes">
      <div className="section-title-row market-title-row md-section-hero">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" /> METADUEL / RECARGA OFICIAL
          </div>
          <h1>
            Central de <span>Diamantes</span>
          </h1>
          <p className="hero-subtitle">
            Adquira Diamantes com segurança via PIX ou Mercado Pago, acompanhe suas recargas e
            fortaleça o projeto MetaDuel.
          </p>
        </div>
        {/* <div className="title-glyph crossed">◆</div> */}
      </div>

      {/* <section className="market-topbar panel" aria-label="Saldo de Diamantes e informações">
        <div className="market-wallet">
          <div className="market-wallet-gem" aria-hidden="true">
            <img className="currency-icon" src={GAME_ICONS.diamantes} alt="" />
          </div>
          <div className="market-wallet-copy">
            <small>SALDO DE DIAMANTES</small>
            <strong className="wallet-diamond-line">
              <img
                className="currency-icon"
                src={GAME_ICONS.diamantes}
                alt=""
                aria-hidden="true"
              />
              <span id="diamonds-wallet-balance">
                {Number(user?.diamonds ?? 0).toLocaleString('pt-BR')}
              </span>{' '}
              <em>DIAMANTES</em>
            </strong>
            <span>
              Crédito automático após confirmação oficial do pagamento · também obtido em bônus de
              login
            </span>
          </div>
          <button
            className="btn btn-outline btn-small market-refresh"
            type="button"
            title="Atualizar saldo e recargas"
            onClick={() => {
              void qc.invalidateQueries({ queryKey: ['shop', 'diamonds'] });
              void qc.invalidateQueries({ queryKey: ['shop', 'diamond-orders'] });
              void qc.invalidateQueries({ queryKey: queryKeys.auth.session });
            }}
          >
            ↻ Atualizar
          </button>
        </div>

        <details
          className="diamond-support-panel market-support-details"
          aria-labelledby="diamond-support-title"
        >
          <summary>◆ Sobre os Diamantes e como apoiar o MetaDuel</summary>
          <div className="market-support-content">
            <div className="diamond-support-mark" aria-hidden="true">
              ◆
            </div>
            <div className="diamond-support-copy">
              <span className="market-kicker">APOIO AO PROJETO</span>
              <h2 id="diamond-support-title">Diamantes fortalecem o MetaDuel</h2>
              <p>
                Selecione um pacote abaixo e pague com segurança via PIX ou Mercado Pago. A
                confirmação automática pela API credita os Diamantes na sua conta; notificações de
                pagamento pendente não geram crédito. Também é possível ganhar Diamantes em
                recompensas do jogo.
              </p>
              <div
                className="diamond-tier-list"
                id="diamond-tier-list"
                aria-label="Tabela de pacotes de Diamantes"
              >
                <div>
                  <strong>100 ◆</strong>
                  <span>R$ 5,00</span>
                </div>
                <div>
                  <strong>200 ◆</strong>
                  <span>R$ 10,00</span>
                </div>
                <div>
                  <strong>500 ◆</strong>
                  <span>R$ 20,00</span>
                </div>
                <div>
                  <strong>1.200 ◆</strong>
                  <span>R$ 50,00</span>
                </div>
                <div>
                  <strong>2.500 ◆</strong>
                  <span>R$ 100,00</span>
                </div>
              </div>
              <p className="diamond-tier-note">
                Equivalência de preços das cartas: 10 Diamantes = 1.000 Ouro. O pagamento é
                realizado no Mercado Pago; não existe conversão direta de Ouro para Diamantes.
              </p>
            </div>
            <span className="diamond-support-tag">
              PAGAMENTO MERCADO PAGO · CRÉDITO AUTOMÁTICO
            </span>
          </div>
        </details>
      </section> */}

      <div className="market-pages">
        <DiamondsShopPanel />
      </div>
    </section>
  );
}
