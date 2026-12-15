import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { CACHE_TIMES } from '@/lib/queryClient';
import { useSectionHero } from '@/lib/useSectionHero';
import {
  fetchCatalogCards,
  type GameCardItem,
} from '@/features/collection/services/collection.service';
import { CardDetailModal } from '@/features/collection/components/CardDetailModal';
import { useCardNames } from '@/components/shared/card-names/useCardNames';

const PAGE_LIMIT = 48;

export default function CatalogPage() {
  const navigate = useNavigate();
  const hero = useSectionHero('cartas');
  const cardNames = useCardNames();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selectedCard, setSelectedCard] = useState<GameCardItem | null>(null);

  const query = useQuery({
    queryKey: ['cards', 'catalog', q, page],
    queryFn: () => fetchCatalogCards({ q, offset: (page - 1) * PAGE_LIMIT, limit: PAGE_LIMIT }),
    staleTime: CACHE_TIMES.STATIC.staleTime,
    gcTime: CACHE_TIMES.STATIC.gcTime,
  });

  const cards = query.data?.data ?? [];
  const totalInGame = query.data?.totalInGame ?? query.data?.total ?? cards.length;

  return (
    <section className="view active" id="view-cartas">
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
            <span className="eyebrow-line" /> {hero.eyebrow || 'GAME CATALOG / CARD ARCHIVE'}
          </div>
          <h1>
            {hero.titlePrefix != null ? `${hero.titlePrefix} ` : 'Explorar '}
            <span>{hero.titleAccent || 'cartas'}</span>
          </h1>
          <p className="hero-subtitle">
            {hero.description ||
              'Explore apenas as cartas habilitadas no pool atual do MetaDuel. A base externa ajuda a carregar os dados, mas não libera automaticamente todas as cartas existentes.'}
          </p>
        </div>
        <div className="title-glyph">▤</div>
      </div>

      <section className="panel search-panel">
        <form
          id="card-search-form"
          className="search-form"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQ(searchInput.trim());
          }}
        >
          <label className="search-input-wrap">
            <span>⌕</span>
            <input
              id="card-query"
              name="q"
              type="search"
              maxLength={100}
              placeholder="Pesquise nome, arquétipo ou ID…"
              autoComplete="off"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            {searchInput ? (
              <button
                type="button"
                className="clear-search"
                id="clear-search"
                aria-label="Limpar pesquisa"
                onClick={() => {
                  setSearchInput('');
                  setQ('');
                  setPage(1);
                }}
              >
                ×
              </button>
            ) : null}
          </label>
          <button className="btn btn-primary" type="submit">
            Pesquisar <span>↗</span>
          </button>
        </form>
        <div className="search-meta">
          <span id="search-caption">
            {query.isPending
              ? 'Carregando o catálogo habilitado para o jogo…'
              : `${totalInGame.toLocaleString('pt-BR')} cartas habilitadas no pool oficial.`}
          </span>
          <span className="source-tag">
            <span className="status-dot online" /> POOL OFICIAL DO JOGO
          </span>
        </div>
      </section>

      <div className="card-results-head">
        <div>
          <h2>
            Resultados{' '}
            <span className="result-number" id="result-count">
              {cards.length}
            </span>
          </h2>
          <p className="muted" id="results-description">
            {q ? `Exibindo resultados para “${q}” (página ${page}).` : `Página ${page} do catálogo oficial.`}
          </p>
        </div>
        <div className="result-view-tag">CARTAS HABILITADAS</div>
      </div>

      <div className="cards-grid" id="cards-results">
        {query.isPending ? (
          <div className="empty-state">
            <div className="empty-glyph">⌕</div>
            <strong>Consultando catálogo…</strong>
            <p>Aguarde enquanto carregamos as cartas habilitadas.</p>
          </div>
        ) : cards.length === 0 ? (
          <div className="empty-state catalog-empty">
            <div className="empty-glyph">⌕</div>
            <strong>Nenhuma carta encontrada</strong>
            <p>
              Procure por nome, arquétipo ou ID. Somente cartas habilitadas para o jogo podem
              aparecer aqui.
            </p>
          </div>
        ) : (
          cards.map((card) => {
            const isMonster = String(card.type || '').toLowerCase().includes('monster');
            const frameClass = String(card.frameType || '')
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, '-');
            const typeLabel = String(card.type || 'CARTA')
              .replace(/\s*\(.*?\)/g, '')
              .toUpperCase();
            const tags = [card.attribute, card.race, card.archetype].filter(Boolean).slice(0, 2);

            return (
              <article
                key={card.id}
                className={`card-tile card-tile-premium frame-${frameClass}`}
                data-card-id={card.id}
              >
                <button
                  className="card-art"
                  type="button"
                  aria-label={`Ver detalhes de ${cardNames.name(card)}`}
                  onClick={() => setSelectedCard(card)}
                >
                  {card.imageUrl ? (
                    <img
                      src={card.imageUrl}
                      alt={`Arte de ${cardNames.name(card)}`}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="no-art">✦</span>
                  )}
                  <span className="card-art-vignette" />
                  <span className="card-type-badge">{typeLabel}</span>
                  {card.level && isMonster ? (
                    <span className="card-level-badge">
                      {'✦'.repeat(Math.min(12, Number(card.level) || 0))}
                    </span>
                  ) : null}
                  <span className="card-hover-open">VER DOSSIÊ ↗</span>
                </button>

                <div className="card-tile-content">
                  <div className="card-name-row">
                    <h3>{cardNames.name(card)}</h3>
                    <span className="card-id">#{card.id}</span>
                  </div>
                  <div className="card-mini-tags">
                    {tags.length ? (
                      tags.map((t) => <span key={t}>{t}</span>)
                    ) : (
                      <span>{card.frameType || card.type || 'Carta'}</span>
                    )}
                  </div>
                  <div className="card-stats">
                    {isMonster ? (
                      <>
                        <span>
                          ATK <strong>{card.atk ?? '—'}</strong>
                        </span>
                        <span>
                          DEF <strong>{card.def ?? '—'}</strong>
                        </span>
                        {card.level ? (
                          <span>
                            NÍVEL <strong>{card.level}</strong>
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span>{card.race || card.frameType || 'Carta'}</span>
                    )}
                  </div>
                  <p className="card-desc">{cardNames.description(card) || 'Sem descrição cadastrada.'}</p>
                  <div className="card-tile-footer">
                    <button
                      type="button"
                      className="btn btn-outline card-buy-btn"
                      onClick={() => navigate('/loja')}
                    >
                      Ver na loja
                    </button>
                    <button
                      type="button"
                      className="card-info-btn"
                      title="Ver informações"
                      aria-label="Ver informações"
                      onClick={() => setSelectedCard(card)}
                    >
                      ⓘ
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      <div className="store-catalog-pagination">
        <span>Página {page}</span>
        <div>
          <button
            className="btn btn-outline btn-small"
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Anterior
          </button>
          <button
            className="btn btn-outline btn-small"
            type="button"
            disabled={cards.length < PAGE_LIMIT}
            onClick={() => setPage((p) => p + 1)}
          >
            Próxima →
          </button>
        </div>
      </div>

      <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
    </section>
  );
}
