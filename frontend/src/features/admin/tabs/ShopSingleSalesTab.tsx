import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchShopSingleSales,
  toggleSingleCardSale,
  updateSingleCardPrices,
  type AdminSingleSaleCard,
} from '@/features/admin/services/admin-economy.service';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

function SingleSaleRow({
  card,
  busy,
  onSavePrices,
  onToggleSale,
}: {
  card: AdminSingleSaleCard;
  busy: boolean;
  onSavePrices: (card: AdminSingleSaleCard, gold: number, diamonds: number) => void;
  onToggleSale: (card: AdminSingleSaleCard, enabled: boolean) => void;
}) {
  const { setGlobalMessage } = usePegasusContext();
  const saleEnabled = (card.saleEnabled ?? card.enabled) !== false;
  const [gold, setGold] = useState(String(card.priceGold ?? card.defaultPriceGold ?? ''));
  const [diamonds, setDiamonds] = useState(
    String(card.priceDiamonds ?? card.defaultPriceDiamonds ?? ''),
  );

  useEffect(() => {
    setGold(String(card.priceGold ?? card.defaultPriceGold ?? ''));
    setDiamonds(String(card.priceDiamonds ?? card.defaultPriceDiamonds ?? ''));
  }, [card.priceGold, card.priceDiamonds, card.defaultPriceGold, card.defaultPriceDiamonds]);

  return (
    <div className="shop-sale-row">
      <div className="shop-sale-thumb">
        <img
          className="shop-sale-art"
          width={58}
          height={82}
          decoding="async"
          src={card.imageUrl || '/assets/metaduel-emblem.svg'}
          alt={`Arte de ${card.name}`}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>

      <div className="shop-sale-info">
        <strong>{card.name}</strong>
        <small>
          ID {card.id} · {(card as { type?: string }).type || 'Carta'} · TCG {card.releaseDate?.slice(0, 4) || 'sem data'}
        </small>
        <span className={`shop-sale-state ${saleEnabled ? 'is-enabled' : 'is-disabled'}`}>
          {saleEnabled ? 'Venda habilitada' : 'Venda desabilitada'}
        </span>

        <div className="shop-sale-pricing">
          <label>
            Preço em Gold
            <input
              type="number"
              min={1}
              max={10000000}
              step={1}
              required
              value={gold}
              aria-label={`Preço em Gold da carta ${card.name}`}
              data-currency="gold"
              onChange={(e) => setGold(e.target.value)}
            />
          </label>
          <label>
            Preço em Diamantes
            <input
              type="number"
              min={1}
              max={100000}
              step={1}
              required
              value={diamonds}
              aria-label={`Preço em Diamantes da carta ${card.name}`}
              data-currency="diamonds"
              onChange={(e) => setDiamonds(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="secondary shop-sale-save-price"
            disabled={busy}
            onClick={() => {
              const g = Number(gold);
              const d = Number(diamonds);
              if (
                !Number.isSafeInteger(g) ||
                g < 1 ||
                g > 10000000 ||
                !Number.isSafeInteger(d) ||
                d < 1 ||
                d > 100000
              ) {
                setGlobalMessage('Informe valores inteiros positivos para Gold e Diamantes.', true);
                return;
              }
              onSavePrices(card, g, d);
            }}
          >
            Salvar valores
          </button>
          <small>
            {card.customized ? 'Valores personalizados' : 'Valores padrão pela raridade'}
          </small>
        </div>
      </div>

      <button
        type="button"
        className={
          saleEnabled ? 'secondary shop-sale-toggle is-disable' : 'primary shop-sale-toggle'
        }
        aria-label={`${saleEnabled ? 'Desabilitar' : 'Habilitar'} venda de ${card.name}`}
        disabled={busy}
        onClick={async () => {
          if (!saleEnabled && !await confirmDialog(`Habilitar a venda de ${card.name} na loja e nos packs?`)) return;
          if (
            saleEnabled &&
            !await confirmDialog(
              `Desabilitar a venda de ${card.name} na loja e nos packs? A carta sairá das compras e sorteios de packs, sem afetar sua coleção ou uso em duelos.`,
            )
          ) {
            return;
          }
          onToggleSale(card, !saleEnabled);
        }}
      >
        {saleEnabled ? 'Desabilitar venda' : 'Habilitar venda'}
      </button>
    </div>
  );
}

export default function ShopSingleSalesTab() {
  const qc = useQueryClient();
  const { setGlobalMessage } = usePegasusContext();
  const [queryInput, setQueryInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [year, setYear] = useState('all');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin', 'shop-single-sales', appliedQuery, status, year, page],
    queryFn: () => fetchShopSingleSales({ q: appliedQuery, status, year, page }),
  });

  useEffect(() => {
    if (query.isError) {
      setGlobalMessage(
        query.error instanceof Error
          ? query.error.message
          : 'Não foi possível consultar as cartas.',
        true,
      );
    }
  }, [query.isError, query.error, setGlobalMessage]);

  const priceMutation = useMutation({
    mutationFn: ({
      card,
      gold,
      diamonds,
    }: {
      card: AdminSingleSaleCard;
      gold: number;
      diamonds: number;
    }) => updateSingleCardPrices(card.id, gold, diamonds),
    onSuccess: async (_, { card, gold, diamonds }) => {
      setGlobalMessage(
        `Valores de ${card.name} atualizados: ${gold.toLocaleString('pt-BR')} Gold / ${diamonds.toLocaleString('pt-BR')} Diamantes.`,
        false,
      );
      await qc.invalidateQueries({ queryKey: ['admin', 'shop-single-sales'] });
    },
    onError: (err) => {
      setGlobalMessage(
        err instanceof ApiError ? err.message : 'Erro ao atualizar valores.',
        true,
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ card, enabled }: { card: AdminSingleSaleCard; enabled: boolean }) =>
      toggleSingleCardSale(card.id, enabled),
    onSuccess: async (_, { card, enabled }) => {
      setGlobalMessage(
        `Venda de ${card.name} ${enabled ? 'habilitada' : 'desabilitada'} com sucesso.`,
        false,
      );
      await qc.invalidateQueries({ queryKey: ['admin', 'shop-single-sales'] });
    },
    onError: (err) => {
      setGlobalMessage(
        err instanceof ApiError ? err.message : 'Erro ao alterar disponibilidade.',
        true,
      );
    },
  });

  const cards = query.data?.cards ?? [];
  const total = Number(query.data?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / 30));

  function handleSearch() {
    setPage(1);
    setAppliedQuery(queryInput.trim());
  }

  return (
    <section
      id="panel-shop-single-sales"
      className="panel active"
      aria-labelledby="shop-single-sales-title"
    >
      <div className="hero compact">
        <span className="eyebrow">LOJA / CONTROLE COMERCIAL</span>
        <h1 id="shop-single-sales-title">
          Venda de <em>cartas e packs.</em>
        </h1>
        <p>
          Por padrão, cartas até 2002 ficam liberadas e as de 2003 em diante ficam bloqueadas.
          Libere ou bloqueie cada carta na loja e nos packs. Preços avulsos continuam personalizáveis.
          O controle não altera cartas adquiridas, duelos, a banlist nem a composição dos packs.
        </p>
      </div>

      <div className="toolbar shop-sale-toolbar">
        <label className="grow">
          Buscar carta{' '}
          <input
            type="search"
            id="shop-sale-query"
            maxLength={100}
            placeholder="Nome da carta ou ID oficial"
            autoComplete="off"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearch();
              }
            }}
          />
        </label>
        <label>
          Disponibilidade{' '}
          <select
            id="shop-sale-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Todas as cartas</option>
            <option value="enabled">Venda habilitada</option>
            <option value="disabled">Venda desabilitada</option>
          </select>
        </label>
        <label>
          Ano TCG
          <select value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
            <option value="all">Todos</option>
            <option value="2002">2002</option>
            <option value="2003">2003</option>
            <option value="other">Outros / sem data</option>
          </select>
        </label>
        <button id="shop-sale-search" type="button" className="primary" onClick={handleSearch}>
          Pesquisar
        </button>
      </div>

      <article className="tile shop-sale-panel">
        <div className="tile-head">
          <div>
            <span className="eyebrow">CATÁLOGO / CARTAS AVULSAS</span>
            <h2>Disponibilidade e valores na loja</h2>
          </div>
          <span id="shop-sale-count">
            {query.isPending ? 'Carregando…' : `${total.toLocaleString('pt-BR')} carta(s)`}
          </span>
        </div>

        <div id="shop-sale-list" className="shop-sale-list" aria-live="polite">
          {query.isPending ? (
            'Carregando cartas…'
          ) : query.isError ? (
            'Não foi possível consultar as cartas.'
          ) : cards.length === 0 ? (
            'Nenhuma carta encontrada para os filtros selecionados.'
          ) : (
            cards.map((card) => (
              <SingleSaleRow
                key={card.id}
                card={card}
                busy={priceMutation.isPending || toggleMutation.isPending}
                onSavePrices={(c, g, d) =>
                  priceMutation.mutate({ card: c, gold: g, diamonds: d })
                }
                onToggleSale={(c, en) => toggleMutation.mutate({ card: c, enabled: en })}
              />
            ))
          )}
        </div>

        <div className="pagination">
          <button
            id="shop-sale-prev"
            className="secondary"
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Anterior
          </button>
          <span id="shop-sale-page">
            Página {page} de {totalPages}
          </span>
          <button
            id="shop-sale-next"
            className="secondary"
            type="button"
            disabled={page * 30 >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima →
          </button>
        </div>

        <p className="footnote">
          Desabilitar bloqueia a compra avulsa tanto na interface quanto no servidor. Não modifica
          boosters, decks estruturais, banlist ou cartas já adquiridas.
        </p>
      </article>
    </section>
  );
}
