import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  fetchAdminStarterDecks,
  saveAdminStarterDeck,
  type AdminStarterDeck,
} from '@/features/admin/services/admin-content.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';

interface ParsedStarterCard {
  cardId: number;
  quantity: number;
  section: 'main' | 'extra' | 'side';
}

function parseCards(text: string): ParsedStarterCard[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+)\s*:\s*(\d+)\s*:\s*(main|extra|side)$/i);
      if (!match) {
        throw new Error(`Formato inválido: ${line}. Use ID:quantidade:main/extra/side.`);
      }
      return {
        cardId: Number(match[1]),
        quantity: Number(match[2]),
        section: match[3].toLowerCase() as 'main' | 'extra' | 'side',
      };
    });
}

function cardsFormat(cards?: Array<{ cardId: number; quantity: number; section?: string }>): string {
  return (cards || []).map((c) => `${c.cardId}:${c.quantity}:${c.section || 'main'}`).join('\n');
}

export default function StarterDecksTab() {
  const qc = useQueryClient();
  const [slot, setSlot] = useState<number>(1);
  const [loadedInitial, setLoadedInitial] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverCardId, setCoverCardId] = useState('');
  const [cardsText, setCardsText] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [addQuantity, setAddQuantity] = useState('1');
  const [addSection, setAddSection] = useState<'main' | 'extra' | 'side'>('main');
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: 'Carregando decks e cartas habilitadas…',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'starter-decks'],
    queryFn: fetchAdminStarterDecks,
  });

  function openSlot(targetSlot: number, optionsList?: AdminStarterDeck[]) {
    const list = optionsList ?? query.data?.options ?? [];
    const t = list.find((item) => item.slot === targetSlot);
    if (!t) return;
    setSlot(targetSlot);
    setName(t.name || '');
    setDescription(t.description || '');
    setCoverCardId(t.coverCardId ? String(t.coverCardId) : '');
    setCardsText(cardsFormat(t.cards));
  }

  useEffect(() => {
    if (query.isPending) {
      setStatusMsg({ text: 'Carregando decks e cartas habilitadas…', error: false });
      return;
    }
    if (query.isError) {
      setStatusMsg({
        text: query.error instanceof Error ? query.error.message : 'Erro ao carregar decks.',
        error: true,
      });
      return;
    }
    if (query.data?.options?.length && !loadedInitial) {
      openSlot(slot, query.data.options);
      setLoadedInitial(true);
      setStatusMsg({
        text: 'Três decks carregados. As alterações valerão apenas para novas contas.',
        error: false,
      });
    }
  }, [query.isPending, query.isError, query.error, query.data, loadedInitial, slot]);

  const catalogCards = query.data?.cards ?? [];
  const lookup = useMemo(
    () => new Map(catalogCards.map((c) => [Number(c.id), c])),
    [catalogCards],
  );

  const parsedState = useMemo(() => {
    try {
      const cards = parseCards(cardsText);
      const tally = { main: 0, extra: 0, side: 0 };
      cards.forEach((c) => {
        tally[c.section] += c.quantity;
      });
      return {
        cards,
        countText: `${tally.main} Main · ${tally.extra} Extra · ${tally.side} Side`,
        error: null,
      };
    } catch (e) {
      return {
        cards: [] as ParsedStarterCard[],
        countText: e instanceof Error ? e.message : 'Formato inválido',
        error: e instanceof Error ? e.message : 'Formato inválido',
      };
    }
  }, [cardsText]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const cards = parseCards(cardsText);
      return saveAdminStarterDeck(slot, {
        name,
        description,
        coverCardId: coverCardId ? Number(coverCardId) : null,
        cards,
      });
    },
    onSuccess: async () => {
      const refreshed = await qc.fetchQuery({
        queryKey: ['admin', 'starter-decks'],
        queryFn: fetchAdminStarterDecks,
      });
      if (refreshed?.options) {
        openSlot(slot, refreshed.options);
      }
      notifyStatus({
        text: 'Deck inicial salvo. Novos jogadores verão esta versão.',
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

  function handleAddCard() {
    const raw = searchInput.trim();
    const match = raw.match(/\((\d+)\)$/);
    const id = /^\d+$/.test(raw)
      ? Number(raw)
      : match
        ? Number(match[1])
        : Number(
            catalogCards.find((c) => c.name.toLowerCase() === raw.toLowerCase())?.id || 0,
          );
    if (!catalogCards.some((c) => Number(c.id) === id)) {
      notifyStatus({ text: 'Escolha uma carta habilitada no campo de busca.', error: true });
      return;
    }
    const quantity = Number(addQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 3) {
      notifyStatus({ text: 'Quantidade: de 1 a 3 cópias.', error: true });
      return;
    }
    setCardsText((prev) => `${prev.trim() ? `${prev.trim()}\n` : ''}${id}:${quantity}:${addSection}`);
    setSearchInput('');
    notifyStatus({ text: 'Carta incluída. Salve o deck para confirmar.', error: false });
  }

  const options = query.data?.options ?? [];
  const activeOption = options.find((o) => o.slot === slot);

  return (
    <section
      id="panel-starter-decks"
      className="panel active"
      aria-labelledby="starter-admin-heading"
    >
      <div className="hero compact">
        <span className="eyebrow">ONBOARDING · NOVOS DUELISTAS</span>
        <h1 id="starter-admin-heading">
          Decks <em>iniciais</em>
        </h1>
        <p>
          Configure as três opções exibidas na criação da conta. Alterações não modificam decks já
          concedidos.
        </p>
      </div>

      <p
        id="starter-admin-message"
        className={`starter-admin-status${statusMsg.error ? ' error' : ''}`}
        role="status"
      >
        {statusMsg.text}
      </p>

      <div className="starter-admin-layout">
        <div>
          <h2>Três opções</h2>
          <div className="starter-admin-list" id="starter-admin-list">
            {query.isPending ? (
              'Abra esta aba para carregar.'
            ) : (
              options.map((t) => {
                const ext = t as AdminStarterDeck & {
                  coverImageUrl?: string | null;
                  total?: number;
                };
                const totalCards =
                  ext.total ??
                  (t.cards || []).reduce((sum, c) => sum + Number(c.quantity || 0), 0);
                return (
                  <button
                    key={t.slot}
                    type="button"
                    data-starter-slot={t.slot}
                    className={`starter-admin-tile${t.slot === slot ? ' selected' : ''}`}
                    onClick={() => openSlot(t.slot)}
                  >
                    <img
                      src={ext.coverImageUrl || '/assets/metaduel-emblem.svg'}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      alt=""
                    />
                    <span>
                      <strong>{t.name}</strong>
                      <small>
                        {totalCards} cartas · Opção {t.slot}
                      </small>
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            className="secondary"
            data-starter-reload
            disabled={query.isFetching}
            onClick={() => {
              setLoadedInitial(false);
              void query.refetch();
            }}
          >
            ↻ Recarregar
          </button>
        </div>

        <div className="starter-admin-editor">
          <h2 id="starter-admin-title">
            {activeOption ? `Opção ${slot} — ${activeOption.name}` : 'Editar deck inicial'}
          </h2>
          <form
            id="starter-admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <label>
              Nome do deck
              <input
                id="starter-admin-name"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Descrição
              <input
                id="starter-admin-description"
                maxLength={255}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              ID da carta de capa (deve fazer parte do deck)
              <input
                type="number"
                id="starter-admin-cover"
                min={1}
                placeholder="ID da carta principal"
                value={coverCardId}
                onChange={(e) => setCoverCardId(e.target.value)}
              />
            </label>

            <h3>Adicionar carta à lista</h3>
            <div className="starter-admin-add-row">
              <label>
                Nome ou ID
                <input
                  id="starter-admin-search"
                  list="starter-admin-card-options"
                  placeholder="Busque uma carta"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </label>
              <label>
                Cópias
                <input
                  id="starter-admin-quantity"
                  type="number"
                  min={1}
                  max={3}
                  value={addQuantity}
                  onChange={(e) => setAddQuantity(e.target.value)}
                />
              </label>
              <label>
                Seção
                <select
                  id="starter-admin-section"
                  value={addSection}
                  onChange={(e) =>
                    setAddSection(e.target.value as 'main' | 'extra' | 'side')
                  }
                >
                  <option value="main">Main</option>
                  <option value="extra">Extra</option>
                  <option value="side">Side</option>
                </select>
              </label>
              <button type="button" id="starter-admin-add" onClick={handleAddCard}>
                + Adicionar
              </button>
            </div>

            <datalist id="starter-admin-card-options">
              {catalogCards.map((c) => (
                <option key={c.id} value={`${c.name} (${c.id})`} />
              ))}
            </datalist>

            <label>
              Lista editável: ID:quantidade:seção (main, extra, side)
              <textarea
                id="starter-admin-cards"
                spellCheck={false}
                required
                value={cardsText}
                onChange={(e) => setCardsText(e.target.value)}
              />
            </label>
            <small>
              O Main Deck deve ter de 40 a 60 cartas; Extra/Side, até 15 cada. Cartas devem estar
              habilitadas e respeitar a banlist.
            </small>
            <strong id="starter-admin-count">{parsedState.countText}</strong>

            <div
              id="starter-admin-preview"
              className="starter-admin-previews"
              aria-label="Prévia das cartas"
            >
              {parsedState.cards.map((c, idx) => {
                const card = lookup.get(c.cardId);
                return (
                  <span key={`${c.cardId}-${c.section}-${idx}`} className="starter-admin-card-preview">
                    {card?.imageUrl ? (
                      <img
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={card.imageUrl}
                        alt=""
                      />
                    ) : null}
                    <strong>{card?.name || `Carta #${c.cardId}`}</strong>
                    <small>×{c.quantity}</small>
                  </span>
                );
              })}
            </div>

            <button
              className="primary"
              id="starter-admin-save"
              type="submit"
              disabled={saveMutation.isPending}
            >
              Salvar deck inicial
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
