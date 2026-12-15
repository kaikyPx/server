import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchDiamondShop,
  setDiamondShopEnabled,
} from '@/features/admin/services/admin-economy.service';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';

export default function DiamondShopTab() {
  const qc = useQueryClient();
  const { setGlobalMessage } = usePegasusContext();
  const [enabledDraft, setEnabledDraft] = useState(false);

  const query = useQuery({
    queryKey: ['admin', 'diamond-shop'],
    queryFn: fetchDiamondShop,
  });

  useEffect(() => {
    if (query.data) {
      setEnabledDraft(query.data.enabled === true);
    }
    if (query.isError) {
      setGlobalMessage(
        query.error instanceof Error ? query.error.message : 'Erro ao consultar Loja de Diamantes.',
        true,
      );
    }
  }, [query.data, query.isError, query.error, setGlobalMessage]);

  const saveMutation = useMutation({
    mutationFn: () => setDiamondShopEnabled(enabledDraft),
    onSuccess: async (result) => {
      setEnabledDraft(result.enabled === true);
      setGlobalMessage(
        `Loja de Diamantes ${result.enabled ? 'ativada' : 'desativada'} com sucesso.`,
        false,
      );
      await qc.invalidateQueries({ queryKey: ['admin', 'diamond-shop'] });
    },
    onError: (err) => {
      setGlobalMessage(
        err instanceof ApiError ? err.message : 'Erro ao salvar disponibilidade.',
        true,
      );
    },
  });

  const data = query.data;

  return (
    <section
      id="panel-diamond-shop"
      className="panel active"
      aria-labelledby="diamond-shop-heading"
    >
      <div className="hero compact">
        <span className="eyebrow">LOJA / CONTROLE DE RECARGAS</span>
        <h1 id="diamond-shop-heading">
          Loja de <em>Diamantes.</em>
        </h1>
        <p>
          Controle quando a aba Diamantes fica visível aos jogadores. Desabilitar impede novas
          recargas; pagamentos já iniciados continuam sendo conciliados normalmente.
        </p>
      </div>

      <article className="tile md-diamond-admin-panel">
        <div className="tile-head">
          <div>
            <span className="eyebrow">PUBLICAÇÃO NA LOJA</span>
            <h2>Disponibilidade da aba</h2>
          </div>
          <span id="md-diamond-shop-badge">
            {query.isPending ? 'Verificando…' : data?.enabled ? 'Publicada' : 'Oculta'}
          </span>
        </div>

        <label className="md-diamond-shop-toggle">
          <input
            id="md-diamond-shop-enabled"
            type="checkbox"
            checked={enabledDraft}
            onChange={(e) => setEnabledDraft(e.target.checked)}
          />
          <span>Exibir a aba Diamantes e permitir novas recargas</span>
        </label>

        <p id="md-diamond-shop-config" className="footnote">
          {query.isPending
            ? 'Consultando integração Mercado Pago…'
            : data?.checkoutConfigured
              ? 'Mercado Pago configurado.'
              : 'Mercado Pago ainda não configurado. Habilitar a aba não libera cobranças sem credenciais.'}
        </p>

        <button
          className="primary"
          type="button"
          id="md-diamond-shop-save"
          disabled={query.isPending || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          Salvar disponibilidade
        </button>

        <p className="footnote">
          Os pacotes e preços em reais continuam definidos pelo servidor. Este controle não cancela
          pagamentos anteriores nem modifica saldos dos jogadores.
        </p>
      </article>
    </section>
  );
}
