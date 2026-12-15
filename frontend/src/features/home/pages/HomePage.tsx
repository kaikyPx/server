import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useBodyClass } from '@/lib/legacyStyles';
import { CACHE_TIMES } from '@/lib/queryClient';
import { useSession } from '@/features/auth/hooks/useSession';
import {
  fetchHomeOverview,
  type HomeBanlistEntry,
} from '@/features/home/services/home.service';

const BANLIST_SYMBOLS: Record<string, string> = {
  forbidden: 'banlist-forbidden.svg',
  limited: 'banlist-limited.svg',
  'semi-limited': 'banlist-semi-limited.svg',
};

const BANLIST_COPIES: Record<string, number> = {
  forbidden: 0,
  limited: 1,
  'semi-limited': 2,
};

const VIEW_TO_PATH: Record<string, string> = {
  inicio: '/',
  loja: '/loja',
  diamantes: '/diamantes',
  torneios: '/torneios',
  ranking: '/ranking',
  perfil: '/perfil',
  decks: '/decks',
  duelo: '/duelo',
  clans: '/clans',
  colecao: '/colecao',
  cartas: '/cartas',
  missoes: '/missoes',
  chat: '/chat',
};

function formatDatePt(raw?: string | null): string {
  if (!raw) return 'Data não informada';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

function statusLabel(status: string): string {
  if (status === 'forbidden') return 'PROIBIDA';
  if (status === 'limited') return 'LIMITADA';
  if (status === 'semi-limited') return 'SEMI-LIMITADA';
  return 'LIVRE';
}

function normalizeBanlistEntries(entries?: HomeBanlistEntry[]) {
  const unique = new Map<
    string,
    { name: string; cardId: number; status: string; maxCopies: number }
  >();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || !(entry.status in BANLIST_COPIES)) continue;
    const id = Number(entry.cardId || entry.id || 0);
    const name = String(entry.name || `Carta #${id}`);
    const identity =
      name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim() || `id:${id}`;
    const maxCopies = BANLIST_COPIES[entry.status];
    const current = unique.get(identity);
    if (!current || maxCopies < current.maxCopies) {
      unique.set(identity, { name, cardId: id, status: entry.status, maxCopies });
    }
  }
  return Array.from(unique.values()).sort(
    (a, b) => a.maxCopies - b.maxCopies || a.name.localeCompare(b.name, 'pt-BR'),
  );
}

export default function HomePage() {
  const navigate = useNavigate();
  const { data: user } = useSession();
  const [banlistModalOpen, setBanlistModalOpen] = useState(false);
  const [banlistSearch, setBanlistSearch] = useState('');
  const [banlistFilter, setBanlistFilter] = useState<'all' | 'forbidden' | 'limited' | 'semi-limited'>('all');

  useBodyClass('home-banlist-open', banlistModalOpen);

  const query = useQuery({
    queryKey: ['home', 'overview'],
    queryFn: fetchHomeOverview,
    staleTime: CACHE_TIMES.USER.staleTime,
  });

  const data = query.data;
  const allBanlistEntries = useMemo(
    () => normalizeBanlistEntries(data?.banlist?.entries),
    [data?.banlist?.entries],
  );

  const banlistCounts = useMemo(() => {
    const counts = { forbidden: 0, limited: 0, 'semi-limited': 0 };
    for (const entry of allBanlistEntries) {
      if (entry.status in counts) {
        counts[entry.status as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [allBanlistEntries]);

  const filteredBanlist = useMemo(() => {
    const q = banlistSearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return allBanlistEntries.filter(
      (entry) =>
        (banlistFilter === 'all' || entry.status === banlistFilter) &&
        (!q ||
          `${entry.name} ${entry.cardId}`
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .includes(q)),
    );
  }, [allBanlistEntries, banlistFilter, banlistSearch]);

  return (
    <>
      <section
        className="view active md-home-view arena-home-view"
        id="view-inicio"
        aria-label="Página inicial do MetaDuel"
      >
        <div className="arena-home-layout">
            <section id="arena-welcome" className="arena-welcome" aria-label="Bem-vindo ao MetaDuel">
              <div className="arena-welcome-lines" aria-hidden="true" />
              <div className="arena-welcome-card-stack arena-welcome-cards-left" aria-hidden="true">
                <span className="arena-card-back" />
                <span className="arena-card-back" />
              </div>
              <div className="arena-welcome-card-stack arena-welcome-cards-right" aria-hidden="true">
                <span className="arena-card-back" />
                <span className="arena-card-back" />
              </div>
              <div className="arena-welcome-emblem" aria-hidden="true">
                𓂀
              </div>
              <div className="arena-welcome-content">
                <img
                  className="arena-welcome-brand"
                  src="/assets/identity/metaduel-logo-prata-transparente.png"
                  alt="MetaDuel TCG Online"
                />
                <h2>
                  Seu legado começa <em>na arena.</em>
                </h2>
                <p>
                  Construa um deck lendário, enfrente duelistas reais e conquiste o topo da arena.
                  Sua próxima grande jogada começa agora.
                </p>
                <div className="arena-welcome-actions">
                  <button
                    className="arena-cta"
                    type="button"
                    onClick={() => navigate('/duelo')}
                  >
                    ⚔ JOGAR AGORA <span>↗</span>
                  </button>
                  <button
                    className="arena-secondary"
                    type="button"
                    onClick={() => navigate('/decks')}
                  >
                    Preparar meu deck
                  </button>
                </div>
              </div>
              <div className="portal-hero-gallery" aria-hidden="true">
                <div className="portal-hero-orbit portal-hero-orbit-a" />
                <div className="portal-hero-orbit portal-hero-orbit-b" />
                <div className="portal-hero-glyph">𓂀</div>
                <div className="portal-pack portal-pack-back">
                  <img src="/assets/packs/metaduel-spell-ruler-pack.jpg" alt="" loading="lazy" />
                </div>
                <div className="portal-pack portal-pack-front">
                  <img src="/assets/packs/metaduel-lob-blue-eyes-pack.jpg" alt="" loading="lazy" />
                </div>
              </div>
            </section>

            <section className="arena-home-news" aria-labelledby="home-news-title">
              <div className="md-home-section-head">
                <div>
                  <div className="md-home-section-kicker">DIÁRIO DO SANTUÁRIO</div>
                  <h2 id="home-news-title">
                    Últimas notícias <em>&amp; atualizações</em>
                  </h2>
                  <p>Comunicados publicados pela administração do MetaDuel.</p>
                </div>
                <span className="md-home-section-mark">✦</span>
              </div>

              <div id="home-news-grid" className="md-home-news-grid">
                {query.isPending ? (
                  <div className="md-home-loading">Consultando notícias…</div>
                ) : !data?.news?.length ? (
                  <div className="md-home-empty">
                    Ainda não há notícias publicadas. Volte em breve para conferir as novidades da
                    arena.
                  </div>
                ) : (
                  data.news.slice(0, 12).map((item) => {
                    const targetPath = item.actionView ? VIEW_TO_PATH[item.actionView] : undefined;
                    return (
                      <article key={item.id} className="md-home-news-card">
                        {item.imageUrl ? (
                          <img
                            className="md-home-news-poster"
                            src={item.imageUrl}
                            alt={item.title || 'Notícia'}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : null}
                        <div className="md-home-news-top">
                          <span className="md-home-news-category">
                            {item.category || 'NOVIDADE'}
                          </span>
                          <span className="md-home-news-version">
                            {item.publishedAt ? formatDatePt(item.publishedAt) : 'NOTÍCIA'}
                          </span>
                        </div>
                        <span className="md-home-news-icon" aria-hidden="true">
                          ✦
                        </span>
                        <h3>{item.title || 'Atualização do MetaDuel'}</h3>
                        <p>{item.description || ''}</p>
                        {item.actionLabel && targetPath ? (
                          <button
                            className="md-home-news-link"
                            type="button"
                            onClick={() => navigate(targetPath)}
                          >
                            {item.actionLabel} <b>↗</b>
                          </button>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            <section className="md-home-intel-grid arena-home-intel">
              <article
                className="md-home-panel md-home-banlist-panel"
                aria-labelledby="home-banlist-title"
              >
                <header className="md-home-panel-head">
                  <div>
                    <div className="md-home-section-kicker">REGRAS DA ARENA</div>
                    <h2 id="home-banlist-title">
                      Banlist <em>do MetaDuel</em>
                    </h2>
                    <p id="home-banlist-meta">
                      {data?.banlist
                        ? `${data.banlist.format || 'Formato do jogo'} · Vigente desde ${formatDatePt(data.banlist.effectiveDate)}`
                        : 'Carregando data de vigência…'}
                    </p>
                  </div>
                  <span className="md-home-panel-icon">⚖</span>
                </header>

                <div className="md-home-banlist-stats" id="home-banlist-stats">
                  {(['forbidden', 'limited', 'semi-limited'] as const).map((key) => (
                    <span key={key} className={`md-home-banlist-stat ${key}`}>
                      <img
                        className="banlist-summary-icon"
                        src={`/assets/icons/${BANLIST_SYMBOLS[key]}`}
                        alt=""
                      />
                      <strong>{banlistCounts[key]}</strong>
                      <small>
                        {key === 'forbidden'
                          ? 'PROIBIDAS'
                          : key === 'limited'
                            ? 'LIMITADAS'
                            : 'SEMI-LIMITADAS'}
                      </small>
                    </span>
                  ))}
                </div>

                <div className="md-home-banlist-preview" id="home-banlist-preview">
                  {query.isPending ? (
                    <div className="md-home-loading">Sincronizando lista de cópias…</div>
                  ) : allBanlistEntries.length === 0 ? (
                    <div className="md-home-empty">
                      Nenhuma restrição especial cadastrada. O limite padrão de 3 cópias continua
                      valendo.
                    </div>
                  ) : (
                    allBanlistEntries.slice(0, 6).map((entry) => {
                      const label = statusLabel(entry.status);
                      return (
                        <article
                          key={`${entry.cardId}-${entry.name}`}
                          className="md-home-banlist-row md-home-banlist-deck-card"
                        >
                          <div className="md-home-banlist-card-art">
                            {entry.cardId > 0 ? (
                              <span className="md-home-banlist-art-link">
                                <img
                                  className="md-home-banlist-art"
                                  src={`https://images.ygoprodeck.com/images/cards/${entry.cardId}.jpg`}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  alt={`Arte de ${entry.name}`}
                                />
                              </span>
                            ) : (
                              <span className="md-home-banlist-no-art" role="img">
                                ▧
                              </span>
                            )}
                            <span
                              className="md-home-banlist-symbol"
                              title={`${label}: ${entry.maxCopies} cópias`}
                            >
                              <img
                                src={`/assets/icons/${BANLIST_SYMBOLS[entry.status]}`}
                                alt=""
                                width={29}
                                height={29}
                              />
                            </span>
                          </div>
                          <div className="md-home-banlist-copy">
                            <strong title={entry.name}>{entry.name}</strong>
                            <small>
                              Máximo de {entry.maxCopies}{' '}
                              {entry.maxCopies === 1 ? 'cópia' : 'cópias'} no deck
                            </small>
                          </div>
                          <span className={`md-home-banlist-status ${entry.status}`}>{label}</span>
                        </article>
                      );
                    })
                  )}
                </div>

                <footer className="md-home-panel-footer">
                  <small>Restrições aplicadas à validação de decks.</small>
                  <button
                    type="button"
                    id="home-banlist-open"
                    className="md-home-outline-button"
                    onClick={() => setBanlistModalOpen(true)}
                  >
                    CONSULTAR LISTA ↗
                  </button>
                </footer>
              </article>

              <article
                className="md-home-panel md-home-roadmap-panel"
                aria-labelledby="home-roadmap-title"
              >
                <header className="md-home-panel-head">
                  <div>
                    <div className="md-home-section-kicker">O QUE VEM PELA FRENTE</div>
                    <h2 id="home-roadmap-title">
                      Próximos <em>capítulos</em>
                    </h2>
                    <p>Planos e novidades compartilhados pela administração.</p>
                  </div>
                  <span className="md-home-panel-icon">𓋹</span>
                </header>

                <div id="home-roadmap-grid" className="md-home-roadmap-list">
                  {query.isPending ? (
                    <div className="md-home-loading">Carregando planejamento…</div>
                  ) : !data?.roadmap?.length ? (
                    <div className="md-home-empty">
                      Novos itens do roadmap serão publicados aqui.
                    </div>
                  ) : (
                    data.roadmap.map((item, idx) => (
                      <article key={item.id ?? idx} className="md-home-roadmap-item">
                        <span className="md-home-roadmap-icon" aria-hidden="true">
                          {item.icon || '✦'}
                        </span>
                        <div className="md-home-roadmap-copy">
                          <small>{item.category || 'PLANEJAMENTO'}</small>
                          <strong>{item.title || 'Próxima atualização'}</strong>
                          <p>{item.description || ''}</p>
                        </div>
                        <span className="md-home-roadmap-status">
                          {item.status || 'Em planejamento'}
                        </span>
                      </article>
                    ))
                  )}
                </div>

                <footer className="md-home-roadmap-note">
                  Os próximos capítulos são comunicados oficiais. Datas só serão confirmadas quando
                  anunciadas.
                </footer>
              </article>
            </section>

            <section className="arena-home-stats" aria-label="Resumo da arena">
              <article>
                <span className="arena-stat-glyph">▧</span>
                <div>
                  <small>CARTAS APROVADAS</small>
                  <strong id="stat-cards">
                    {data?.stats?.activeCards != null
                      ? data.stats.activeCards.toLocaleString('pt-BR')
                      : '—'}
                  </strong>
                </div>
              </article>
              <article>
                <span className="arena-stat-glyph">◈</span>
                <div>
                  <small>BOOSTERS ATIVOS</small>
                  <strong id="home-stat-packs">
                    {data?.stats?.activePacks != null
                      ? data.stats.activePacks.toLocaleString('pt-BR')
                      : '—'}
                  </strong>
                </div>
              </article>
              <article>
                <span className="arena-stat-glyph">♛</span>
                <div>
                  <small>SEU RANKING</small>
                  <strong id="stat-rating">
                    {Number(user?.rating ?? 0).toLocaleString('pt-BR')}
                  </strong>
                </div>
              </article>
              <article>
                <span className="arena-stat-glyph">▤</span>
                <div>
                  <small>SEUS DECKS</small>
                  <strong id="stat-decks">{(data?.decks?.length ?? 0).toLocaleString('pt-BR')}</strong>
                </div>
              </article>
            </section>
        </div>
      </section>

      {banlistModalOpen ? (
        <div
          className="md-home-banlist-modal"
          id="home-banlist-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-banlist-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBanlistModalOpen(false);
          }}
        >
          <section className="md-home-banlist-dialog">
            <button
              type="button"
              className="md-home-banlist-close"
              id="home-banlist-close"
              aria-label="Fechar lista"
              onClick={() => setBanlistModalOpen(false)}
            >
              ×
            </button>
            <div className="md-home-section-kicker">FORMATO ATIVO · META DUEL</div>
            <h2 id="home-banlist-modal-title">
              Lista de <em>restrições</em>
            </h2>
            <p id="home-banlist-modal-meta">
              {data?.banlist
                ? `${data.banlist.format || 'Formato do MetaDuel'} · Vigência: ${formatDatePt(data.banlist.effectiveDate)}. Cartas não listadas são livres, com limite padrão de 3 cópias por nome.`
                : 'Lista aplicada à construção e validação de decks.'}
            </p>
            <div className="home-banlist-controls">
              <label htmlFor="home-banlist-search">
                Pesquisar carta
                <input
                  id="home-banlist-search"
                  type="search"
                  placeholder="Nome ou ID da carta"
                  autoComplete="off"
                  value={banlistSearch}
                  onChange={(e) => setBanlistSearch(e.target.value)}
                />
              </label>
              <div className="home-banlist-filters" role="group" aria-label="Filtrar restrições gerais">
                {(
                  [
                    ['all', 'Todas'],
                    ['forbidden', 'Proibidas'],
                    ['limited', 'Limitadas'],
                    ['semi-limited', 'Semi-limitadas'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={banlistFilter === key ? 'active' : undefined}
                    aria-pressed={banlistFilter === key}
                    onClick={() => setBanlistFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div id="home-banlist-results-count" className="home-banlist-results-count" aria-live="polite">
              {filteredBanlist.length} de {allBanlistEntries.length} cartas restritas
            </div>
            <div className="md-home-banlist-modal-list" id="home-banlist-modal-list">
              {filteredBanlist.length === 0 ? (
                <div className="md-home-empty">
                  Nenhuma carta corresponde aos filtros selecionados.
                </div>
              ) : (
                filteredBanlist.map((entry) => {
                  const label = statusLabel(entry.status);
                  return (
                    <article
                      key={`${entry.cardId}-${entry.name}`}
                      className="md-home-banlist-modal-row md-home-banlist-deck-card"
                    >
                      <div className="md-home-banlist-card-art">
                        {entry.cardId > 0 ? (
                          <span className="md-home-banlist-art-link">
                            <img
                              className="md-home-banlist-art"
                              src={`https://images.ygoprodeck.com/images/cards/${entry.cardId}.jpg`}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              alt={`Arte de ${entry.name}`}
                            />
                          </span>
                        ) : (
                          <span className="md-home-banlist-no-art" role="img">
                            ▧
                          </span>
                        )}
                        <span className="md-home-banlist-symbol">
                          <img
                            src={`/assets/icons/${BANLIST_SYMBOLS[entry.status]}`}
                            alt=""
                            width={29}
                            height={29}
                          />
                        </span>
                      </div>
                      <div className="md-home-banlist-copy">
                        <strong title={entry.name}>{entry.name}</strong>
                        <small>
                          Máximo de {entry.maxCopies}{' '}
                          {entry.maxCopies === 1 ? 'cópia' : 'cópias'} no deck
                        </small>
                      </div>
                      <span className={`md-home-banlist-status ${entry.status}`}>{label}</span>
                    </article>
                  );
                })
              )}
            </div>
            <a
              className="md-home-source-link"
              id="home-banlist-source"
              href={data?.banlist?.sourceUrl || 'https://www.yugioh-card.com/en/limited/'}
              target="_blank"
              rel="noopener noreferrer"
            >
              Consultar referência oficial ↗
            </a>
          </section>
        </div>
      ) : null}
    </>
  );
}
