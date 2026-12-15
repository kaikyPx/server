import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES } from '@/lib/queryClient';
import { fetchAdminAnalytics } from '@/features/admin/services/admin.service';

const SALE_NAMES: Record<string, string> = {
  pack_opening: 'Boosters',
  single_card_purchase: 'Cartas avulsas',
  structure_deck_purchase: 'Decks estruturais',
};

function fmt(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

function pct(part: number | null | undefined, total: number | null | undefined): string {
  const p = Number(part || 0);
  const t = Number(total || 0);
  return t > 0 ? `${((100 * p) / t).toFixed(1).replace('.', ',')}%` : '—';
}

export default function AnalyticsTab() {
  const [days, setDays] = useState(30);

  const query = useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => fetchAdminAnalytics(days),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const d = query.data;
  const maxTrend = Math.max(1, ...(d?.duelTrend ?? []).map((r) => Number(r.started || 0)));

  return (
    <section id="panel-analytics" className="panel active" aria-labelledby="md-analytics-heading">
      <div className="hero compact">
        <span className="eyebrow">PEGASUS ANALYTICS · MÉTRICAS VERIFICÁVEIS</span>
        <h1 id="md-analytics-heading">
          Inteligência de <em>operações.</em>
        </h1>
        <p>
          Indicadores agregados de jogadores, retenção, duelos e economia. Períodos em UTC; nenhuma
          informação de senha, token ou pagamento é exposta.
        </p>
      </div>

      <div className="md-analytics-toolbar">
        <label>
          Período{' '}
          <select
            id="md-analytics-period"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
            <option value="90">90 dias</option>
          </select>
        </label>
        <button
          type="button"
          id="md-analytics-refresh"
          className="secondary"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          ↻ Atualizar indicadores
        </button>
        <span id="md-analytics-updated">
          {d?.generatedAt ? `Atualizado ${new Date(d.generatedAt).toLocaleString('pt-BR')}` : '—'}
        </span>
      </div>

      <p
        role="status"
        id="md-analytics-status"
        className={`global-message${query.isError ? ' error' : ''}`}
        aria-live="polite"
      >
        {query.isFetching
          ? 'Consultando indicadores do servidor…'
          : query.isError
            ? `Não foi possível carregar os indicadores: ${query.error instanceof Error ? query.error.message : 'Erro HTTP'}`
            : d
              ? `Indicadores atualizados. Período: ${d.days ?? days} dias (UTC).`
              : 'Abra a seção para consultar.'}
      </p>

      <div className="md-analytics-kpis" id="md-analytics-kpis">
        {d ? (
          <>
            <div className="md-analytics-kpi">
              <small>Jogadores cadastrados</small>
              <strong>{fmt(d.players?.total)}</strong>
              <em>{fmt(d.players?.newUsers)} novos na janela</em>
            </div>
            <div className="md-analytics-kpi">
              <small>Ativos hoje (DAU)</small>
              <strong>{fmt(d.activity?.dau)}</strong>
              <em>Atividade autenticada em UTC</em>
            </div>
            <div className="md-analytics-kpi">
              <small>Ativos em 7 dias (WAU)</small>
              <strong>{fmt(d.activity?.wau)}</strong>
              <em>Contas únicas</em>
            </div>
            <div className="md-analytics-kpi">
              <small>Ativos em 30 dias (MAU)</small>
              <strong>{fmt(d.activity?.mau)}</strong>
              <em>Contas únicas</em>
            </div>
            <div className="md-analytics-kpi">
              <small>Duelos finalizados</small>
              <strong>{fmt(d.duels?.finished)}</strong>
              <em>{fmt(d.duels?.rankedFinished)} ranqueados</em>
            </div>
            <div className="md-analytics-kpi">
              <small>Compras na loja</small>
              <strong>
                {fmt((d.sales ?? []).reduce((a, x) => a + Number(x.orders || 0), 0))}
              </strong>
              <em>Últimos {d.days ?? days} dias</em>
            </div>
          </>
        ) : null}
      </div>

      <div className="md-analytics-grid">
        <article className="tile">
          <h2>Jogadores e retenção</h2>
          <div id="md-analytics-retention">
            {d ? (
              <>
                <div className="md-analytics-row">
                  <span>Ativos no período</span>
                  <strong>{fmt(d.activity?.periodActive)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Coorte observada</span>
                  <strong>{fmt(d.retention?.cohort)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Retenção D1</span>
                  <strong>{pct(d.retention?.returnedD1, d.retention?.cohort)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Retenção D7</span>
                  <strong>{pct(d.retention?.returnedD7, d.retention?.cohort)}</strong>
                </div>
                <p className="md-analytics-note">
                  A retenção começa a ser medida nesta versão. Coortes precisam completar 7 dias
                  para entrar no relatório.
                </p>
              </>
            ) : null}
          </div>
        </article>

        <article className="tile">
          <h2>Duelos e desempenho</h2>
          <div id="md-analytics-duels">
            {d ? (
              <>
                <div className="md-analytics-row">
                  <span>Iniciados</span>
                  <strong>{fmt(d.duels?.started)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Concluídos</span>
                  <strong>{fmt(d.duels?.finished)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Abandonados</span>
                  <strong>{fmt(d.duels?.abandoned)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Taxa de conclusão</span>
                  <strong>{pct(d.duels?.finished, d.duels?.started)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Duração média (min)</span>
                  <strong>{d.duels?.avgMinutes == null ? '—' : fmt(d.duels.avgMinutes)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Empates registrados</span>
                  <strong>{fmt(d.results?.draws)}</strong>
                </div>
              </>
            ) : null}
          </div>
        </article>

        <article className="tile md-analytics-wide">
          <h2>Evolução de duelos</h2>
          <div
            id="md-analytics-duel-chart"
            className="md-analytics-chart"
            aria-label="Série diária de duelos iniciados e concluídos"
          >
            {!d ? null : !(d.duelTrend ?? []).length ? (
              <p className="md-analytics-empty">Nenhum duelo registrado no período.</p>
            ) : (
              d.duelTrend.map((day) => {
                const v = Number(day.started || 0);
                const h = Math.min(10, Math.round((v / maxTrend) * 10));
                return (
                  <div key={day.day} className="md-analytics-bar-cell">
                    <div
                      className={`md-analytics-bar md-analytics-h-${h}`}
                      title={`${day.day}: ${fmt(day.started)} iniciados, ${fmt(day.finished)} finalizados`}
                    />
                    <small>{String(day.day).slice(5)}</small>
                  </div>
                );
              })
            )}
          </div>
        </article>

        <article className="tile">
          <h2>Atividade da loja</h2>
          <div id="md-analytics-sales">
            {d ? (
              <>
                {!(d.sales ?? []).length ? (
                  <p className="md-analytics-empty">Nenhuma compra registrada.</p>
                ) : (
                  d.sales.map((x) => (
                    <div key={x.actionType} className="md-analytics-row">
                      <span>{SALE_NAMES[x.actionType] || x.actionType}</span>
                      <strong>{fmt(x.orders)} compras</strong>
                    </div>
                  ))
                )}
                <div className="md-analytics-row">
                  <span>Ouro gasto</span>
                  <strong>
                    {fmt((d.sales ?? []).reduce((a, x) => a + Number(x.gold || 0), 0))}
                  </strong>
                </div>
                <div className="md-analytics-row">
                  <span>Diamantes gastos</span>
                  <strong>
                    {fmt((d.sales ?? []).reduce((a, x) => a + Number(x.diamonds || 0), 0))}
                  </strong>
                </div>
              </>
            ) : null}
          </div>
        </article>

        <article className="tile">
          <h2>Pagamentos de Diamantes</h2>
          <div id="md-analytics-payments">
            {d ? (
              <>
                <div className="md-analytics-row">
                  <span>Pedidos de recarga</span>
                  <strong>{fmt(d.payments?.orders)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Aprovados</span>
                  <strong>{fmt(d.payments?.approved)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Creditados</span>
                  <strong>{fmt(d.payments?.credited)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Em revisão</span>
                  <strong>{fmt(d.payments?.reviewRequired)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Valor aprovado e creditado (R$)</span>
                  <strong>
                    {(Number(d.payments?.creditedCents || 0) / 100).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </strong>
                </div>
              </>
            ) : null}
          </div>
        </article>

        <article className="tile md-analytics-wide">
          <h2>Monitoramento de erros</h2>
          <div id="md-analytics-errors">
            {d ? (
              <>
                <div className="md-analytics-row">
                  <span>Falhas 5xx</span>
                  <strong>{fmt(d.errors?.total5xx)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Rejeições 4xx observadas</span>
                  <strong>{fmt(d.errors?.total4xx)}</strong>
                </div>
                <div className="md-analytics-row">
                  <span>Processo iniciado</span>
                  <strong>
                    {d.errors?.startedAt
                      ? new Date(d.errors.startedAt).toLocaleString('pt-BR')
                      : '—'}
                  </strong>
                </div>
                <div className="md-analytics-row">
                  <span>Último erro 5xx</span>
                  <strong>
                    {d.errors?.lastErrorAt
                      ? new Date(d.errors.lastErrorAt).toLocaleString('pt-BR')
                      : 'Não registrado'}
                  </strong>
                </div>
                {(d.errors?.groups ?? []).slice(0, 8).map((x) => (
                  <div key={`${x.category}-${x.route}`} className="md-analytics-row">
                    <span>
                      {x.category} · {x.route}
                    </span>
                    <strong>{fmt(x.count)}</strong>
                  </div>
                ))}
              </>
            ) : null}
          </div>
        </article>
      </div>

      <details className="md-analytics-notes">
        <summary>Como esses indicadores são calculados</summary>
        <div id="md-analytics-methodology">
          {Object.entries(d?.methodology ?? {}).map(([key, value]) => (
            <p key={key} className="md-analytics-note">
              <strong>{key.toUpperCase()}: </strong>
              {String(value)}
            </p>
          ))}
        </div>
      </details>
    </section>
  );
}
