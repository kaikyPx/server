import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useState } from 'react';
import { AdminCreateAccount } from '@/features/admin/components/AdminCreateAccount';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  adjustPlayerResources,
  fetchAdminPlayerDetail,
  fetchAdminPlayers,
  resetPlayerPassword,
} from '@/features/admin/services/admin-competitive.service';
import { notifyAdmin } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const LABELS: Record<string, string> = {
  coins: 'Ouro',
  diamonds: 'Diamantes',
  tournament_chips: 'Chips',
  pack_opening: 'Abertura de booster',
  single_card_purchase: 'Compra de carta',
  structure_deck_purchase: 'Compra de deck',
  admin_resource_adjustment: 'Ajuste administrativo',
};

function fmt(value: number | string | bigint | null | undefined): string {
  try {
    return BigInt(value || 0).toLocaleString('pt-BR');
  } catch {
    return '—';
  }
}

function date(value?: string | null): string {
  return value ? new Date(value).toLocaleString('pt-BR') : '—';
}

function newKey(): string {
  if (typeof window !== 'undefined') {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    if (window.crypto?.getRandomValues) {
      const bytes = new Uint8Array(24);
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
}

export default function PlayersTab() {
  const qc = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Resource form
  const [currency, setCurrency] = useState<'coins' | 'diamonds' | 'tournament_chips'>('coins');
  const [operation, setOperation] = useState<'add' | 'remove'>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [opMsg, setOpMsg] = useState<{ text: string; error: boolean }>({ text: '', error: false });

  // Password form
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [pwReason, setPwReason] = useState('');
  const [pwMsg, setPwMsg] = useState<{ text: string; error: boolean }>({ text: '', error: false });

  const listQuery = useQuery({
    queryKey: ['admin', 'players', appliedQuery, page],
    queryFn: () => fetchAdminPlayers(appliedQuery, page),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'player', selectedId],
    queryFn: () => fetchAdminPlayerDetail(selectedId!),
    enabled: selectedId !== null,
  });

  const resourceMutation = useMutation({
    mutationFn: () =>
      adjustPlayerResources(selectedId!, {
        currency,
        operation,
        amount: Number(amount),
        reason: reason.trim(),
        requestKey: newKey(),
      }),
    onMutate: () => {
      notifyAdmin({ text: 'Registrando alteração…', error: false });
    },
    onSuccess: async (r) => {
      setAmount('');
      setReason('');
      notifyAdmin({
        text: `Operação #${r.actionId} registrada: ${fmt(r.before)} → ${fmt(r.after)} ${LABELS[r.currency] || r.currency}.`,
        error: false,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'players'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'player', selectedId] }),
      ]);
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao registrar alteração.',
        error: true,
      });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      resetPlayerPassword(selectedId!, {
        newPassword,
        adminPassword,
        reason: pwReason.trim(),
      }),
    onMutate: () => {
      notifyAdmin({ text: 'Redefinindo senha…', error: false });
    },
    onSuccess: (res) => {
      setNewPassword('');
      setConfirmPassword('');
      setAdminPassword('');
      setPwReason('');
      notifyAdmin({
        text: res.message || 'Senha redefinida com sucesso.',
        error: false,
      });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao redefinir senha.',
        error: true,
      });
    },
  });

  function handleSelectPlayer(id: number) {
    setSelectedId(id);
    setOpMsg({ text: '', error: false });
    setPwMsg({ text: '', error: false });
    setNewPassword('');
    setConfirmPassword('');
    setAdminPassword('');
    setPwReason('');
  }

  const players = listQuery.data?.players ?? [];
  const total = listQuery.data?.total ?? 0;
  const pageSize = listQuery.data?.pageSize ?? 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const detail = detailQuery.data;
  const p = detail?.player;
  const s = detail?.stats;

  const validAvatar =
    p?.avatarUrl && /^\/uploads\/avatars\/[A-Za-z0-9_-]+\.(?:png|jpg|webp|gif)$/.test(p.avatarUrl)
      ? p.avatarUrl
      : null;

  return (
    <section id="panel-players" className="panel active" aria-labelledby="players-title">
      <div className="hero compact">
        <span className="eyebrow">GESTÃO / CONTAS</span>
        <h1 id="players-title">
          Duelistas do <em>reino.</em>
        </h1>
        <p>
          Consulte IDs, nomes, contatos, classificação, coleção e histórico. Credite ou retire
          recursos manualmente com confirmação e auditoria de operações.
        </p>
      </div>

      <AdminCreateAccount onCreated={id=>{setSearchInput(String(id));setAppliedQuery(String(id));setPage(1);handleSelectPlayer(id);}}/>
      <form
        id="player-search-form"
        className="toolbar player-search"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setAppliedQuery(searchInput.trim());
        }}
      >
        <label className="grow">
          Buscar jogador{' '}
          <input
            id="player-query"
            type="search"
            maxLength={80}
            placeholder="Nome, ID ou e-mail"
            aria-label="Buscar jogador"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </label>
        <button type="submit" className="primary">
          Buscar
        </button>
        <button
          type="button"
          id="player-clear"
          className="secondary"
          onClick={() => {
            setSearchInput('');
            setPage(1);
            setAppliedQuery('');
          }}
        >
          Limpar
        </button>
      </form>

      <div className="player-admin-layout">
        <article className="tile player-directory">
          <div className="tile-head">
            <div>
              <span className="eyebrow">CADASTRO</span>
              <h2>Jogadores</h2>
            </div>
            <small id="player-count">{listQuery.data ? `${fmt(total)} registrados` : '—'}</small>
          </div>
          <div className="player-table-scroll">
            <table className="player-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Jogador</th>
                  <th>Rating</th>
                  <th>Saldo</th>
                  <th />
                </tr>
              </thead>
              <tbody id="player-list">
                {listQuery.isPending ? (
                  <tr>
                    <td colSpan={5}>Carregando jogadores…</td>
                  </tr>
                ) : players.length === 0 ? (
                  <tr>
                    <td colSpan={5}>Nenhum jogador encontrado.</td>
                  </tr>
                ) : (
                  players.map((pl) => (
                    <tr key={pl.id} className={pl.id === selectedId ? 'current' : undefined}>
                      <td className="player-id">#{pl.id}</td>
                      <td>
                        <strong>{<PlayerName name={pl.name} userId={pl.id}/>}</strong>
                        <small>{pl.email}</small>
                      </td>
                      <td>{fmt(pl.rating)}</td>
                      <td>
                        <strong>{fmt(pl.coins)} Ouro</strong>
                        <small>{fmt(pl.diamonds)} Diamantes</small>
                      </td>
                      <td>
                        <button
                          type="button"
                          aria-label={`Ver jogador ${pl.name}, ID ${pl.id}`}
                          onClick={() => handleSelectPlayer(pl.id)}
                        >
                          Ver
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="pagination">
            <button
              type="button"
              id="player-prev"
              className="secondary"
              disabled={page <= 1}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              ← Anterior
            </button>
            <span id="player-page">
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              id="player-next"
              className="secondary"
              disabled={page * pageSize >= total}
              onClick={() => setPage((prev) => prev + 1)}
            >
              Próxima →
            </button>
          </div>
        </article>

        <article className="tile player-inspector">
          <div id="player-empty" className="player-empty" hidden={Boolean(selectedId && p)}>
            <span className="player-empty-icon">♛</span>
            <h2>Selecione um duelista</h2>
            <p>Escolha uma conta para visualizar seus recursos, estatísticas e movimentações.</p>
          </div>

          <div id="player-detail" hidden={!selectedId || !p}>
            {p ? (
              <>
                <div className="player-detail-head">
                  <div className="player-avatar" id="player-avatar">
                    {validAvatar ? <img src={validAvatar} alt={`Avatar de ${p.name}`} /> : '♟'}
                  </div>
                  <div className="player-heading">
                    <span className="eyebrow">CONTA SELECIONADA</span>
                    <h2 id="player-name">{<PlayerName name={p.name} userId={p.id}/>}</h2>
                    <p id="player-identification">
                      ID #{p.id} · {p.email} · Cadastro {date(p.createdAt)}
                    </p>
                    <a
                      id="player-profile"
                      href={`/profile/${encodeURIComponent(p.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver perfil público ↗
                    </a>
                  </div>
                </div>

                <div className="player-balance-grid" id="player-balances">
                  <div className="player-balance">
                    <small>Ouro</small>
                    <strong>{fmt(p.coins)}</strong>
                  </div>
                  <div className="player-balance">
                    <small>Diamantes</small>
                    <strong>{fmt(p.diamonds)}</strong>
                  </div>
                  <div className="player-balance">
                    <small>Chips de Torneio</small>
                    <strong>{fmt(p.tournamentChips)}</strong>
                  </div>
                </div>

                <div className="player-stats" id="player-stats">
                  <div className="player-stat">
                    <strong>{fmt(p.rating)}</strong>
                    <small>Rating</small>
                  </div>
                  <div className="player-stat">
                    <strong>{fmt(s?.decks)}</strong>
                    <small>Decks</small>
                  </div>
                  <div className="player-stat">
                    <strong>{fmt(s?.uniqueCards)}</strong>
                    <small>Cartas distintas</small>
                  </div>
                  <div className="player-stat">
                    <strong>{fmt(s?.totalCards)}</strong>
                    <small>Cópias de cartas</small>
                  </div>
                  <div className="player-stat">
                    <strong>{fmt(s?.finished)}</strong>
                    <small>Duelos finalizados</small>
                  </div>
                  <div className="player-stat">
                    <strong>{fmt(s?.wins)}</strong>
                    <small>Vitórias</small>
                  </div>
                </div>

                <form
                  id="player-resource-form"
                  className="player-resource-form"
                  autoComplete="off"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const numAmount = Number(amount);
                    const trimmedReason = reason.trim();
                    if (
                      !Number.isSafeInteger(numAmount) ||
                      numAmount < 1 ||
                      numAmount > 1000000000 ||
                      trimmedReason.length < 5 ||
                      trimmedReason.length > 200
                    ) {
                      notifyAdmin({ text: 'Quantidade ou motivo inválidos.', error: true });
                      return;
                    }
                    if (
                      !await confirmDialog(
                        `${operation === 'add' ? 'Adicionar' : 'Remover'} ${fmt(numAmount)} ${LABELS[currency]} ${operation === 'add' ? 'para' : 'de'} ${p.name} (ID ${p.id})?\nMotivo: ${trimmedReason}`,
                      )
                    ) {
                      return;
                    }
                    resourceMutation.mutate();
                  }}
                >
                  <h3>Gerenciar recursos</h3>
                  <p className="footnote">
                    Saldos reais da conta. Cada concessão ou retirada é registrada com ID do
                    operador, valor anterior, valor novo e justificativa.
                  </p>
                  <div className="player-resource-fields">
                    <label>
                      Recurso{' '}
                      <select
                        id="player-currency"
                        required
                        value={currency}
                        onChange={(e) =>
                          setCurrency(e.target.value as 'coins' | 'diamonds' | 'tournament_chips')
                        }
                      >
                        <option value="coins">Ouro</option>
                        <option value="diamonds">Diamantes</option>
                        <option value="tournament_chips">Chips de Torneio</option>
                      </select>
                    </label>
                    <label>
                      Operação{' '}
                      <select
                        id="player-operation"
                        required
                        value={operation}
                        onChange={(e) => setOperation(e.target.value as 'add' | 'remove')}
                      >
                        <option value="add">Adicionar (+)</option>
                        <option value="remove">Remover (−)</option>
                      </select>
                    </label>
                    <label>
                      Quantidade{' '}
                      <input
                        id="player-amount"
                        type="number"
                        min={1}
                        max={1000000000}
                        step={1}
                        required
                        placeholder="Ex.: 5000"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </label>
                    <label className="player-full">
                      Motivo (obrigatório){' '}
                      <textarea
                        id="player-reason"
                        rows={2}
                        required
                        minLength={5}
                        maxLength={200}
                        placeholder="Ex.: Recompensa de evento ou correção de saldo"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                  </div>
                  <button
                    id="player-submit"
                    className="primary"
                    type="submit"
                    disabled={resourceMutation.isPending}
                  >
                    Aplicar alteração
                  </button>
                </form>

                <p
                  id="player-operation-message"
                  className={`player-operation-message${opMsg.error ? ' error' : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  {opMsg.text}
                </p>

                <form
                  id="player-password-form"
                  className="player-resource-form player-password-form"
                  autoComplete="off"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const trimmedReason = pwReason.trim();
                    if (
                      !newPassword ||
                      newPassword.length < 8 ||
                      newPassword.length > 72 ||
                      newPassword !== confirmPassword ||
                      trimmedReason.length < 5
                    ) {
                      notifyAdmin({
                        text: 'Confira a nova senha, a confirmação e o motivo.',
                        error: true,
                      });
                      return;
                    }
                    if (
                      !await confirmDialog(
                        `Redefinir a senha de ${p.name} (ID ${p.id})? Isso encerrará as sessões existentes dessa conta.`,
                      )
                    ) {
                      return;
                    }
                    passwordMutation.mutate();
                  }}
                >
                  <h3>Redefinir senha da conta</h3>
                  <p className="footnote">
                    A senha atual do jogador não é exibida nem recuperável. Você define uma nova
                    senha. A conta precisará entrar novamente em todos os dispositivos.
                  </p>
                  <div className="player-resource-fields">
                    <label className="player-full">
                      Nova senha do jogador{' '}
                      <input
                        id="player-new-password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={72}
                        required
                        placeholder="8 a 72 caracteres"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </label>
                    <label className="player-full">
                      Confirmar nova senha{' '}
                      <input
                        id="player-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={72}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </label>
                    <label className="player-full">
                      Sua senha de administrador{' '}
                      <input
                        id="player-admin-password"
                        type="password"
                        autoComplete="current-password"
                        required
                        placeholder="Confirme sua identidade"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                      />
                    </label>
                    <label className="player-full">
                      Justificativa{' '}
                      <textarea
                        id="player-password-reason"
                        required
                        minLength={5}
                        maxLength={200}
                        rows={2}
                        placeholder="Ex.: Solicitação verificada pelo suporte"
                        value={pwReason}
                        onChange={(e) => setPwReason(e.target.value)}
                      />
                    </label>
                  </div>
                  <button
                    id="player-password-submit"
                    className="primary"
                    type="submit"
                    disabled={passwordMutation.isPending}
                  >
                    Trocar senha do jogador
                  </button>
                  <p
                    id="player-password-message"
                    className={`player-operation-message${pwMsg.error ? ' error' : ''}`}
                    role="status"
                    aria-live="polite"
                  >
                    {pwMsg.text}
                  </p>
                </form>

                <details className="player-history" open>
                  <summary>
                    Auditoria administrativa{' '}
                    <small id="player-audit-count">
                      ({(detail?.adjustments ?? []).length} últimas)
                    </small>
                  </summary>
                  <div id="player-audit" className="player-history-list">
                    {!(detail?.adjustments ?? []).length ? (
                      <p className="footnote">Nenhum registro disponível.</p>
                    ) : (
                      (detail?.adjustments ?? []).map((a) => {
                        const isPos = BigInt(a.delta || 0) > 0n;
                        return (
                          <div key={a.id} className="player-history-item">
                            <strong>
                              {isPos ? '+' : ''}
                              {fmt(a.delta)} {LABELS[a.resource] || a.resource} · {<PlayerName name={a.adminName}/>}
                            </strong>
                            <small>
                              {date(a.createdAt)} · ID da ação #{a.id} · {fmt(a.before)} →{' '}
                              {fmt(a.after)} · {a.reason}
                            </small>
                          </div>
                        );
                      })
                    )}
                  </div>
                </details>

                <details className="player-history">
                  <summary>Movimentações recentes da economia</summary>
                  <div id="player-economy" className="player-history-list">
                    {!(detail?.economy ?? []).length ? (
                      <p className="footnote">Nenhum registro disponível.</p>
                    ) : (
                      (detail?.economy ?? []).map((e) => (
                        <div key={e.id} className="player-history-item">
                          <strong>
                            {LABELS[e.actionType] || e.actionType} · #{e.id}
                          </strong>
                          <small>
                            {date(e.createdAt)} · Ouro {fmt(e.coins)} · Diamantes {fmt(e.diamonds)}{' '}
                            · Chips {fmt(e.tournamentChips)}
                            {e.cardId ? ` · Carta #${e.cardId}` : ''}
                          </small>
                        </div>
                      ))
                    )}
                  </div>
                </details>
              </>
            ) : null}
          </div>
        </article>
      </div>

      <p
        id="player-list-message"
        className={`global-message${listQuery.isError ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {listQuery.isPending
          ? 'Carregando jogadores…'
          : listQuery.isError
            ? listQuery.error instanceof Error
              ? listQuery.error.message
              : 'Erro ao carregar jogadores.'
            : ''}
      </p>
    </section>
  );
}
