import { useState } from 'react';
import { ChevronRight, Trophy } from 'lucide-react';
import { PlayerName } from '@/components/shared/player-name/PlayerName';
import type { ClanDetail } from '../services/clans.service';

type Item = ClanDetail['trophies'][number];

const labels: Record<string, string> = {
  gold: '1º lugar · Ouro',
  silver: '2º lugar · Prata',
  bronze: '3º lugar · Bronze',
};

const FILTER_OPTIONS = [
  ['all', 'Todos'],
  ['gold', 'Ouro'],
  ['silver', 'Prata'],
  ['bronze', 'Bronze'],
  ['season', 'Temporadas'],
] as const;

export function trophyLabel(t: Item) {
  return t.kind === 'season' ? `${t.placement ?? '—'}º lugar · Temporada` : labels[t.type] || 'Pódio';
}

export function trophyArt(t: Item) {
  return (
    t.trophyImage ||
    (t.kind !== 'season' && ['gold', 'silver', 'bronze'].includes(t.type)
      ? `/assets/trophies/trophy-${t.type}.png`
      : null)
  );
}

export interface ClanTrophyShowcaseProps {
  trophies: Item[];
  onManageRewards?: () => void;
}

export default function ClanTrophyShowcase({ trophies, onManageRewards }: ClanTrophyShowcaseProps) {
  const [filter, setFilter] = useState<string>('all');
  const [page, setPage] = useState(0);

  const matches = (t: Item, key: string) => key === 'all' || (key === 'season' ? t.kind === 'season' : t.kind !== 'season' && t.type === key);
  const list = trophies.filter(t => matches(t, filter));
  const pages = Math.max(1, Math.ceil(list.length / 12));
  const index = Math.min(page, pages - 1);

  return (
    <section className="ca-trophy-showcase" aria-label="Vitrine de troféus do clã">
      <header className="ca-trophy-header">
        <div className="ca-trophy-heading">
          <span className="ca-trophy-kicker">VITRINE DE RECOMPENSAS</span>
          <h3>
            <Trophy size={18} aria-hidden="true" /> Vitrine de troféus
          </h3>
        </div>
        <div className="ca-trophy-header-actions">
          <b className="ca-trophy-count">
            {trophies.length} {trophies.length === 1 ? 'conquista' : 'conquistas'}
          </b>
          {onManageRewards ? (
            <button type="button" className="ca-more" onClick={onManageRewards}>
              Gerenciar recompensas
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      <p className="ca-trophy-subtitle">
        Conquistas dos membros atuais e troféus históricos registrados no clã.
      </p>

      <div className="ca-trophy-filters" role="group" aria-label="Filtrar troféus por categoria">
        {FILTER_OPTIONS.map(([key, label]) => {
          const count = trophies.filter(t => matches(t, key)).length;
          return (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                setPage(0);
              }}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>

      {list.length ? (
        <div className="ca-trophy-grid">
          {list.slice(index * 12, index * 12 + 12).map((t) => {
            const art = trophyArt(t);
            return (
              <article key={t.id} className={`ca-trophy-item ca-trophy-${t.type}`}>
                <div className="ca-trophy-art">
                  {art ? (
                    <img src={art} alt={t.trophyTitle || trophyLabel(t)} loading="lazy" />
                  ) : (
                    <Trophy size={36} aria-hidden="true" />
                  )}
                </div>
                <b>{t.trophyTitle || trophyLabel(t)}</b>
                <strong>{t.tournamentTitle}</strong>
                {t.kind === 'season' ? <small>{trophyLabel(t)}</small> : null}
                <small>
                  <PlayerName name={t.winnerUsername || 'Duelista'} userId={t.winnerUserId} />
                </small>
                <small>{t.source === 'clan' ? 'Histórico do clã' : 'Conquista de integrante'}</small>
                {t.createdAt ? (
                  <small>{new Date(t.createdAt).toLocaleDateString('pt-BR')}</small>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="ca-trophy-empty">
          <Trophy size={22} aria-hidden="true" />
          <p className="ca-empty">Nenhum troféu nesta categoria.</p>
        </div>
      )}

      {pages > 1 ? (
        <div className="ca-trophy-pages">
          <button type="button" disabled={index === 0} onClick={() => setPage(index - 1)}>
            Anterior
          </button>
          <span>
            {index + 1} / {pages}
          </span>
          <button type="button" disabled={index === pages - 1} onClick={() => setPage(index + 1)}>
            Próxima
          </button>
        </div>
      ) : null}
    </section>
  );
}
