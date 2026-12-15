import { useSearchParams } from 'react-router';
import { useLegacyStylesheets } from '@/lib/legacyStyles';
import { useRaritiesEditor } from '@/features/rarities/hooks/useRaritiesEditor';
import { RarityCardTile } from '@/features/rarities/components/RarityCardTile';
import {
  RARITY_LABEL_MAP,
  RARITY_OPTIONS,
  type CardRarity,
} from '@/features/rarities/types/rarity.types';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

interface RaritiesPageProps {
  embedded?: boolean;
}

export default function RaritiesPage({ embedded = false }: RaritiesPageProps) {
  const [searchParams] = useSearchParams();
  const isEmbedded = embedded || searchParams.get('embed') === '1';

  useLegacyStylesheets(
    embedded ? 'admin' : 'rarities',
    isEmbedded ? undefined : 'Oficina de Raridades — MetaDuel',
  );

  const {
    searchInput,
    setSearchInput,
    submitSearch,
    page,
    total,
    totalPages,
    rows,
    cardsQuery,
    goToPage,
    selectedIds,
    allPageSelected,
    toggleCardSelection,
    toggleSelectPage,
    batchRarity,
    setBatchRarity,
    confirmBatchUpdate,
    saveOneMutation,
    restoreOneMutation,
    batchMutation,
  } = useRaritiesEditor();

  const selectedCount = selectedIds.size;

  async function handleBatchClick() {
    if (!selectedCount) return;
    if (
      await confirmDialog(
        `Aplicar ${RARITY_LABEL_MAP[batchRarity]} em ${selectedCount} carta(s) selecionadas?`,
      )
    ) {
      confirmBatchUpdate();
    }
  }

  const content = (
    <>
      {!isEmbedded ? (
        <>
          <header className="top">
            <div className="brand">
              <img
                src="/assets/identity/metaduel-logo-prata-transparente.png"
                alt="MetaDuel TCG Online"
              />
              <div>
                <span>META DUEL · ARQUIVO DO TEMPLO</span>
                <strong>Oficina de Raridades</strong>
              </div>
            </div>
            <a className="back" href="/pegasus">
              ← Voltar à Central Administrativa
            </a>
          </header>

          <section className="intro">
            <span className="eyebrow">GESTÃO DO CATÁLOGO DIGITAL</span>
            <h1>
              Escolha o brilho de <em>cada carta.</em>
            </h1>
            <p>
              Defina a raridade das cartas habilitadas. A loja, os preços e os boosters comprados
              com Ouro refletem as alterações imediatamente. As cartas já obtidas pelos jogadores
              mantêm suas variantes.
            </p>
            <div className="legend" aria-label="Raridades disponíveis">
              <span className="rare-common">COMUM</span>
              <span className="rare-rare">RARA</span>
              <span className="rare-super">SUPER RARA</span>
              <span className="rare-ultra">ULTRA RARA</span>
              <span className="rare-secret">SECRETA</span>
            </div>
          </section>
        </>
      ) : null}

      <section className={embedded ? 'toolbar' : 'control'} aria-label="Pesquisar e editar raridades">
        <label className="search">
          Buscar carta ou ID{' '}
          <input
            id="q"
            type="search"
            placeholder="Ex.: Dark Magician, Blue-Eyes ou ID"
            maxLength={100}
            autoComplete="off"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitSearch();
              }
            }}
          />
        </label>
        <button id="search" type="button" className="gold" onClick={submitSearch}>
          Pesquisar
        </button>
        <div className="batch">
          <label>
            Aplicar em selecionadas{' '}
            <select
              id="batch-rarity"
              value={batchRarity}
              onChange={(e) => setBatchRarity(e.target.value as CardRarity)}
            >
              {RARITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            id="batch-save"
            disabled={selectedCount === 0 || batchMutation.isPending}
            onClick={handleBatchClick}
          >
            Aplicar (<span id="selected-count">{selectedCount}</span>)
          </button>
        </div>
      </section>

      <section className="results" aria-live="polite">
        <div className="results-bar">
          <label>
            <input
              type="checkbox"
              id="select-page"
              checked={allPageSelected}
              onChange={(e) => toggleSelectPage(e.target.checked)}
            />{' '}
            Selecionar página
          </label>
          <span id="count">
            {cardsQuery.isPending
              ? 'Carregando catálogo…'
              : `${total.toLocaleString('pt-BR')} cartas · ${rows.length} nesta página`}
          </span>
          <span id="message" role="status" />
        </div>

        <div id="cards" className="cards" aria-label="Cartas do catálogo">
          {cardsQuery.isPending ? (
            <div className="loading">Carregando cartas…</div>
          ) : cardsQuery.isError ? (
            <div className="loading error">
              Não foi possível carregar o catálogo de raridades.
            </div>
          ) : rows.length === 0 ? (
            <div className="loading">Nenhuma carta encontrada.</div>
          ) : (
            rows.map((card) => {
              const isSavingThis =
                saveOneMutation.isPending && saveOneMutation.variables?.card.id === card.id;
              const isRestoringThis =
                restoreOneMutation.isPending && restoreOneMutation.variables?.id === card.id;

              return (
                <RarityCardTile
                  key={card.id}
                  card={card}
                  selected={selectedIds.has(card.id)}
                  busy={isSavingThis || isRestoringThis || batchMutation.isPending}
                  onToggleSelect={toggleCardSelection}
                  onSave={(target, rarity) => saveOneMutation.mutate({ card: target, rarity })}
                  onRestore={(target) => restoreOneMutation.mutate(target)}
                />
              );
            })
          )}
        </div>

        <footer className="pages">
          <button
            id="prev"
            type="button"
            disabled={page <= 1 || cardsQuery.isFetching}
            onClick={() => goToPage(page - 1)}
          >
            ← Anterior
          </button>
          <span id="page-label">
            Página {page} de {totalPages}
          </span>
          <button
            id="next"
            type="button"
            disabled={page >= totalPages || cardsQuery.isFetching}
            onClick={() => goToPage(page + 1)}
          >
            Próxima →
          </button>
        </footer>
      </section>

      {!isEmbedded ? (
        <p className="notice">
          <b>Proteção:</b> apenas a conta autorizada em <code>RARITY_ADMIN_USER_ID</code> pode
          salvar alterações. Raridades exclusivas de torneios, efeitos, limites de deck e
          propriedade de cartas não são modificados. Para remover uma personalização, use
          “Restaurar”.
        </p>
      ) : null}
    </>
  );

  if (embedded) {
    return <div className="rarity-app">{content}</div>;
  }

  return <main className="rarity-app">{content}</main>;
}
