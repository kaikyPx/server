import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES } from '@/lib/queryClient';
import { fetchAdminOverview } from '@/features/admin/services/admin.service';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';

const SALE_TYPES: Record<string, string> = {
  pack_opening: 'Boosters abertos',
  single_card_purchase: 'Cartas avulsas',
  structure_deck_purchase: 'Decks estruturais',
};

function fmt(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

export default function OverviewTab() {
  const { setGlobalMessage, setServerTime } = usePegasusContext();
  const [days, setDays] = useState(30);

  const query = useQuery({
    queryKey: ['admin', 'overview', days],
    queryFn: () => fetchAdminOverview(days),
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const d = query.data;

  useEffect(() => {
    if (query.isPending) {
      setGlobalMessage('Carregando indicadores…', false);
    } else if (query.isError) {
      setGlobalMessage(
        query.error instanceof Error ? query.error.message : 'Estatísticas indisponíveis.',
        true,
      );
    } else if (d) {
      setGlobalMessage('', false);
      setServerTime(`Atualizado ${new Date(d.generatedAt).toLocaleString('pt-BR')}`);
    }
  }, [query.isPending, query.isError, query.error, d, setGlobalMessage, setServerTime]);

  const maxDuelTrend = Math.max(1, ...(d?.duelTrend ?? []).map((x) => Number(x.total || 0)));

  return (
    <section id="panel-overview" className="panel active" aria-labelledby="overview-title">
      <div className="hero">
        <span className="eyebrow">VISÃO ESTRATÉGICA</span>
        <h1 id="overview-title">
          O reino em <em>números.</em>
        </h1>
        <p>
          Acompanhe jogadores, duelos, economia, torneios e o metagame. As métricas vêm dos
          registros reais do banco de dados.
        </p>
      </div>

      <div className="toolbar">
        <label>
          Período{' '}
          <select
            id="period"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
          </select>
        </label>
        <span>
          Os indicadores gerais são acumulados; atividade e vendas respeitam o período selecionado.
        </span>
      </div>

      <div className="metrics" id="metrics">
        {query.isPending ? (
          <div className="loading">Carregando estatísticas…</div>
        ) : query.isError || !d ? (
          <div className="loading">Estatísticas indisponíveis.</div>
        ) : (
          <>
            <article className="metric">
              <small>Jogadores registrados</small>
              <strong>{fmt(d.players?.total)}</strong>
              <em>{fmt(d.players?.new_users)} novos no período</em>
            </article>
            <article className="metric">
              <small>Duelos finalizados</small>
              <strong>{fmt(d.duels?.completed)}</strong>
              <em>{fmt(d.duels?.recent_finished)} finalizados no período</em>
            </article>
            <article className="metric">
              <small>Duelos ranqueados</small>
              <strong>{fmt(d.duels?.ranked)}</strong>
              <em>{fmt(d.duels?.active)} em andamento agora</em>
            </article>
            <article className="metric">
              <small>Cartas habilitadas</small>
              <strong>{fmt(d.cards?.active)}</strong>
              <em>{fmt(d.cards?.total)} no catálogo</em>
            </article>
            <article className="metric">
              <small>Torneios</small>
              <strong>{fmt(d.tournaments?.total)}</strong>
              <em>
                {fmt(d.tournaments?.scheduled)} agendados · {fmt(d.tournaments?.live)} ao vivo
              </em>
            </article>
            <article className="metric">
              <small>Duelo / período</small>
              <strong>{fmt(d.duels?.recent)}</strong>
              <em>Últimos {d.periodDays ?? days} dias</em>
            </article>
            <article className="metric">
              <small>Ouro gasto na loja</small>
              <strong>
                {fmt((d.sales ?? []).reduce((sum, s) => sum + Number(s.goldSpent || 0), 0))}
              </strong>
              <em>Últimos {d.periodDays ?? days} dias</em>
            </article>
            <article className="metric">
              <small>Pedidos na loja</small>
              <strong>
                {fmt((d.sales ?? []).reduce((sum, s) => sum + Number(s.transactions || 0), 0))}
              </strong>
              <em>Últimos {d.periodDays ?? days} dias</em>
            </article>
          </>
        )}
      </div>

      <div className="dashboard-grid">
        <article className="tile wide">
          <div className="tile-head">
            <div>
              <span className="eyebrow">ATIVIDADE COMPETITIVA</span>
              <h2>Duelos por dia</h2>
            </div>
            <small>Iniciados / finalizados</small>
          </div>
          <div id="duel-trend" className="chart-bars">
            {!d || !(d.duelTrend ?? []).length ? (
              <div className="loading">Sem registros no período.</div>
            ) : (
              d.duelTrend.map((x) => {
                const heightLevel = Math.max(
                  1,
                  Math.round((Number(x.total || 0) / maxDuelTrend) * 10),
                );
                return (
                  <div
                    key={x.day}
                    className="chart-day"
                    title={`${x.day}: ${x.total} iniciados, ${x.finished} finalizados`}
                  >
                    <div className={`bar bar-height-${heightLevel}`} />
                    <small>{String(x.day).slice(5)}</small>
                  </div>
                );
              })
            )}
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">ECONOMIA</span>
              <h2>Movimento da loja</h2>
            </div>
          </div>
          <div id="store-activity" className="stack">
            {!d || !(d.sales ?? []).length ? (
              <div className="loading">Sem registros no período.</div>
            ) : (
              d.sales.map((s) => (
                <div key={s.type} className="store-row">
                  <strong>{SALE_TYPES[s.type] || s.type}</strong>
                  <span>
                    {fmt(s.transactions)} compras · {fmt(s.units)} cartas/itens registrados ·{' '}
                    {fmt(s.goldSpent)} Ouro · {fmt(s.diamondsSpent)} Diamantes · {fmt(s.chipsSpent)}{' '}
                    Chips
                  </span>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">META DO GAME</span>
              <h2>Cartas mais usadas</h2>
            </div>
            <small>Frequência em decks salvos</small>
          </div>
          <div id="top-cards" className="rank-list">
            {!d || !(d.topCards ?? []).length ? (
              <div className="loading">Sem registros no período.</div>
            ) : (
              d.topCards.map((r, i) => (
                <div key={r.id} className="rank-row">
                  <span className="rank-index">{i + 1}</span>
                  {r.imageUrl ? (
                    <img loading="lazy" referrerPolicy="no-referrer" src={r.imageUrl} alt="" />
                  ) : null}
                  <div className="rank-name">
                    <strong>{r.name}</strong>
                    <small>{fmt(r.copies)} cópias em decks salvos</small>
                  </div>
                  <b className="rank-val">{fmt(r.decks)} decks</b>
                </div>
              ))
            )}
          </div>
          <p className="footnote">
            Contagem de decks que incluem cada carta; não representa ativações em partidas.
          </p>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">BOOSTERS</span>
              <h2>Packs mais comprados</h2>
            </div>
          </div>
          <div id="top-packs" className="rank-list">
            {!d || !(d.topPacks ?? []).length ? (
              <div className="loading">Sem registros no período.</div>
            ) : (
              d.topPacks.map((r, i) => (
                <div key={r.slug || r.name} className="rank-row">
                  <span className="rank-index">{i + 1}</span>
                  <div className="rank-name">
                    <strong>{r.name}</strong>
                    <small>{fmt(r.packs)} boosters comprados</small>
                  </div>
                  <b className="rank-val">{fmt(r.purchases)} pedidos</b>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">MERCADO AVULSO</span>
              <h2>Cartas mais compradas</h2>
            </div>
          </div>
          <div id="top-purchased" className="rank-list">
            {!d || !(d.topPurchased ?? []).length ? (
              <div className="loading">Sem registros no período.</div>
            ) : (
              d.topPurchased.map((r, i) => (
                <div key={r.id} className="rank-row">
                  <span className="rank-index">{i + 1}</span>
                  {r.imageUrl ? (
                    <img loading="lazy" referrerPolicy="no-referrer" src={r.imageUrl} alt="" />
                  ) : null}
                  <div className="rank-name">
                    <strong>{r.name}</strong>
                    <small>{fmt(r.orders)} pedidos</small>
                  </div>
                  <b className="rank-val">{fmt(r.copies)} cópias</b>
                </div>
              ))
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
