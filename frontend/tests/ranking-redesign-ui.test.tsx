import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import RankingPage, { orderedClansRanking, orderedRanking } from '../src/features/ranking/pages/RankingPage';
import { queryKeys } from '../src/lib/queryClient';

const season = {
  id: 12,
  title: 'Eclipse dos Faraós',
  status: 'active',
  startAt: '2026-11-01T00:00:00Z',
  endAt: '2099-12-01T00:00:00Z',
};
const past = { ...season, id: 11, title: 'Temporada anterior', status: 'finished' };
const players = Array.from({ length: 25 }, (_, i) => ({
  id: i + 1,
  rank: i + 1,
  username: `Duelista ${i + 1}`,
  rating: 1450 - i,
  seasonPoints: 2500 - i * 10,
  wins: 20,
  losses: 5,
  games: 25,
  winRate: 80,
  avatarUrl: `/uploads/avatar-${i + 1}.gif`,
}));

function render({
  empty = false,
  outsider = false,
  custom = false,
  ended = false,
  guest = false,
  pending = false,
  single = false,
  general = false,
  clans = false,
  rating = 970,
}: {
  empty?: boolean;
  outsider?: boolean;
  custom?: boolean;
  ended?: boolean;
  guest?: boolean;
  pending?: boolean;
  single?: boolean;
  general?: boolean;
  clans?: boolean;
  rating?: number;
} = {}) {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const selected = ended ? past : season;
  q.setQueryData(
    queryKeys.auth.session,
    guest ? null : { id: outsider ? 500 : 4, username: 'Meu Duelista', rating, avatarUrl: '/uploads/me.gif' },
  );
  q.setQueryData(['competitive', 'seasons'], { current: season, seasons: [season, past] });
  if (!pending) {
    q.setQueryData(['ranking', 'active'], {
      season: empty ? null : selected,
      players: empty ? [] : single ? players.slice(0, 1) : players,
      totalPlayers: empty ? 0 : single ? 1 : 125,
      pointsPerWin: 30,
      pointsPerLoss: -20,
    });
  }
  if (general) {
    q.setQueryData(['ranking', 'general', outsider ? 500 : 4], {
      ranking: 'geral',
      season: null,
      players: players.map((p) => ({ ...p, seasonPoints: undefined, generalPoints: 800 - p.rank * 10 })),
      standing: outsider ? { id: 500, rank: 125, generalPoints: -10, wins: 1, losses: 2, games: 3, winRate: 33.3 } : null,
      totalPlayers: 125,
    });
  }
  if (clans && !pending) {
    q.setQueryData(queryKeys.clans.list, {
      clans: empty
        ? []
        : [
            { id: 1, rank: 1, name: 'Faraós Supremos', tag: 'FARA', logoUrl: '/uploads/clan-1.webp', ratingPoints: 3400, memberCount: 8, capacity: 10, leaderName: 'Yugi' },
            { id: 2, rank: 2, name: 'Dragões Brancos', tag: 'BEWD', logoUrl: null, ratingPoints: 2900, memberCount: 5, capacity: 10, leaderName: 'Kaiba' },
            { id: 3, rank: 3, name: 'Guardas do Milênio', tag: 'GDM', logoUrl: null, ratingPoints: 2150, memberCount: 2, capacity: 10, leaderName: 'Marik' },
          ],
    });
  }
  q.setQueryData(['competitive', 'season-prizes', selected.id], {
    prizes: [{ code: '1', from: 1, to: 1, gold: 12345, diamonds: 80, trophyTitle: 'Troféu Eclipse', trophyImageUrl: '/uploads/trophy.webp' }],
  });
  q.setQueryData(['home', 'overview'], {
    sectionHeroes: custom
      ? [
          {
            pageKey: 'ranking',
            published: true,
            imageUrl: '/uploads/site-posters/12345678901234567890123456789012.webp',
            eyebrow: 'CIRCUITO',
            title: 'Hall lendário',
          },
        ]
      : [],
  });
  try {
    return renderToStaticMarkup(
      <QueryClientProvider client={q}>
        <MemoryRouter initialEntries={[clans ? '/ranking?mode=clans' : general ? '/ranking?season=general' : '/ranking']}>
          <RankingPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  } finally {
    q.clear();
  }
}

test('pódio mantém ordem visual prata, ouro e bronze e pontos oficiais', () => {
  const h = render();
  assert.ok(h.indexOf('ra-place-2') < h.indexOf('ra-place-1'));
  assert.ok(h.indexOf('ra-place-1') < h.indexOf('ra-place-3'));
  assert.match(h, /2\.500/);
  assert.match(h, /avatar-1\.gif/);
  assert.match(h, /Eclipse dos Faraós/);
});

test('layout clean sem barra lateral nem sessão de temporadas temáticas', () => {
  const h = render({ empty: true });
  assert.doesNotMatch(h, /ra-sidebar/);
  assert.doesNotMatch(h, /competitive-season-area/);
  assert.doesNotMatch(h, /Temporadas temáticas/);
  assert.doesNotMatch(h, /Minhas informações/);
});

test('destaca o jogador logado na tabela e não marca visitante ou jogador fora da tabela', () => {
  const h = render();
  assert.match(h, /class="ra-self"/);
  assert.match(h, /VOCÊ/);
  assert.match(h, /2\.470/);
  assert.doesNotMatch(render({ outsider: true }), /class="ra-self"/);
  assert.doesNotMatch(render({ guest: true }), /class="ra-self"/);
});

test('paginação e total real, sem simular jogadores ausentes', () => {
  const h = render();
  assert.match(h, /id="ranking-total-players">125/);
  assert.match(h, /25 de 125 duelistas carregados/);
  assert.match(h, /Ver todos \(25\)/);
  assert.match(h, /aria-label="Próxima página"/);
  assert.doesNotMatch(h, /Duelista 25/);
});

test('prêmios reais e regras diferenciadas de bot recolhidos de forma discreta', () => {
  const h = render();
  assert.match(h, /12\.345 Ouro/);
  assert.match(h, /Troféu Eclipse/);
  assert.match(h, /Vitória contra bot/);
  assert.match(h, /\+10 PTS/);
  assert.match(h, /−20 PTS/);
});

test('título e eyebrow definidos no Pegasus são exibidos', () => {
  const h = render({ custom: true });
  assert.match(h, /CIRCUITO/);
  assert.match(h, /Hall <em>lendário<\/em>/);
});

test('sem jogadores, carregamento e pódio incompleto', () => {
  assert.match(render({ empty: true }), /Ainda não há duelistas classificados/);
  assert.match(render({ pending: true }), /Sincronizando classificação/);
  const h = render({ single: true });
  assert.match(h, /ra-podium-placeholder ra-place-2/);
  assert.match(h, /ra-podium-placeholder ra-place-3/);
});

test('seletor inclui temporada encerrada', () => {
  const h = render({ ended: true });
  assert.match(h, /Temporada anterior \(Encerrada\)/);
});

test('ordenação não altera a origem e prioriza colocação oficial', () => {
  const reversed = [...players].reverse();
  assert.equal(orderedRanking(reversed)[0].id, 1);
  assert.equal(reversed[0].id, 25);
});

test('geral mantém o pódio e pontos acumulados sem misturar premiação', () => {
  const h = render({ general: true });
  assert.match(h, /value="general" selected=""/);
  assert.match(h, /O pódio geral/);
  assert.match(h, /790/);
  assert.doesNotMatch(h, /Premiação da temporada|2\.500|Troféu Eclipse/);
});

test('emblema de Aprendiz é exibido para duelista com zero pontos', () => {
  const q = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  q.setQueryData(queryKeys.auth.session, null);
  q.setQueryData(['competitive', 'seasons'], { current: season, seasons: [season] });
  q.setQueryData(['ranking', 'active'], {
    season,
    players: [{ id: 99, rank: 1, username: 'Iniciante', rating: 0, seasonPoints: 0, wins: 0, losses: 0, games: 0, winRate: 0 }],
    totalPlayers: 1,
    pointsPerWin: 30,
    pointsPerLoss: -20,
  });
  q.setQueryData(['competitive', 'season-prizes', season.id], { prizes: [] });
  q.setQueryData(['home', 'overview'], { sectionHeroes: [] });
  try {
    const h = renderToStaticMarkup(
      <QueryClientProvider client={q}>
        <MemoryRouter initialEntries={['/ranking']}>
          <RankingPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    assert.match(h, /Aprendiz/);
    assert.match(h, /assets\/ranks\/aprendiz\.webp/);
  } finally {
    q.clear();
  }
});

test('seletor entre Ranking de Player e Clãs aparece ao lado de classificados e exibe ranking de clãs', () => {
  const playerView = render();
  assert.ok(playerView.indexOf('classificados') < playerView.indexOf('ranking-mode-player'));
  assert.match(playerView, /id="ranking-mode-player"[^>]*aria-pressed="true"/);
  assert.match(playerView, /id="ranking-mode-clans"[^>]*aria-pressed="false"/);

  const clansView = render({ clans: true });
  assert.match(clansView, /id="ranking-mode-clans"[^>]*aria-pressed="true"/);
  assert.match(clansView, /Ranking de <em>clãs<\/em>/);
  assert.match(clansView, /O pódio dos clãs/);
  assert.match(clansView, /id="ranking-total-players">3/);
  assert.match(clansView, /Faraós Supremos/);
  assert.match(clansView, /\[FARA\]/);
  assert.match(clansView, /3\.400/);
  assert.match(clansView, /8\/10/);
  assert.match(clansView, /3 de 3 clãs carregados/);
  assert.doesNotMatch(clansView, /competitive-season-select/);
  assert.doesNotMatch(clansView, /Premiação da temporada/);
  assert.doesNotMatch(render({ clans: true, empty: true }), /Faraós Supremos/);
  assert.match(render({ clans: true, empty: true }), /Ainda não há clãs classificados/);
  assert.equal(orderedClansRanking([{ id: 2, rank: 2, name: 'B', tag: 'B', ratingPoints: 100, memberCount: 1, capacity: 10 }, { id: 1, rank: 1, name: 'A', tag: 'A', ratingPoints: 50, memberCount: 1, capacity: 10 }])[0].id, 1);
});
