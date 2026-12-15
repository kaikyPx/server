import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  deleteAdminPack,
  fetchAdminPacks,
  saveAdminPack,
  searchPackCards,
  type AdminBoosterPack,
} from '@/features/admin/services/admin-economy.service';
import { uploadAdminRawImage } from '@/features/admin/services/admin.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

type LegacyRarity = 'common' | 'rare' | 'super rare' | 'ultra rare' | 'secret rare';

const RARITIES: ReadonlyArray<[LegacyRarity, string]> = [
  ['common', 'Comum'],
  ['rare', 'Rara'],
  ['super rare', 'Super Rara'],
  ['ultra rare', 'Ultra Rara'],
  ['secret rare', 'Secreta'],
];

const DEFAULT_WEIGHTS: Record<LegacyRarity, number> = {
  common: 875,
  rare: 567,
  'super rare': 80,
  'ultra rare': 70,
  'secret rare': 35,
};

interface PackDraftCard {
  id: number;
  name: string;
  imageUrl?: string;
  type?: string;
  approved?: boolean;
  eligible?: boolean;
  rarity: LegacyRarity;
  weight: number;
  globalRarity?: string | null;
}

function normalizeRarity(r?: string | null): LegacyRarity {
  const s = String(r || 'common')
    .toLowerCase()
    .replace(/_/g, ' ')
    .trim();
  if (
    s === 'common' ||
    s === 'rare' ||
    s === 'super rare' ||
    s === 'ultra rare' ||
    s === 'secret rare'
  ) {
    return s;
  }
  return 'common';
}

function format(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString('pt-BR');
}

function safeCover(src?: string | null): string {
  if (typeof src !== 'string') return '';
  if (
    /^\/(?:assets\/packs\/[a-z0-9-]+\.(?:jpe?g|png|webp|svg)|uploads\/booster-covers\/[a-f0-9]{32}\.(?:jpg|png|webp))$/i.test(
      src,
    )
  ) {
    return src;
  }
  if (/^https:\/\/images\.ygoprodeck\.com\/images\/cards\/[0-9]+\.jpg$/.test(src)) {
    return src;
  }
  return '';
}

export default function ShopPacksTab() {
  const qc = useQueryClient();
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [loadedInitial, setLoadedInitial] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceCurrency, setPriceCurrency] = useState<'coins' | 'tournament_chips'>('coins');
  const [price, setPrice] = useState('200');
  const [cardsPerPack, setCardsPerPack] = useState('5');
  const [sortOrder, setSortOrder] = useState('10');
  const [coverUrl, setCoverUrl] = useState('');
  const [isActive, setIsActive] = useState(false);
  const [selected, setSelected] = useState<PackDraftCard[]>([]);

  const [cardQuery, setCardQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PackDraftCard[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [bulkRarity, setBulkRarity] = useState<LegacyRarity>('common');
  const [bulkWeight, setBulkWeight] = useState<string>(String(DEFAULT_WEIGHTS.common));
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: '',
    error: false,
  });

  const query = useQuery({
    queryKey: ['admin', 'shop-packs'],
    queryFn: fetchAdminPacks,
  });

  const packs = query.data?.packs ?? [];
  const activePack = useMemo(
    () => packs.find((p) => p.id === currentId) || null,
    [packs, currentId],
  );

  function openPack(id: number | null, packsList?: AdminBoosterPack[]) {
    const list = packsList ?? packs;
    const item = list.find((p) => p.id === id) || null;
    setCurrentId(item ? item.id : null);
    setSelected(
      (item?.cards || []).map((c) => ({
        ...c,
        rarity: normalizeRarity(c.rarity),
        weight: Number(c.weight || DEFAULT_WEIGHTS.common),
      })),
    );
    setName(item?.name || '');
    setDescription(item?.description || '');
    const cur = item?.priceCurrency || 'coins';
    setPriceCurrency(cur);
    setPrice(
      String(
        item
          ? cur === 'coins'
            ? item.priceCoins
            : item.priceTournamentChips
          : 200,
      ),
    );
    setCardsPerPack(String(item?.cardsPerPack ?? 5));
    setSortOrder(String(item?.sortOrder ?? 10));
    setCoverUrl(item?.coverImageUrl || '');
    setIsActive(Boolean(item?.isActive));
    setSearchResults(null);
    setCardQuery('');
    setDirty(false);
    setStatusMsg({ text: '', error: false });
  }

  useEffect(() => {
    if (!loadedInitial && query.data?.packs) {
      const firstId = query.data.packs[0]?.id ?? null;
      openPack(firstId, query.data.packs);
      setLoadedInitial(true);
    }
  }, [loadedInitial, query.data?.packs]);

  async function confirmDiscard(): Promise<boolean> {
    return (
      !dirty ||
      await confirmDialog('Há alterações no booster que ainda não foram salvas. Descartar?')
    );
  }

  const oddsData = useMemo(() => {
    const validCount = selected.reduce(
      (a, c) => a + Number(c.weight > 0 && c.eligible !== false && c.approved !== false ? 1 : 0),
      0,
    );
    const totals: Record<LegacyRarity, number> = {
      common: 0,
      rare: 0,
      'super rare': 0,
      'ultra rare': 0,
      'secret rare': 0,
    };
    let sum = 0;
    for (const c of selected) {
      if (c.eligible === false || c.approved === false) continue;
      const effRarity = normalizeRarity(
        (priceCurrency === 'coins' && c.globalRarity) || c.rarity,
      );
      const w = Number(c.weight);
      if (w > 0 && Number.isFinite(w) && effRarity in totals) {
        totals[effRarity] += w;
        sum += w;
      }
    }
    return { validCount, totals, sum };
  }, [selected, priceCurrency]);

  const previewCoverSrc =
    safeCover(coverUrl.trim()) ||
    (!dirty && safeCover(activePack?.coverImage)) ||
    '/assets/metaduel-emblem.svg';

  async function handleSearch() {
    const q = cardQuery.trim();
    if (!q) {
      notifyStatus({ text: 'Informe um nome ou ID de carta.', error: true });
      return;
    }
    setSearching(true);
    try {
      const result = await searchPackCards(q);
      setSearchResults(
        (result.cards || []).map((c) => ({
          id: Number(c.id),
          name: c.name,
          imageUrl: c.imageUrl,
          type: c.type,
          eligible: c.eligible,
          approved: true,
          rarity: 'common',
          weight: DEFAULT_WEIGHTS.common,
        })),
      );
      setStatusMsg({ text: '', error: false });
    } catch (err) {
      setSearchResults([]);
      notifyStatus({
        text: err instanceof Error ? err.message : 'Falha na pesquisa.',
        error: true,
      });
    } finally {
      setSearching(false);
    }
  }

  async function handleCoverUpload(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      notifyStatus({ text: 'Use PNG, JPEG ou WebP de até 5 MB.', error: true });
      return;
    }
    try {
      notifyStatus({ text: 'Enviando capa…', error: false });
      const data = await uploadAdminRawImage<{ imageUrl: string }>(
        '/api/admin/shop-packs/cover-upload',
        file,
      );
      if (data.imageUrl) {
        setCoverUrl(data.imageUrl);
        setDirty(true);
        notifyStatus({
          text: 'Capa enviada. Salve o booster para aplicá-la.',
          error: false,
        });
      }
    } catch (err) {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Erro no envio da capa.',
        error: true,
      });
    }
  }

  function handleApplyBulkWeight() {
    const weight = Number(bulkWeight);
    if (!Number.isSafeInteger(weight) || weight < 1 || weight > 1000000) {
      notifyStatus({
        text: 'O peso deve ser um inteiro entre 1 e 1.000.000.',
        error: true,
      });
      return;
    }
    const targets = selected.filter((c) => c.rarity === bulkRarity);
    if (!targets.length) {
      notifyStatus({
        text: 'Não há cartas dessa raridade no booster.',
        error: true,
      });
      return;
    }
    setSelected((prev) =>
      prev.map((c) => (c.rarity === bulkRarity ? { ...c, weight } : c)),
    );
    setDirty(true);
    notifyStatus({
      text: `Peso aplicado a ${targets.length} carta(s). Salve o booster para confirmar.`,
      error: false,
    });
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isActive && !selected.length) {
        throw new Error('Adicione pelo menos uma carta antes de publicar.');
      }
      const draft = {
        name,
        description,
        priceCurrency,
        price,
        cardsPerPack,
        sortOrder,
        coverImageUrl: coverUrl,
        isActive,
        cards: selected.map((c) => ({
          id: c.id,
          rarity: c.rarity,
          weight: c.weight,
        })),
      };
      return saveAdminPack(draft, activePack ? activePack.id : undefined);
    },
    onSuccess: async (result) => {
      const refreshed = await qc.fetchQuery({
        queryKey: ['admin', 'shop-packs'],
        queryFn: fetchAdminPacks,
      });
      openPack(result.id, refreshed.packs);
      notifyStatus({
        text: 'Booster salvo com sucesso. Configurações atualizadas.',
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
    mutationFn: () => deleteAdminPack(activePack!.id),
    onSuccess: async () => {
      const refreshed = await qc.fetchQuery({
        queryKey: ['admin', 'shop-packs'],
        queryFn: fetchAdminPacks,
      });
      openPack(refreshed.packs?.[0]?.id ?? null, refreshed.packs);
      notifyStatus({ text: 'Booster personalizado excluído.', error: false });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao excluir booster.',
        error: true,
      });
    },
  });

  return (
    <section
      id="panel-shop-packs"
      className="panel active"
      aria-labelledby="shop-packs-title"
    >
      <div className="hero compact">
        <span className="eyebrow">LOJA / OFICINA DOS BOOSTERS</span>
        <h1 id="shop-packs-title">
          Editor de <em>booster packs.</em>
        </h1>
        <p>
          Crie e personalize boosters, suas capas, preços, conteúdo e probabilidades de sorteio.
          Edite as coleções existentes sem perder suas mudanças após reiniciar o servidor.
        </p>
      </div>

      <div className="pack-admin-layout">
        <article className="tile pack-admin-sidebar">
          <div className="tile-head">
            <h2>Boosters cadastrados</h2>
            <button
              id="pack-new"
              type="button"
              className="primary"
              onClick={async () => {
                if (await confirmDiscard()) openPack(null);
              }}
            >
              + Novo booster
            </button>
          </div>

          <div id="pack-products" className="pack-admin-products">
            {query.isPending ? (
              'Carregando boosters…'
            ) : query.isError ? (
              'Erro ao consultar boosters.'
            ) : packs.length === 0 ? (
              'Ainda não existem boosters cadastrados.'
            ) : (
              packs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`pack-product${currentId === item.id ? ' selected' : ''}`}
                  onClick={async () => {
                    if (await confirmDiscard()) openPack(item.id);
                  }}
                >
                  <img
                    src={safeCover(item.coverImage) || '/assets/metaduel-emblem.svg'}
                    alt={`Capa de ${item.name}`}
                    loading="lazy"
                  />
                  <span className="pack-product-info">
                    <strong>{item.name}</strong>
                    <span className={`pack-state${item.isActive ? '' : ' draft'}`}>
                      {item.isActive ? '● Publicado' : '○ Despublicado'}
                    </span>
                    <small>
                      {format(item.cards?.length)} cartas · {item.cardsPerPack}/abertura ·{' '}
                      {format(
                        item.priceCurrency === 'coins'
                          ? item.priceCoins
                          : item.priceTournamentChips,
                      )}{' '}
                      {item.priceCurrency === 'coins' ? 'Ouro' : 'Chips'}
                    </small>
                  </span>
                </button>
              ))
            )}
          </div>

          <button
            id="pack-reload"
            type="button"
            className="secondary"
            disabled={query.isFetching}
            onClick={async () => {
              if (!(await confirmDiscard())) return;
              void query.refetch();
            }}
          >
            ↻ Recarregar
          </button>

          <p className="footnote">
            Boosters despublicados continuam registrados, mas não aparecem na loja. Compras e cartas
            já recebidas são preservadas. Atenção: despublicar boosters originais usados no
            calendário de login pode suspender seus resgates até a republicação.
          </p>
        </article>

        <article className="tile pack-admin-editor">
          <div className="tile-head">
            <div>
              <span className="eyebrow">CONFIGURAÇÃO DO PRODUTO</span>
              <h2 id="pack-form-heading">
                {activePack ? `Editando: ${activePack.name}` : 'Novo booster personalizado'}
              </h2>
            </div>
            <span id="pack-dirty-indicator" className="pack-editor-dirty" hidden={!dirty}>
              Alterações não salvas
            </span>
          </div>

          <form
            id="pack-form"
            className="pack-admin-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <label className="full">
              Nome do booster
              <input
                id="pack-name"
                maxLength={150}
                required
                placeholder="Ex.: Tesouros do Faraó"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
              />
            </label>
            <label className="full">
              Descrição da loja
              <textarea
                id="pack-description"
                maxLength={1000}
                rows={3}
                placeholder="Conte aos jogadores o que poderão encontrar"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Moeda
              <select
                id="pack-currency"
                value={priceCurrency}
                onChange={(e) => {
                  setPriceCurrency(e.target.value as 'coins' | 'tournament_chips');
                  setDirty(true);
                }}
              >
                <option value="coins">Ouro</option>
                <option value="tournament_chips">Chips de Torneio</option>
              </select>
            </label>
            <label>
              Preço por booster
              <input
                id="pack-price"
                type="number"
                min={1}
                max={10000000}
                step={1}
                value={price}
                required
                onChange={(e) => {
                  setPrice(e.target.value);
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Cartas por abertura
              <input
                id="pack-cards-per-pack"
                type="number"
                min={1}
                max={50}
                step={1}
                value={cardsPerPack}
                required
                onChange={(e) => {
                  setCardsPerPack(e.target.value);
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Ordem na loja
              <input
                id="pack-order"
                type="number"
                min={-10000}
                max={10000}
                step={1}
                value={sortOrder}
                required
                onChange={(e) => {
                  setSortOrder(e.target.value);
                  setDirty(true);
                }}
              />
            </label>

            <div className="full pack-cover-area">
              <div className="pack-cover-preview">
                <img
                  id="pack-cover-preview"
                  src={previewCoverSrc}
                  alt="Prévia da capa do booster"
                />
              </div>
              <div className="pack-cover-options">
                <label>
                  Imagem da capa (PNG, JPEG, WebP até 5 MB)
                  <input
                    id="pack-cover-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleCoverUpload(e.target.files?.[0])}
                  />
                </label>
                <label>
                  Ou caminho / URL oficial
                  <input
                    id="pack-cover-url"
                    maxLength={500}
                    placeholder="/assets/packs/arte.jpg ou URL oficial https://..."
                    value={coverUrl}
                    onChange={(e) => {
                      setCoverUrl(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <small>
                  Arquivos enviados serão usados após salvar. As imagens ficam em{' '}
                  <code>public/uploads/booster-covers/</code>.
                </small>
              </div>
            </div>

            <label className="full pack-admin-publish">
              <input
                id="pack-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => {
                  setIsActive(e.target.checked);
                  setDirty(true);
                }}
              />{' '}
              Publicar booster na loja
            </label>

            <p className="full footnote">
              Para publicar, é necessário configurar preço positivo e pelo menos uma carta aprovada
              e permitida pela banlist. A abertura permite cartas repetidas e usa os pesos definidos
              abaixo. Nenhuma carta nova é habilitada no motor por este editor.
            </p>

            <div className="full pack-card-search">
              <label>
                Adicionar carta aprovada (nome ou ID)
                <input
                  id="pack-card-query"
                  type="search"
                  maxLength={100}
                  placeholder="Pesquise no catálogo"
                  value={cardQuery}
                  onChange={(e) => setCardQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSearch();
                    }
                  }}
                />
              </label>
              <button
                id="pack-card-find"
                type="button"
                className="secondary"
                disabled={searching}
                onClick={() => void handleSearch()}
              >
                Pesquisar
              </button>
            </div>

            <div id="pack-card-results" className="full pack-card-results">
              {searching ? (
                'Buscando cartas…'
              ) : searchResults === null ? (
                'Pesquise uma carta para adicioná-la ao booster.'
              ) : searchResults.length === 0 ? (
                'Nenhuma carta aprovada encontrada.'
              ) : (
                searchResults.map((card) => {
                  const already = selected.some((v) => v.id === card.id);
                  return (
                    <div key={card.id} className="pack-card-row pack-card-result">
                      <img
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={card.imageUrl || '/assets/metaduel-emblem.svg'}
                        alt={`Arte de ${card.name}`}
                      />
                      <div className="pack-card-label">
                        <strong>{card.name}</strong>
                        <small>
                          ID {card.id} · {card.type || 'Carta'}
                          {card.approved === false ? ' · Fora do catálogo aprovado' : ''}
                          {card.eligible === false ? ' · PROIBIDA (fora do sorteio)' : ''}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="secondary"
                        disabled={already || card.eligible === false}
                        onClick={() => {
                          if (selected.length >= 400) {
                            notifyStatus({
                              text: 'Limite de 400 cartas por booster.',
                              error: true,
                            });
                            return;
                          }
                          if (selected.some((v) => v.id === card.id)) return;
                          setSelected((prev) => [
                            ...prev,
                            {
                              ...card,
                              rarity: 'common',
                              weight: DEFAULT_WEIGHTS.common,
                              approved: true,
                              globalRarity: null,
                            },
                          ]);
                          setDirty(true);
                        }}
                      >
                        {already ? 'Adicionada' : '+ Adicionar'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="full pack-cards-head">
              <h3>Cartas selecionadas</h3>
              <span id="pack-card-counter">
                {format(selected.length)} carta(s) · {format(oddsData.validCount)} com peso válido
              </span>
            </div>

            <div id="pack-selected-cards" className="full pack-selected-cards">
              {selected.length === 0
                ? 'Nenhuma carta selecionada. Pesquise e adicione cartas ao booster.'
                : selected.map((card) => (
                    <div key={card.id} className="pack-card-row">
                      <img
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={card.imageUrl || '/assets/metaduel-emblem.svg'}
                        alt={`Arte de ${card.name}`}
                      />
                      <div className="pack-card-label">
                        <strong>{card.name}</strong>
                        <small>
                          ID {card.id} · {card.type || 'Carta'}
                          {card.approved === false ? ' · Fora do catálogo aprovado' : ''}
                          {card.eligible === false ? ' · PROIBIDA (fora do sorteio)' : ''}
                        </small>
                      </div>
                      <label>
                        Raridade
                        <select
                          aria-label={`Raridade de ${card.name}`}
                          value={card.rarity}
                          onChange={(e) => {
                            const nextR = e.target.value as LegacyRarity;
                            setSelected((prev) =>
                              prev.map((item) =>
                                item.id === card.id ? { ...item, rarity: nextR } : item,
                              ),
                            );
                            setDirty(true);
                          }}
                        >
                          {RARITIES.map(([val, title]) => (
                            <option key={val} value={val}>
                              {title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Peso de sorteio
                        <input
                          type="number"
                          min={1}
                          max={1000000}
                          step={1}
                          aria-label={`Peso de ${card.name}`}
                          value={card.weight}
                          onChange={(e) => {
                            const nextW = Number(e.target.value);
                            setSelected((prev) =>
                              prev.map((item) =>
                                item.id === card.id ? { ...item, weight: nextW } : item,
                              ),
                            );
                            setDirty(true);
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="secondary"
                        aria-label={`Remover ${card.name}`}
                        onClick={() => {
                          setSelected((prev) => prev.filter((item) => item.id !== card.id));
                          setDirty(true);
                        }}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
            </div>

            <div className="full pack-odds">
              <div className="tile-head">
                <h3>Probabilidades estimadas por carta</h3>
                <span id="pack-odds-total">Peso total: {format(oddsData.sum)}</span>
              </div>
              <div className="pack-bulk-weights">
                <label>
                  Raridade
                  <select
                    id="pack-bulk-rarity"
                    value={bulkRarity}
                    onChange={(e) => {
                      const nextR = e.target.value as LegacyRarity;
                      setBulkRarity(nextR);
                      setBulkWeight(String(DEFAULT_WEIGHTS[nextR] || 100));
                    }}
                  >
                    {RARITIES.map(([val, title]) => (
                      <option key={val} value={val}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Peso por carta
                  <input
                    id="pack-bulk-weight"
                    type="number"
                    min={1}
                    max={1000000}
                    step={1}
                    value={bulkWeight}
                    onChange={(e) => setBulkWeight(e.target.value)}
                  />
                </label>
                <button
                  id="pack-apply-weight"
                  type="button"
                  className="secondary"
                  onClick={handleApplyBulkWeight}
                >
                  Aplicar peso a esta raridade
                </button>
              </div>

              <div id="pack-odds-bars" className="pack-odds-bars">
                {RARITIES.map(([r, label]) => {
                  const percent = oddsData.sum ? (100 * oddsData.totals[r]) / oddsData.sum : 0;
                  return (
                    <div key={r} className="pack-odds-line">
                      <span>{label}</span>
                      <div className="pack-odds-track">
                        <progress
                          className="pack-odds-progress"
                          max={100}
                          value={Number(percent.toFixed(3))}
                          aria-label={`Probabilidade de ${label}`}
                        />
                      </div>
                      <strong>{percent.toFixed(1).replace('.', ',')}%</strong>
                    </div>
                  );
                })}
              </div>

              <p className="footnote">
                Cada carta tem chance proporcional ao seu peso. Os percentuais são recalculados por
                categoria (não são chances oficiais de boosters físicos). Cartas proibidas não
                entram no sorteio. Aplique pesos por raridade em lote acima ou ajuste cada carta
                individualmente; a banlist e as raridades globais podem alterar a distribuição
                efetiva.
              </p>
            </div>

            <div className="full pack-form-actions">
              <button
                id="pack-save"
                type="submit"
                className="primary"
                disabled={saveMutation.isPending}
              >
                Salvar booster
              </button>
              <button
                id="pack-delete"
                type="button"
                className="secondary"
                hidden={!activePack || Boolean(activePack.isOriginal)}
                disabled={deleteMutation.isPending}
                onClick={async () => {
                  if (!activePack || activePack.isOriginal) return;
                  if (
                    !await confirmDialog(
                      `Excluir definitivamente "${activePack.name}"? A exclusão só é permitida quando não existem compras registradas.`,
                    )
                  ) {
                    return;
                  }
                  deleteMutation.mutate();
                }}
              >
                Excluir booster personalizado
              </button>
            </div>
          </form>
        </article>
      </div>

      <p
        id="pack-status"
        className={`global-message${statusMsg.error ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {statusMsg.text}
      </p>
    </section>
  );
}
