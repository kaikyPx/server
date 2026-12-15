import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  deleteAdminStructure,
  fetchAdminStructures,
  saveAdminStructure,
  searchStructureCards,
  uploadStructureMedia,
  type AdminStructureDeck,
  type StructureCardSearchHit,
} from '@/features/admin/services/admin-economy.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

interface StructureDraftCard {
  id: number;
  name: string;
  type?: string | null;
  frameType?: string | null;
  imageUrl?: string | null;
  quantity: number;
  section: 'main' | 'extra';
}

type MediaKind = 'cover' | 'deckbox' | 'sleeve';

function safeMedia(value: string | null | undefined, kind: MediaKind): string {
  const url = String(value || '');
  const pattern =
    kind === 'cover'
      ? /^\/uploads\/booster-covers\/[a-f0-9]{32}\.(png|jpg|webp)$/
      : /^\/uploads\/cosmetics\/[a-f0-9-]{36}\.(png|jpg|webp)$/;
  return pattern.test(url) ? url : '';
}

function safeCardImg(src?: string | null): string {
  return /^https:\/\//.test(String(src || '')) ? src! : '/assets/metaduel-emblem.svg';
}

export default function ShopStructuresTab() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [priceCoins, setPriceCoins] = useState('750');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [accent, setAccent] = useState('gold');
  const [sortOrder, setSortOrder] = useState('0');
  const [coverCardId, setCoverCardId] = useState('');
  const [isActive, setIsActive] = useState(false);

  const [mediaUrls, setMediaUrls] = useState<Record<MediaKind, string>>({
    cover: '',
    deckbox: '',
    sleeve: '',
  });
  const [cards, setCards] = useState<StructureDraftCard[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [results, setResults] = useState<StructureCardSearchHit[]>([]);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: 'Carregando decks…',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'shop-structures'],
    queryFn: fetchAdminStructures,
  });

  useEffect(() => {
    if (query.isPending) {
      setStatusMsg({ text: 'Carregando decks…', error: false });
      return;
    }
    if (query.isError) {
      setStatusMsg({
        text: query.error instanceof Error ? query.error.message : 'Erro ao carregar decks.',
        error: true,
      });
      return;
    }
    if (query.data) {
      const list = query.data.decks || [];
      setStatusMsg((prev) =>
        prev.text && prev.text !== 'Carregando decks…'
          ? prev
          : { text: `${list.length} deck(s) cadastrado(s).`, error: false },
      );
    }
  }, [query.isPending, query.isError, query.error, query.data]);

  function selectDeck(deck: AdminStructureDeck) {
    if (pendingUploads > 0) return;
    setSelectedId(deck.id);
    setName(deck.name || '');
    setPriceCoins(String(deck.priceCoins ?? 750));
    setSubtitle(deck.subtitle || '');
    setDescription(deck.description || '');
    setAccent(deck.accent || 'gold');
    setSortOrder(String(deck.sortOrder || 0));
    setIsActive(Boolean(deck.isActive));
    setCoverCardId(deck.coverCardId ? String(deck.coverCardId) : '');
    setMediaUrls({
      cover: safeMedia(deck.coverImageUrl, 'cover'),
      deckbox: safeMedia(deck.deckboxImage, 'deckbox'),
      sleeve: safeMedia(deck.sleeveImage, 'sleeve'),
    });
    setCards(
      (deck.cards || []).map((c) => ({
        id: Number(c.id ?? c.cardId),
        name: c.name || `Carta #${c.id ?? c.cardId}`,
        type: c.type,
        frameType: c.frameType,
        imageUrl: c.imageUrl,
        quantity: Number(c.quantity || 1),
        section: c.section === 'extra' ? 'extra' : 'main',
      })),
    );
    setResults([]);
    notifyStatus({
      text: 'Editando deck. As mudanças só aparecem na loja depois de salvar.',
      error: false,
    });
  }

  function createNew() {
    if (pendingUploads > 0) return;
    setSelectedId(null);
    setName('');
    setPriceCoins('750');
    setSubtitle('');
    setDescription('');
    setAccent('gold');
    setSortOrder('0');
    setCoverCardId('');
    setIsActive(false);
    setMediaUrls({ cover: '', deckbox: '', sleeve: '' });
    setCards([]);
    setResults([]);
    notifyStatus({
      text: 'Novo deck: você pode salvar como rascunho antes de completar as 40 cartas.',
      error: false,
    });
  }

  const totals = useMemo(() => {
    return cards.reduce(
      (acc, c) => {
        acc[c.section] = (acc[c.section] || 0) + c.quantity;
        return acc;
      },
      { main: 0, extra: 0 },
    );
  }, [cards]);

  async function handleSearch() {
    const q = searchInput.trim();
    if (!q) {
      notifyStatus({ text: 'Digite o nome ou o ID da carta.', error: true });
      return;
    }
    try {
      const data = await searchStructureCards(q);
      const list = data.cards || [];
      setResults(list);
      notifyStatus({ text: `${list.length} carta(s) encontrada(s).`, error: false });
    } catch (err) {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Erro na pesquisa.',
        error: true,
      });
    }
  }

  async function handleMediaUpload(kind: MediaKind, file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024 ||
      file.size === 0
    ) {
      notifyStatus({ text: 'Envie PNG, JPG ou WebP até 5 MB.', error: true });
      return;
    }
    setPendingUploads((n) => n + 1);
    notifyStatus({
      text: `Enviando ${kind === 'cover' ? 'capa' : kind === 'deckbox' ? 'deckbox' : 'verso'}...`,
      error: false,
    });
    try {
      const data = await uploadStructureMedia(kind, file);
      setMediaUrls((prev) => ({ ...prev, [kind]: safeMedia(data.imageUrl, kind) }));
      notifyStatus({
        text: 'Imagem recebida. Clique em Salvar deck para publicar.',
        error: false,
      });
    } catch (err) {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Falha no upload.',
        error: true,
      });
    } finally {
      setPendingUploads((n) => Math.max(0, n - 1));
    }
  }

  function clearMedia(kind: MediaKind) {
    if (pendingUploads > 0) {
      notifyStatus({ text: 'Aguarde o envio terminar.', error: true });
      return;
    }
    setMediaUrls((prev) => ({ ...prev, [kind]: '' }));
    notifyStatus({ text: 'Imagem removida da edição. Salve para confirmar.', error: false });
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (pendingUploads > 0) {
        throw new Error('Aguarde o envio das imagens antes de salvar.');
      }
      const validCoverId = cards.some((c) => String(c.id) === coverCardId)
        ? Number(coverCardId)
        : null;
      const payload = {
        name,
        subtitle,
        description,
        priceCoins: Number(priceCoins),
        sortOrder: Number(sortOrder),
        accent,
        coverCardId: validCoverId,
        isActive,
        coverImageUrl: mediaUrls.cover || null,
        deckboxImageUrl: mediaUrls.deckbox || null,
        sleeveImageUrl: mediaUrls.sleeve || null,
        cards: cards.map((c) => ({
          cardId: c.id,
          quantity: c.quantity,
          section: c.section,
        })),
      };
      return saveAdminStructure(payload, selectedId ?? undefined);
    },
    onSuccess: async (res) => {
      const nextId = res.id;
      const refreshed = await qc.fetchQuery({
        queryKey: ['admin', 'shop-structures'],
        queryFn: fetchAdminStructures,
      });
      const match = (refreshed.decks || []).find((d) => d.id === nextId);
      if (match) {
        selectDeck(match);
      }
      notifyStatus({
        text: 'Deck salvo com sucesso. A loja já usa a configuração publicada.',
        error: false,
      });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Erro.',
        error: true,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAdminStructure(selectedId!),
    onSuccess: async () => {
      createNew();
      await qc.invalidateQueries({ queryKey: ['admin', 'shop-structures'] });
      notifyStatus({
        text: 'Deck excluído da loja. Os decks já comprados continuam nas contas dos jogadores.',
        error: false,
      });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao excluir deck.',
        error: true,
      });
    },
  });

  const decks = query.data?.decks ?? [];
  const busyUploads = pendingUploads > 0;

  return (
    <section
      id="panel-shop-structures"
      className="panel active"
      aria-labelledby="admin-structures-title"
    >
      <div className="hero compact">
        <span className="eyebrow">LOJA / DECKS ESTRUTURAIS</span>
        <h1 id="admin-structures-title">
          Gerenciar <em>decks estruturais.</em>
        </h1>
        <p>
          Crie, edite, publique ou exclua decks à venda. Escolha as cartas e suas quantidades. Decks
          já comprados permanecem nas contas dos jogadores.
        </p>
      </div>

      <div className="structure-admin-shell">
        <article className="tile structure-admin-sidebar">
          <div className="tile-head">
            <h2>Decks cadastrados</h2>
            <button
              type="button"
              className="primary"
              id="struct-new"
              disabled={busyUploads}
              onClick={createNew}
            >
              + Novo deck
            </button>
          </div>
          <div id="struct-products" className="structure-admin-products">
            {query.isPending ? (
              'Carregando decks…'
            ) : decks.length === 0 ? (
              'Nenhum deck cadastrado.'
            ) : (
              decks.map((deck) => {
                const hasArt = Boolean(deck.coverImageUrl || deck.coverImage);
                const artUrl =
                  safeMedia(deck.coverImageUrl, 'cover') ||
                  (/^https:\/\/images\.ygoprodeck\.com\//.test(String(deck.coverImage || ''))
                    ? deck.coverImage!
                    : '/assets/metaduel-emblem.svg');
                return (
                  <div
                    key={deck.id}
                    className={`structure-admin-product${deck.id === selectedId ? ' selected' : ''}`}
                  >
                    {hasArt ? <img src={artUrl} alt={`Arte de ${deck.name}`} /> : null}
                    <div>
                      <strong>{deck.name}</strong>
                      <small>
                        {deck.cardCount ?? 0} cartas ·{' '}
                        {Number(deck.priceCoins || 0).toLocaleString('pt-BR')} Ouro
                      </small>
                      <small>{deck.isActive ? 'Publicado' : 'Rascunho'}</small>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busyUploads}
                      onClick={() => selectDeck(deck)}
                    >
                      Editar
                    </button>
                  </div>
                );
              })
            )}
          </div>
          <button
            type="button"
            className="secondary"
            id="struct-reload"
            disabled={busyUploads || query.isFetching}
            onClick={() => void query.refetch()}
          >
            ↻ Atualizar lista
          </button>
        </article>

        <article className="tile structure-admin-editor">
          <div className="tile-head">
            <h2 id="struct-form-heading">
              {selectedId ? `Editar ${name}` : 'Novo deck estrutural'}
            </h2>
            <span id="struct-card-counter">{totals.main + totals.extra} cartas</span>
          </div>

          <form
            id="struct-form"
            className="structure-admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <label>
              Nome do deck
              <input
                id="struct-name"
                maxLength={80}
                required
                placeholder="Ex.: Guerreiros do Faraó"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Preço em Ouro
              <input
                id="struct-price"
                type="number"
                min={0}
                max={10000000}
                step={1}
                value={priceCoins}
                required
                onChange={(e) => setPriceCoins(e.target.value)}
              />
            </label>
            <label className="full">
              Subtítulo
              <input
                id="struct-subtitle"
                maxLength={130}
                placeholder="Ex.: Um exército lendário"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </label>
            <label className="full">
              Descrição
              <textarea
                id="struct-description"
                maxLength={800}
                rows={3}
                placeholder="Descreva o conteúdo para os jogadores"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              Cor do card
              <select
                id="struct-accent"
                value={accent}
                onChange={(e) => setAccent(e.target.value)}
              >
                <option value="gold">Dourado</option>
                <option value="blue">Azul</option>
                <option value="violet">Violeta</option>
                <option value="red">Vermelho</option>
                <option value="green">Verde</option>
              </select>
            </label>
            <label>
              Ordem na loja
              <input
                id="struct-order"
                type="number"
                min={-10000}
                max={10000}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </label>

            <div
              className="full structure-admin-media-grid"
              aria-label="Artes e cosméticos incluídos no deck"
            >
              <section className="structure-admin-media" data-struct-image="cover">
                <strong>Capa do estrutural</strong>
                <p>Arte de embalagem, como os boosters (PNG, JPG ou WebP).</p>
                <img
                  id="struct-cover-preview"
                  alt="Prévia da capa do estrutural"
                  src={mediaUrls.cover || '/assets/metaduel-emblem.svg'}
                />
                <label>
                  Enviar capa
                  <input
                    type="file"
                    id="struct-cover-upload"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleMediaUpload('cover', e.target.files?.[0])}
                  />
                </label>
                <input type="hidden" id="struct-cover-url" value={mediaUrls.cover} />
                <button
                  type="button"
                  className="secondary"
                  data-clear-struct="cover"
                  onClick={() => clearMedia('cover')}
                >
                  Remover imagem
                </button>
              </section>

              <section className="structure-admin-media" data-struct-image="deckbox">
                <strong>Deckbox de brinde</strong>
                <p>Entregue automaticamente na compra. Será aplicada ao deck adquirido.</p>
                <img
                  id="struct-deckbox-preview"
                  alt="Prévia da deckbox"
                  src={mediaUrls.deckbox || '/assets/metaduel-emblem.svg'}
                />
                <label>
                  Enviar deckbox
                  <input
                    type="file"
                    id="struct-deckbox-upload"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleMediaUpload('deckbox', e.target.files?.[0])}
                  />
                </label>
                <input type="hidden" id="struct-deckbox-url" value={mediaUrls.deckbox} />
                <button
                  type="button"
                  className="secondary"
                  data-clear-struct="deckbox"
                  onClick={() => clearMedia('deckbox')}
                >
                  Remover deckbox
                </button>
              </section>

              <section className="structure-admin-media" data-struct-image="sleeve">
                <strong>Verso de carta de brinde</strong>
                <p>Entra no inventário de cosméticos; o jogador pode equipar.</p>
                <img
                  id="struct-sleeve-preview"
                  alt="Prévia do verso de carta"
                  src={mediaUrls.sleeve || '/assets/metaduel-emblem.svg'}
                />
                <label>
                  Enviar verso
                  <input
                    type="file"
                    id="struct-sleeve-upload"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleMediaUpload('sleeve', e.target.files?.[0])}
                  />
                </label>
                <input type="hidden" id="struct-sleeve-url" value={mediaUrls.sleeve} />
                <button
                  type="button"
                  className="secondary"
                  data-clear-struct="sleeve"
                  onClick={() => clearMedia('sleeve')}
                >
                  Remover verso
                </button>
              </section>
            </div>

            <label className="full">
              Carta de referência (caso não envie capa)
              <select
                id="struct-cover"
                value={cards.some((c) => String(c.id) === coverCardId) ? coverCardId : ''}
                onChange={(e) => setCoverCardId(e.target.value)}
              >
                <option value="">Usar primeira carta</option>
                {cards.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="full structure-admin-publish">
              <input
                type="checkbox"
                id="struct-active"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />{' '}
              Publicar este deck na loja
            </label>

            <p className="full structure-admin-help">
              Para publicar, inclua de 40 a 60 cartas no Main Deck. O Extra Deck pode ter até 15
              cartas. Rascunhos podem ter menos cartas. Máximo de 3 cópias por carta.
            </p>

            <div className="full structure-admin-search">
              <label>
                Adicionar carta pelo nome ou ID
                <input
                  id="struct-search-input"
                  type="search"
                  maxLength={100}
                  placeholder="Pesquisar no catálogo aprovado"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSearch();
                    }
                  }}
                />
              </label>
              <button
                type="button"
                id="struct-search-button"
                className="secondary"
                onClick={() => void handleSearch()}
              >
                Pesquisar
              </button>
            </div>

            <div
              className="full structure-admin-results"
              id="struct-search-results"
              aria-label="Resultados da pesquisa"
            >
              {results.length === 0
                ? 'Pesquise por nome ou ID para encontrar cartas habilitadas.'
                : results.map((card) => {
                    const already = cards.some((x) => x.id === card.id);
                    return (
                      <div key={card.id} className="structure-admin-card">
                        <img
                          src={safeCardImg(card.imageUrl)}
                          alt={`Arte de ${card.name}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="structure-admin-card-info">
                          <strong>{card.name}</strong>
                          <small>
                            ID {card.id} · {card.type || 'Carta'}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="secondary"
                          disabled={already}
                          onClick={() => {
                            if (cards.some((c) => c.id === card.id)) return;
                            const typeStr = String(card.frameType || card.type || '').toLowerCase();
                            const section: 'main' | 'extra' = /fusion|synchro|xyz|link/.test(
                              typeStr,
                            )
                              ? 'extra'
                              : 'main';
                            setCards((prev) => [
                              ...prev,
                              {
                                id: card.id,
                                name: card.name,
                                type: card.type,
                                frameType: card.frameType,
                                imageUrl: card.imageUrl,
                                quantity: 1,
                                section,
                              },
                            ]);
                          }}
                        >
                          {already ? 'Incluída' : '+ Adicionar'}
                        </button>
                      </div>
                    );
                  })}
            </div>

            <div className="full">
              <div className="tile-head">
                <h3>Cartas incluídas</h3>
                <span id="struct-main-count">
                  Main {totals.main}/60 · Extra {totals.extra}/15
                </span>
              </div>
              <div className="structure-admin-cards" id="struct-selected-cards">
                {cards.length === 0
                  ? 'Nenhuma carta incluída. Pesquise acima e adicione as cartas.'
                  : cards.map((card) => (
                      <div key={card.id} className="structure-admin-card">
                        <img
                          src={safeCardImg(card.imageUrl)}
                          alt={`Arte de ${card.name}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                        <div className="structure-admin-card-info">
                          <strong>{card.name}</strong>
                          <small>ID {card.id}</small>
                        </div>
                        <div className="structure-admin-qty">
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              if (card.quantity > 1) {
                                setCards((prev) =>
                                  prev.map((x) =>
                                    x.id === card.id ? { ...x, quantity: x.quantity - 1 } : x,
                                  ),
                                );
                              } else {
                                setCards((prev) => prev.filter((x) => x.id !== card.id));
                              }
                            }}
                          >
                            −
                          </button>
                          <strong>{card.quantity}</strong>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                              if (card.quantity === 3) {
                                notifyStatus({
                                  text: 'Máximo de 3 cópias da mesma carta.',
                                  error: true,
                                });
                                return;
                              }
                              setCards((prev) =>
                                prev.map((x) =>
                                  x.id === card.id ? { ...x, quantity: x.quantity + 1 } : x,
                                ),
                              );
                            }}
                          >
                            +
                          </button>
                        </div>
                        <select
                          aria-label={`Seção de ${card.name}`}
                          value={card.section}
                          onChange={(e) => {
                            const nextSec = e.target.value as 'main' | 'extra';
                            setCards((prev) =>
                              prev.map((x) =>
                                x.id === card.id ? { ...x, section: nextSec } : x,
                              ),
                            );
                          }}
                        >
                          <option value="main">Main Deck</option>
                          <option value="extra">Extra Deck</option>
                        </select>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() =>
                            setCards((prev) => prev.filter((x) => x.id !== card.id))
                          }
                        >
                          Remover
                        </button>
                      </div>
                    ))}
              </div>
            </div>

            <div className="full structure-admin-buttons">
              <button
                type="submit"
                className="primary"
                id="struct-save"
                disabled={busyUploads || saveMutation.isPending}
              >
                Salvar deck
              </button>
              <button
                type="button"
                className="secondary"
                id="struct-delete"
                hidden={!selectedId}
                disabled={busyUploads || deleteMutation.isPending}
                onClick={async () => {
                  if (!selectedId || busyUploads) return;
                  const deck = decks.find((d) => d.id === selectedId);
                  if (
                    !await confirmDialog(
                      `Excluir "${deck?.name || 'Deck'}" da loja? Compras antigas serão preservadas.`,
                    )
                  ) {
                    return;
                  }
                  deleteMutation.mutate();
                }}
              >
                Excluir deck
              </button>
            </div>
          </form>
        </article>
      </div>

      <p
        className={`global-message${statusMsg.error ? ' error' : ''}`}
        id="struct-status"
        role="status"
        aria-live="polite"
      >
        {statusMsg.text}
      </p>
    </section>
  );
}
