import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchShopFeatured,
  saveShopFeatured,
  type FeaturedCardItem,
} from '@/features/admin/services/admin-economy.service';
import { fetchAdminBanlist } from '@/features/admin/services/admin-competitive.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';

export default function ShopFeaturedTab() {
  const qc = useQueryClient();
  const [chosen, setChosen] = useState<FeaturedCardItem[]>([]);
  const [results, setResults] = useState<FeaturedCardItem[]>([]);
  const [queryInput, setQueryInput] = useState('');
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: 'Carregando seleção atual…',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'shop-featured'],
    queryFn: fetchShopFeatured,
  });

  useEffect(() => {
    if (query.isPending) {
      setStatusMsg({ text: 'Carregando seleção atual…', error: false });
      return;
    }
    if (query.isError) {
      setStatusMsg({
        text: query.error instanceof Error ? query.error.message : 'Erro ao carregar seleção.',
        error: true,
      });
      return;
    }
    if (query.data) {
      setChosen(
        Array.isArray(query.data.items)
          ? query.data.items.map((x) => ({
              id: Number(x.id ?? x.cardId),
              name: x.name,
              imageUrl: x.imageUrl,
            }))
          : [],
      );
      setStatusMsg({ text: 'Seleção atual carregada.', error: false });
    }
  }, [query.isPending, query.isError, query.error, query.data]);

  function reorder(index: number, offset: -1 | 1) {
    const next = index + offset;
    if (next < 0 || next >= chosen.length) return;
    setChosen((prev) => {
      const copy = [...prev];
      [copy[index], copy[next]] = [copy[next], copy[index]];
      return copy;
    });
  }

  async function handleSearch() {
    const q = queryInput.trim();
    if (!q) {
      notifyStatus({ text: 'Digite um nome ou ID de carta para pesquisar.', error: true });
      return;
    }
    try {
      const data = await fetchAdminBanlist(q, 1);
      setResults(
        (data.cards || []).map((x) => ({
          id: Number(x.id),
          name: x.name,
          imageUrl: x.imageUrl,
        })),
      );
      notifyStatus({
        text: `${data.total || 0} carta(s) encontradas; exibindo até 30 resultados.`,
        error: false,
      });
    } catch (err) {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Erro na pesquisa.',
        error: true,
      });
    }
  }

  const saveMutation = useMutation({
    mutationFn: () => saveShopFeatured(chosen.map((x) => Number(x.id))),
    onSuccess: async (data) => {
      setChosen(
        Array.isArray(data.items)
          ? data.items.map((x) => ({
              id: Number(x.id ?? x.cardId),
              name: x.name,
              imageUrl: x.imageUrl,
            }))
          : chosen,
      );
      notifyStatus({
        text: 'Vitrine atualizada. A seleção aparecerá na aba Destaques da loja.',
        error: false,
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'shop-featured'] });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar Destaques.',
        error: true,
      });
    },
  });

  function renderCard(card: FeaturedCardItem, selected: boolean, index = 0) {
    const src = /^https:\/\//.test(String(card.imageUrl || ''))
      ? card.imageUrl!
      : '/assets/metaduel-emblem.svg';
    const already = chosen.some((x) => x.id === card.id);

    return (
      <article key={card.id} className="admin-featured-card">
        <img src={src} alt={`Arte de ${card.name}`} loading="lazy" referrerPolicy="no-referrer" />
        <div className="admin-featured-meta">
          <strong>{card.name}</strong>
          <small>ID {card.id}</small>
        </div>
        <div className="admin-featured-controls">
          {selected ? (
            <>
              <button
                type="button"
                className="secondary"
                title={`Mover ${card.name} para cima`}
                aria-label={`Mover ${card.name} para cima`}
                disabled={index === 0}
                onClick={() => reorder(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="secondary"
                title={`Mover ${card.name} para baixo`}
                aria-label={`Mover ${card.name} para baixo`}
                disabled={index === chosen.length - 1}
                onClick={() => reorder(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="secondary"
                title={`Remover ${card.name} dos Destaques`}
                aria-label={`Remover ${card.name} dos Destaques`}
                onClick={() => setChosen((prev) => prev.filter((_, i) => i !== index))}
              >
                Remover
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary"
              title={`Adicionar ${card.name} aos Destaques`}
              aria-label={`Adicionar ${card.name} aos Destaques`}
              disabled={already || chosen.length >= 12}
              onClick={() => {
                if (chosen.some((x) => x.id === card.id)) {
                  notifyStatus({ text: 'Carta já selecionada.', error: true });
                  return;
                }
                if (chosen.length >= 12) {
                  notifyStatus({
                    text: 'A seleção aceita no máximo 12 cartas.',
                    error: true,
                  });
                  return;
                }
                setChosen((prev) => [...prev, card]);
                notifyStatus({
                  text: 'Seleção modificada. Clique em Salvar Destaques para publicar.',
                  error: false,
                });
              }}
            >
              Adicionar
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <section
      id="panel-shop-featured"
      className="panel active"
      aria-labelledby="shop-featured-title"
    >
      <div className="hero compact">
        <span className="eyebrow">LOJA / CURADORIA</span>
        <h1 id="shop-featured-title">
          Cartas em <em>destaque.</em>
        </h1>
        <p>
          Escolha até 12 cartas habilitadas, organize sua ordem e publique na primeira aba da loja.
          Os preços vêm do catálogo; a seleção não modifica a raridade nem o estoque.
        </p>
      </div>

      <div className="admin-featured-layout">
        <article className="tile">
          <div className="tile-head">
            <h2>Selecionadas para a vitrine</h2>
            <span id="shop-featured-count">{chosen.length}/12 cartas selecionadas</span>
          </div>
          <p className="footnote">
            Use as setas para mudar a ordem. A primeira carta ganha o banner principal. A lista só
            muda para os jogadores depois de salvar.
          </p>
          <div className="admin-featured-list" id="shop-featured-selected">
            {chosen.length === 0
              ? 'Nenhuma carta escolhida — a loja usará sua seleção automática até você publicar uma lista.'
              : chosen.map((c, i) => renderCard(c, true, i))}
          </div>
          <div className="toolbar">
            <button
              id="shop-featured-save"
              type="button"
              className="primary"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              Salvar Destaques
            </button>
            <button
              id="shop-featured-reload"
              type="button"
              className="secondary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Recarregar
            </button>
          </div>
        </article>

        <article className="tile">
          <h2>Adicionar cartas do catálogo</h2>
          <div className="admin-featured-toolbar">
            <label>
              Nome ou ID
              <input
                id="shop-featured-query"
                type="search"
                maxLength={100}
                placeholder="Buscar carta aprovada"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
              />
            </label>
            <button
              id="shop-featured-search"
              type="button"
              className="secondary"
              onClick={() => void handleSearch()}
            >
              Pesquisar
            </button>
          </div>
          <div id="shop-featured-results" className="admin-featured-list">
            {results.length === 0
              ? 'Pesquise por nome ou ID para adicionar cartas à vitrine.'
              : results.map((c) => renderCard(c, false))}
          </div>
        </article>
      </div>

      <p
        id="shop-featured-status"
        className={`global-message${statusMsg.error ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {statusMsg.text}
      </p>
    </section>
  );
}
