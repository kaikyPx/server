import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { notifyAdmin } from '@/features/admin/utils/adminFeedback';
import {
  fetchAdminFinance,
  triggerFinanceReconcile,
  type AdminFinanceOrder,
} from '@/features/admin/services/admin-economy.service';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

function n(v: number | null | undefined): string {
  return Number(v || 0).toLocaleString('pt-BR');
}

function date(v?: string | null): string {
  return v ? new Date(v).toLocaleString('pt-BR') : '—';
}

export default function FinanceTab() {
  const qc = useQueryClient();
  const [userIdInput, setUserIdInput] = useState('');
  const [statusInput, setStatusInput] = useState('all');
  const [appliedUserId, setAppliedUserId] = useState('');
  const [appliedStatus, setAppliedStatus] = useState('all');
  const [extraOrders, setExtraOrders] = useState<AdminFinanceOrder[]>([]);
  const [extraCursor, setExtraCursor] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [messageText, setMessageText] = useState<string>(
    'Nenhum crédito pode ser aprovado diretamente por este painel: somente a API oficial do Mercado Pago confirma pagamentos.',
  );

  const query = useQuery({
    queryKey: ['admin', 'finance', appliedUserId, appliedStatus],
    queryFn: async () => {
      setMessageText('Consultando movimentações…');
      setExtraOrders([]);
      setExtraCursor(null);
      try {
        const res = await fetchAdminFinance({ userId: appliedUserId, status: appliedStatus });
        setMessageText(
          'Movimentações consultadas. HTTP 404 não é estorno: confira o ID e as credenciais no Mercado Pago antes de qualquer ajuste.',
        );
        return res;
      } catch (err) {
        setMessageText(
          `Não foi possível consultar o financeiro: ${err instanceof Error ? err.message : 'Erro'}`,
        );
        throw err;
      }
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      triggerFinanceReconcile() as Promise<{
        ok: boolean;
        checked?: number;
        approvedChecked?: number;
        reviewed?: number;
        notFound?: number;
        credited?: number;
      }>,
    onSuccess: async (result) => {
      notifyAdmin({ text: 'Conciliação concluída.', error: false });
      setMessageText(
        `Consulta encerrada: ${result.checked || 0} pendentes e ${result.approvedChecked || 0} aprovados conferidos; ${result.reviewed || 0} para revisão; ${result.notFound || 0} não localizados na API.`,
      );
      await qc.invalidateQueries({ queryKey: ['admin', 'finance'] });
    },
    onError: (err) => {
      const text = `Conciliação falhou: ${err instanceof ApiError ? err.message : 'Tente novamente.'}`;
      setMessageText(text);
      notifyAdmin({ text, error: true });
    },
  });

  async function handleLoadMore() {
    const cursor = extraCursor ?? query.data?.nextCursor ?? null;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      setMessageText('Consultando movimentações…');
      const more = await fetchAdminFinance({
        userId: appliedUserId,
        status: appliedStatus,
        before: cursor,
      });
      setExtraOrders((prev) => [...prev, ...(more.orders ?? [])]);
      setExtraCursor(more.nextCursor ?? null);
      setMessageText(
        'Movimentações consultadas. HTTP 404 não é estorno: confira o ID e as credenciais no Mercado Pago antes de qualquer ajuste.',
      );
    } catch (err) {
      setMessageText(
        `Não foi possível consultar o financeiro: ${err instanceof Error ? err.message : 'Erro'}`,
      );
    } finally {
      setLoadingMore(false);
    }
  }

  function handleConsult() {
    const nextUser = userIdInput.trim();
    const nextStatus = statusInput;
    if (nextUser === appliedUserId && nextStatus === appliedStatus) {
      void query.refetch();
    } else {
      setAppliedUserId(nextUser);
      setAppliedStatus(nextStatus);
    }
  }

  const orders = [...(query.data?.orders ?? []), ...extraOrders];
  const audits = query.data?.audits ?? [];
  const summary = query.data?.summary;
  const nextCursor = extraOrders.length > 0 ? extraCursor : (query.data?.nextCursor ?? null);

  return (
    <section id="panel-finance" className="panel active" aria-labelledby="finance-title">
      <div className="hero compact">
        <span className="eyebrow">SEGURANÇA · ECONOMIA</span>
        <h1 id="finance-title">
          Auditoria <em>financeira.</em>
        </h1>
        <p>
          Histórico de compras, créditos e saldos auditados, pedidos do Mercado Pago e pagamentos em
          revisão.
        </p>
      </div>

      <div className="toolbar md-finance-controls">
        <label>
          ID do jogador
          <input
            type="number"
            id="md-finance-user"
            min={1}
            placeholder="Todos"
            value={userIdInput}
            onChange={(e) => setUserIdInput(e.target.value)}
          />
        </label>
        <label>
          Status de pagamento
          <select
            id="md-finance-status"
            value={statusInput}
            onChange={(e) => setStatusInput(e.target.value)}
          >
            <option value="all">Todos</option>
            <option value="pending">Pendente</option>
            <option value="approved">Aprovado</option>
            <option value="review">Requer revisão</option>
            <option value="refunded">Estornado</option>
            <option value="charged_back">Contestação</option>
          </select>
        </label>
        <button
          id="md-finance-refresh"
          className="primary"
          type="button"
          disabled={query.isFetching}
          onClick={handleConsult}
        >
          Consultar
        </button>
        <button
          id="md-finance-reconcile"
          className="secondary"
          type="button"
          disabled={reconcileMutation.isPending}
          onClick={async () => {
            if (
              await confirmDialog(
                'Consultar pagamentos na API oficial? Nenhum crédito manual será criado.',
              )
            ) {
              reconcileMutation.mutate();
            }
          }}
        >
          Conferir Mercado Pago
        </button>
      </div>

      <p className="footnote" id="md-finance-message" aria-live="polite">
        {messageText}
      </p>

      <div className="md-finance-metrics" id="md-finance-metrics">
        {summary ? (
          <>
            <div className="md-finance-metric">
              <small>Pedidos</small>
              <strong>{n(summary.orders)}</strong>
            </div>
            <div className="md-finance-metric">
              <small>Aprovados e creditados</small>
              <strong>{n(summary.credited)}</strong>
            </div>
            <div className="md-finance-metric">
              <small>Valor aprovado</small>
              <strong>
                R${' '}
                {(Number(summary.approvedCents) / 100).toLocaleString('pt-BR', {
                  minimumFractionDigits: 2,
                })}
              </strong>
            </div>
            <div className="md-finance-metric">
              <small>Em análise</small>
              <strong>{n(summary.review)}</strong>
            </div>
            <div className="md-finance-metric">
              <small>Pendentes</small>
              <strong>{n(summary.pending)}</strong>
            </div>
            <div className="md-finance-metric">
              <small>Consulta MP indisponível (404)</small>
              <strong>{n(summary.providerNotFound)}</strong>
            </div>
          </>
        ) : null}
      </div>

      <article className="tile">
        <div className="tile-head">
          <div>
            <span className="eyebrow">PAGAMENTOS</span>
            <h2>Pedidos de Diamantes</h2>
          </div>
        </div>
        <div className="md-finance-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Jogador</th>
                <th>Valor</th>
                <th>Diamantes</th>
                <th>Status</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody id="md-finance-orders">
              {orders.map((o) => {
                const isReview = o.review || o.providerCheck === 'not_found';
                const statusLabel = o.review
                  ? `Revisão · ${o.status}`
                  : o.providerCheck === 'not_found'
                    ? `API não localiza (404) · ${o.status}`
                    : o.status;
                return (
                  <tr key={o.id}>
                    <td>#{o.id}</td>
                    <td>{o.userId}</td>
                    <td>R$ {(Number(o.amountCents || 0) / 100).toFixed(2)}</td>
                    <td>{n(o.diamonds)}</td>
                    <td className={isReview ? 'md-finance-review' : undefined}>{statusLabel}</td>
                    <td>{date(o.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          className="secondary"
          id="md-finance-more"
          type="button"
          hidden={!nextCursor}
          disabled={loadingMore}
          onClick={() => void handleLoadMore()}
        >
          Mais pedidos
        </button>
      </article>

      <article className="tile">
        <div className="tile-head">
          <div>
            <span className="eyebrow">LIVRO DE AUDITORIA</span>
            <h2>Movimentações com saldos conferidos</h2>
          </div>
        </div>
        <div className="md-finance-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Evento</th>
                <th>Jogador</th>
                <th>Variação</th>
                <th>Saldo após</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody id="md-finance-audits">
              {audits.map((a) => {
                const delta =
                  [
                    a.coins ? `${n(a.coins)} Ouro` : '',
                    a.diamonds ? `${n(a.diamonds)} Diamantes` : '',
                    a.chips ? `${n(a.chips)} Chips` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—';
                const balance =
                  [
                    a.coinsAfter != null ? `${n(a.coinsAfter)} Ouro` : '',
                    a.diamondsAfter != null ? `${n(a.diamondsAfter)} Diamantes` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—';
                return (
                  <tr key={a.id}>
                    <td>
                      {a.type} #{a.id}
                    </td>
                    <td>{a.userId}</td>
                    <td>{delta}</td>
                    <td>{balance}</td>
                    <td>{date(a.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="footnote">
          Registros de auditoria para compras da loja e pagamentos a partir da versão 0.16.132. O
          histórico anterior permanece conservado no banco.
        </p>
      </article>
    </section>
  );
}
