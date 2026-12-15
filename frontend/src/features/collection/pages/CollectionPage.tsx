import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { CACHE_TIMES, queryKeys } from '@/lib/queryClient';
import { useSectionHero } from '@/lib/useSectionHero';
import { useSession } from '@/features/auth/hooks/useSession';
import {
  fetchMyCollection,
  type GameCardItem,
} from '@/features/collection/services/collection.service';
import { CardDetailModal } from '@/features/collection/components/CardDetailModal';
import { useCardNames } from '@/components/shared/card-names/useCardNames';

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  rare: 'Rara',
  'super rare': 'Super rara',
  'ultra rare': 'Ultra rara',
  'secret rare': 'Secreta',
  tournament_exclusive: 'Exclusiva de Torneio',
};

const RARITY_RANK: Record<string, number> = {
  common: 1,
  rare: 2,
  'super rare': 3,
  'ultra rare': 4,
  'secret rare': 5,
  tournament_exclusive: 6,
};

export default function CollectionPage() {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const hero = useSectionHero('colecao');
  const cardNames = useCardNames();
  const [search, setSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'quantity' | 'rarity' | 'attack'>('name');
  const [selectedCard, setSelectedCard] = useState<GameCardItem | null>(null);

  const query = useQuery({
    queryKey: queryKeys.collection.mine,
    queryFn: fetchMyCollection,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const allCards = query.data?.cards ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = allCards.filter((card) => {
      if (!card) return false;
      if (rarityFilter !== 'all' && String(card.rarity || '').toLowerCase() !== rarityFilter) {
        return false;
      }
      if (!term) return true;
      return (
        cardNames.matches(card, term) ||
        String(card.id).includes(term) ||
        String(card.type || '').toLowerCase().includes(term)
      );
    });
    list.sort((a, b) => {
      const nameA = cardNames.name(a);
      const nameB = cardNames.name(b);
      if (sortBy === 'quantity') {
        return Number(b.quantity || 0) - Number(a.quantity || 0) || nameA.localeCompare(nameB, 'pt-BR');
      }
      if (sortBy === 'rarity') {
        const ra = RARITY_RANK[String(a.rarity || '').toLowerCase()] || 0;
        const rb = RARITY_RANK[String(b.rarity || '').toLowerCase()] || 0;
        return rb - ra || nameA.localeCompare(nameB, 'pt-BR');
      }
      if (sortBy === 'attack') {
        return Number(b.atk || 0) - Number(a.atk || 0) || nameA.localeCompare(nameB, 'pt-BR');
      }
      return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
    });
    return list;
  }, [allCards, search, rarityFilter, sortBy, cardNames]);

  const totalCopies = allCards.reduce((sum, c) => sum + Number(c.quantity || 0), 0);

  return (
    <section className="view active" id="view-colecao">
      <div className={`section-title-row md-section-hero${hero.imageUrl ? ' has-cover' : ''}`}>
        {hero.imageUrl ? (
          <img
            className="md-section-cover-media"
            src={hero.imageUrl}
            data-focus={hero.imageFocus}
            alt=""
            aria-hidden="true"
            decoding="async"
          />
        ) : null}
        <div>
          <div className="eyebrow">
            <span className="eyebrow-line" /> {hero.eyebrow || 'COLLECTION / INVENTORY'}
          </div>
          <h1>
            {hero.titlePrefix != null ? `${hero.titlePrefix} ` : 'Minha '}
            <span>{hero.titleAccent || 'coleção'}</span>
          </h1>
          <p className="hero-subtitle">
            {hero.description ||
              'Somente cartas desta coleção podem ser usadas nos seus decks. Cópias e variantes de raridade ficam salvas na sua conta.'}
          </p>
        </div>
        <div className="title-glyph">▧</div>
      </div>

      <div className="collection-summary stats-grid collection-vault-stats">
        <article className="stat-card">
          <div className="stat-icon gold">𓆣</div>
          <div>
            <small>CARTAS NO COFRE</small>
            <strong id="collection-total">{totalCopies.toLocaleString('pt-BR')}</strong>
            <span>Inclui todas as cópias</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon blue">✦</div>
          <div>
            <small>VARIANTES</small>
            <strong id="collection-unique">{allCards.length.toLocaleString('pt-BR')}</strong>
            <span>Cartas e raridades distintas</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon gold">
            <img className="currency-icon" src="/assets/game-icons/ouro.webp" alt="" />
          </div>
          <div>
            <small>OURO</small>
            <strong id="collection-wallet">
              {Number(query.data?.wallet?.coins ?? user?.coins ?? 0).toLocaleString('pt-BR')}
            </strong>
            <span>Moeda de jogo</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-icon diamond">
            <img className="currency-icon" src="/assets/game-icons/diamantes.webp" alt="" />
          </div>
          <div>
            <small>DIAMANTES</small>
            <strong id="collection-wallet-diamonds">
              {Number(query.data?.wallet?.diamonds ?? user?.diamonds ?? 0).toLocaleString('pt-BR')}
            </strong>
            <span>Apoio confirmado ao projeto</span>
          </div>
        </article>
      </div>

      <section className="panel collection-panel collection-vault-panel">
        <div className="collection-vault-heading">
          <div>
            <div className="eyebrow">
              <span className="eyebrow-line" /> O GRANDE ARQUIVO / ACERVO PESSOAL
            </div>
            <h2>
              Seu <span>tesouro de cartas</span>
            </h2>
            <p>
              Explore cada aquisição em sua arte completa. Selecione uma carta para abrir seu
              dossiê, consultar atributos, efeito e variante.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-small"
            id="refresh-collection-btn"
            onClick={() => void query.refetch()}
          >
            ↻ Atualizar acervo
          </button>
        </div>

        <div className="collection-vault-toolbar">
          <label className="collection-search-wrap">
            <span aria-hidden="true">⌕</span>
            <input
              className="form-control"
              id="collection-filter"
              placeholder="Buscar pelo nome da carta..."
              maxLength={100}
              autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>

          <label className="collection-select-wrap">
            <span>RARIDADE</span>
            <select
              className="form-control"
              id="collection-rarity-filter"
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value)}
            >
              <option value="all">Todas as raridades</option>
              <option value="common">Comum</option>
              <option value="rare">Rara</option>
              <option value="super rare">Super rara</option>
              <option value="ultra rare">Ultra rara</option>
              <option value="secret rare">Secreta</option>
              <option value="tournament_exclusive">Exclusiva de Torneio</option>
            </select>
          </label>

          <label className="collection-select-wrap">
            <span>ORDENAR</span>
            <select
              className="form-control"
              id="collection-sort"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'name' | 'quantity' | 'rarity' | 'attack')
              }
            >
              <option value="name">Nome · A–Z</option>
              <option value="quantity">Maior quantidade</option>
              <option value="rarity">Maior raridade</option>
              <option value="attack">Maior ATK</option>
            </select>
          </label>
        </div>

        <div className="collection-vault-results-bar">
          <span className="collection-results-count" id="collection-result-count">
            {filtered.length.toLocaleString('pt-BR')}{' '}
            {filtered.length === 1 ? 'variante encontrada' : 'variantes encontradas'}
          </span>
          <span>
            Selecione uma carta para abrir o dossiê completo <b>↗</b>
          </span>
        </div>

        <div id="collection-results" className="collection-gallery-grid">
          {query.isPending ? (
            <div className="empty-state collection-empty-state">
              <div className="empty-glyph">𓆣</div>
              <strong>Carregando seu acervo…</strong>
            </div>
          ) : filtered.length === 0 ? (
            allCards.length === 0 ? (
              <div className="empty-state collection-empty-state">
                <div className="empty-glyph">𓆣</div>
                <strong>Seu cofre ainda está vazio</strong>
                <p>
                  Visite a loja, abra boosters e volte para descobrir suas cartas conquistadas.
                </p>
                <button
                  className="btn btn-outline btn-small"
                  type="button"
                  onClick={() => navigate('/loja')}
                >
                  Explorar a loja
                </button>
              </div>
            ) : (
              <div className="empty-state collection-empty-state">
                <div className="empty-glyph">⌕</div>
                <strong>Nenhuma carta encontrada</strong>
                <p>Altere o nome buscado, a raridade ou a ordenação.</p>
                <button
                  className="btn btn-outline btn-small"
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setRarityFilter('all');
                    setSortBy('name');
                  }}
                >
                  Limpar filtros
                </button>
              </div>
            )
          ) : (
            filtered.map((card) => {
              const monster = String(card.type || '').toLowerCase().includes('monster');
              const rarity = String(card.rarity || 'common').toLowerCase();
              const rarityClass = rarity.replace(/[^a-z0-9_-]+/g, '-');

              return (
                <button
                  key={`${card.id}-${rarity}`}
                  type="button"
                  className={`owned-card-card rarity-frame-${rarityClass}`}
                  aria-label={`Abrir dossiê de ${cardNames.name(card)} — ${RARITY_LABELS[rarity] || rarity} — ${card.quantity ?? 0} cópia(s)`}
                  onClick={() => setSelectedCard(card)}
                >
                  <span className="owned-card-visual">
                    <span className="owned-card-art-frame">
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={`Carta completa: ${cardNames.name(card)}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="owned-card-no-art">✧</span>
                      )}
                    </span>
                    <span className={`owned-card-rarity rarity-${rarityClass}`}>
                      {RARITY_LABELS[rarity] || rarity}
                    </span>
                    <span className="owned-card-quantity">×{card.quantity ?? 0}</span>
                  </span>
                  <span className="owned-card-copy">
                    <span className="owned-card-index">ARQUIVO Nº {card.id}</span>
                    <strong className="owned-card-name">{cardNames.name(card)}</strong>
                    <span className="owned-card-stats">
                      {monster ? (
                        <>
                          <span>
                            <small>ATK</small>
                            <strong>
                              {card.atk == null ? '—' : Number(card.atk).toLocaleString('pt-BR')}
                            </strong>
                          </span>
                          <span>
                            <small>DEF</small>
                            <strong>
                              {card.def == null ? '—' : Number(card.def).toLocaleString('pt-BR')}
                            </strong>
                          </span>
                        </>
                      ) : (
                        <span className="owned-card-type-stat">
                          {card.type || card.race || 'Carta'}
                        </span>
                      )}
                    </span>
                    <span className="owned-card-open-label">
                      ABRIR DOSSIÊ <b>↗</b>
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      <CardDetailModal
        card={selectedCard}
        collectionVariant
        onClose={() => setSelectedCard(null)}
      />
    </section>
  );
}
