import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { Fragment } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { fetchAdminLive } from '@/features/admin/services/admin.service';

const STATUS_NAMES: Record<string, string> = {
  dueling: 'Em duelo',
  janken: 'No jokepô',
  queue: 'Na fila',
  online: 'Online',
};

const MODES: Record<string, string> = {
  ranked: 'Ranqueado',
  casual: 'Casual',
  tournament: 'Torneio',
};

function formatTime(iso?: string): string {
  return iso ? new Date(iso).toLocaleTimeString('pt-BR') : '';
}

export default function LiveMonitorTab() {
  const query = useQuery({
    queryKey: queryKeys.admin.live,
    queryFn: fetchAdminLive,
    staleTime: CACHE_TIMES.REALTIME.staleTime,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });

  const data = query.data;
  const totals = data?.totals;
  const players = data?.players ?? [];
  const duels = data?.duels ?? [];
  const truncated = data?.truncated ?? {};

  return (
    <section id="panel-live" className="panel active" aria-labelledby="live-title">
      <div className="hero compact">
        <span className="eyebrow">CENTRAL PEGASUS · MONITORAMENTO</span>
        <h1 id="live-title">
          Arena <em>ao vivo.</em>
        </h1>
        <p>
          Jogadores com conexão ativa e duelos em andamento neste servidor. Informações atualizadas
          automaticamente a cada 5 segundos, sem acesso às cartas privadas dos jogadores.
        </p>
      </div>

      <div className="md-live-toolbar">
        <span className="md-live-indicator">
          <span
            className={`md-live-dot${query.isError ? ' error' : ''}`}
            aria-hidden="true"
          />
          <span id="md-live-connection">
            {query.isError
              ? 'Sem atualização'
              : data
                ? 'Monitor ativo · 5 s'
                : 'Preparando monitor…'}
          </span>
        </span>
        <span id="md-live-updated">
          {data?.generatedAt ? `Atualizado às ${formatTime(data.generatedAt)}` : '—'}
        </span>
        <button
          type="button"
          className="secondary"
          id="md-live-reload"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          ↻ Atualizar agora
        </button>
      </div>

      <p id="md-live-error" className="md-live-error" role="alert" hidden={!query.isError}>
        {query.isError
          ? `Não foi possível atualizar o monitor: ${query.error instanceof Error ? query.error.message : 'Erro de conexão'}`
          : ''}
      </p>

      <div className="md-live-metrics" aria-live="polite">
        <div className="md-live-stat">
          <small>Jogadores online</small>
          <strong id="md-live-online">
            {totals ? Number(totals.online || 0).toLocaleString('pt-BR') : '—'}
          </strong>
          <span>Contas únicas conectadas</span>
        </div>
        <div className="md-live-stat">
          <small>Duelos ao vivo</small>
          <strong id="md-live-duels">
            {totals ? Number(totals.activeDuels || 0).toLocaleString('pt-BR') : '—'}
          </strong>
          <span>Partidas realmente ativas</span>
        </div>
        <div className="md-live-stat">
          <small>Jogadores em duelo</small>
          <strong id="md-live-playing">
            {totals ? Number(totals.inDuel || 0).toLocaleString('pt-BR') : '—'}
          </strong>
          <span>Contas conectadas e vinculadas a partidas</span>
        </div>
        <div className="md-live-stat">
          <small>Na fila / Jokepô</small>
          <strong id="md-live-queue">
            {totals ? `${Number(totals.queue || 0)} / ${Number(totals.janken || 0)}` : '—'}
          </strong>
          <span>Buscando partida / definindo turno</span>
        </div>
      </div>

      <div className="md-live-layout">
        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">PRESENÇA ONLINE</span>
              <h2>Jogadores conectados</h2>
            </div>
            <small id="md-live-players-count">
              {totals
                ? `${totals.online} online${truncated.players ? ` · primeiros ${players.length}` : ''}`
                : '—'}
            </small>
          </div>
          <div className="md-live-scroll">
            <table className="md-live-table">
              <thead>
                <tr>
                  <th>Jogador</th>
                  <th>Status</th>
                  <th>Conexões</th>
                </tr>
              </thead>
              <tbody id="md-live-players">
                {!data && query.isPending ? (
                  <tr>
                    <td colSpan={3}>Abra esta aba para acompanhar.</td>
                  </tr>
                ) : players.length === 0 ? (
                  <tr>
                    <td colSpan={3}>Nenhum jogador conectado neste momento.</td>
                  </tr>
                ) : (
                  players.map((player) => {
                    const statusKey = STATUS_NAMES[player.status] ? player.status : 'online';
                    return (
                      <tr key={player.id}>
                        <td>
                          <strong>{<PlayerName name={player.username} userId={player.id}/>}</strong>
                          <small>ID {player.id}</small>
                        </td>
                        <td>
                          <span className={`md-live-status ${statusKey}`}>
                            {STATUS_NAMES[player.status] || 'Online'}
                          </span>
                        </td>
                        <td>{player.connections}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">MOTOR DE DUELOS</span>
              <h2>Partidas em andamento</h2>
            </div>
            <small id="md-live-duels-count">
              {totals
                ? `${totals.activeDuels} ativos${truncated.duels ? ` · primeiros ${duels.length}` : ''}`
                : '—'}
            </small>
          </div>
          <div id="md-live-duel-list" className="md-live-duel-list">
            {!data && query.isPending ? (
              'Abra esta aba para acompanhar os duelos.'
            ) : !data && query.isError ? (
              'Monitor indisponível.'
            ) : duels.length === 0 ? (
              <span className="md-live-muted">Nenhum duelo em andamento neste servidor.</span>
            ) : (
              duels.map((duel) => {
                const activePlayer = duel.players.find((p) => p.id === duel.activePlayerId);
                return (
                  <article key={duel.id} className="md-live-match">
                    <div className="md-live-match-heading">
                      <strong>Duelo #{duel.id}</strong>
                      <small>{MODES[duel.mode] || 'Duelo'}</small>
                    </div>
                    <div className="md-live-competitors">
                      {duel.players.map((p, i) => (
                        <Fragment key={p.id}>
                          {i > 0 ? <span>VS</span> : null}
                          <div className="md-live-duelist">
                            <strong>{<PlayerName name={p.username} userId={p.id}/>}</strong>
                            <small>
                              ID {p.id} ·{' '}
                              {p.connected ? 'Conectado' : 'Desconectado da partida'}
                            </small>
                            <b>{Number(p.lifePoints || 0).toLocaleString('pt-BR')} PV</b>
                          </div>
                        </Fragment>
                      ))}
                    </div>
                    <div className="md-live-match-footer">
                      <span>
                        Turno {duel.turn} · {duel.phase}
                      </span>
                      <span>Vez de: {<PlayerName name={activePlayer?.username || '—'} userId={activePlayer?.id}/>}</span>
                      {duel.startedAt ? <span>Início {formatTime(duel.startedAt)}</span> : null}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </article>
      </div>

      <p className="footnote">
        Online = contas autenticadas com conexão ativa. Duelo ao vivo = estado ativo no motor deste
        processo. Uma conexão interrompida aparece como desconectada da partida; estatísticas não
        incluem duelos anteriores. Os dados são somente de leitura.
      </p>
    </section>
  );
}
