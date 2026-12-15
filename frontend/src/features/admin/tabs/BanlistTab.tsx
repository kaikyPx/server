import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchAdminBanlist,
  restoreBanlistCard,
  updateBanlistCard,
  type BanlistCardItem,
  type BanlistStatus,
} from '@/features/admin/services/admin-competitive.service';
import { usePegasusContext } from '@/features/admin/pages/PegasusPage';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const BAN_LABELS: Record<BanlistStatus, string> = {
  forbidden: 'Proibida · 0',
  limited: 'Limitada · 1',
  'semi-limited': 'Semi-limitada · 2',
  unlimited: 'Livre · 3',
};

function n(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

function BanCardItem({
  item,
  busy,
  onSave,
  onRestore,
}: {
  item: BanlistCardItem;
  busy: boolean;
  onSave: (item: BanlistCardItem, status: BanlistStatus) => void;
  onRestore: (item: BanlistCardItem) => void;
}) {
  const [status, setStatus] = useState<BanlistStatus>(item.status);

  useEffect(() => {
    setStatus(item.status);
  }, [item.status]);

  return (
    <article className="ban-card">
      <img
        src={item.imageUrl || '/assets/metaduel-emblem.svg'}
        loading="lazy"
        referrerPolicy="no-referrer"
        alt={`Arte de ${item.name}`}
      />
      <div>
        <strong>{item.name}</strong>
        <small>
          ID {item.id} · Padrão: {BAN_LABELS[item.originalStatus] || item.originalStatus}
          {item.customized ? ' · Personalizada' : ''}
        </small>
        <div className="ban-actions">
          <select
            aria-label={`Restrição de ${item.name}`}
            value={status}
            disabled={busy || item.locked}
            onChange={(e) => setStatus(e.target.value as BanlistStatus)}
          >
            {(Object.keys(BAN_LABELS) as BanlistStatus[]).map((key) => (
              <option key={key} value={key}>
                {BAN_LABELS[key]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="save"
            disabled={busy || item.locked}
            onClick={async () => {
              if (
                !await confirmDialog(
                  `Alterar ${item.name} para ${BAN_LABELS[status]}? A mudança valerá para validações futuras de decks.`,
                )
              ) {
                return;
              }
              onSave(item, status);
            }}
          >
            Salvar
          </button>
          <button
            type="button"
            disabled={busy || item.locked || !item.customized}
            onClick={() => onRestore(item)}
          >
            Restaurar
          </button>
        </div>
      </div>
    </article>
  );
}

export default function BanlistTab() {
  const qc = useQueryClient();
  const { setGlobalMessage } = usePegasusContext();
  const [queryInput, setQueryInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin', 'banlist', appliedQuery, page],
    queryFn: () => fetchAdminBanlist(appliedQuery, page),
  });

  useEffect(() => {
    if (query.isError) {
      setGlobalMessage(
        query.error instanceof Error ? query.error.message : 'Não foi possível carregar as cartas.',
        true,
      );
    }
  }, [query.isError, query.error, setGlobalMessage]);

  const saveMutation = useMutation({
    mutationFn: ({ item, status }: { item: BanlistCardItem; status: BanlistStatus }) =>
      updateBanlistCard(item.id, status),
    onSuccess: async (_, variables) => {
      setGlobalMessage(`${variables.item.name} atualizado.`, false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'banlist'] }),
        qc.invalidateQueries({ queryKey: ['cards', 'banlist'] }),
        qc.invalidateQueries({ queryKey: ['home', 'overview'] }),
      ]);
    },
    onError: (err) => {
      setGlobalMessage(
        err instanceof ApiError ? err.message : 'Erro ao atualizar carta.',
        true,
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (item: BanlistCardItem) => restoreBanlistCard(item.id),
    onSuccess: async (_, item) => {
      setGlobalMessage(`${item.name} restaurado.`, false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'banlist'] }),
        qc.invalidateQueries({ queryKey: ['cards', 'banlist'] }),
        qc.invalidateQueries({ queryKey: ['home', 'overview'] }),
      ]);
    },
    onError: (err) => {
      setGlobalMessage(
        err instanceof ApiError ? err.message : 'Erro ao restaurar carta.',
        true,
      );
    },
  });

  const cards = query.data?.cards ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 30));

  function handleSearch() {
    setPage(1);
    setAppliedQuery(queryInput.trim());
  }

  return (
    <section id="panel-banlist" className="panel active" aria-labelledby="banlist-title">
      <div className="hero compact">
        <span className="eyebrow">REGRAS / EQUILÍBRIO</span>
        <h1 id="banlist-title">
          Controle da <em>banlist.</em>
        </h1>
        <p>
          Escolha o limite de cópias permitido por carta. As alterações passam a valer para novos
          salvamentos e entrada em duelos e torneios. Decks existentes não serão apagados.
        </p>
      </div>

      <div className="toolbar">
        <label className="grow">
          Buscar cartas{' '}
          <input
            type="search"
            id="ban-query"
            maxLength={100}
            placeholder="Nome da carta ou ID oficial"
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
        <button type="button" id="ban-search" className="primary" onClick={handleSearch}>
          Pesquisar
        </button>
      </div>

      <div className="tile">
        <div className="tile-head">
          <h2>Cartas do catálogo</h2>
          <span id="ban-count">
            {query.isPending ? 'Carregando…' : `${n(total)} cartas habilitadas`}
          </span>
        </div>

        <div id="ban-cards" className="ban-grid">
          {query.isPending ? (
            'Carregando cartas…'
          ) : query.isError ? (
            'Não foi possível carregar as cartas.'
          ) : cards.length === 0 ? (
            'Nenhuma carta encontrada.'
          ) : (
            cards.map((card) => (
              <BanCardItem
                key={card.id}
                item={card}
                busy={saveMutation.isPending || restoreMutation.isPending}
                onSave={(target, status) => saveMutation.mutate({ item: target, status })}
                onRestore={(target) => restoreMutation.mutate(target)}
              />
            ))
          )}
        </div>

        <div className="pagination">
          <button
            type="button"
            id="ban-prev"
            className="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Anterior
          </button>
          <span id="ban-page">
            Página {page} de {totalPages}
          </span>
          <button
            type="button"
            id="ban-next"
            className="secondary"
            disabled={page * 30 >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima →
          </button>
        </div>
      </div>

      <p className="footnote">
        Proibida: 0 cópias · Limitada: 1 · Semi-limitada: 2 · Livre: 3. Imperial Order permanece
        proibida por política do jogo.
      </p>
    </section>
  );
}
