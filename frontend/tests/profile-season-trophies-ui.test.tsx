import { renderToStaticMarkup } from 'react-dom/server';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { SeasonTrophyList } from '../src/features/profile/pages/ProfilePage';
import type { SeasonAwardItem } from '../src/features/profile/services/profile.service';

const award: SeasonAwardItem = {
  seasonId: 17, seasonTitle: 'Temporada dos Dragões', placement: 17,
  gold: 1500, diamonds: 15, trophyTitle: 'Troféu de temporada — 11–20º lugar',
  trophyImageUrl: '/assets/trophies/season-dragons.svg', awardedAt: '2026-12-01T12:00:00Z',
};

test('troféu de temporada usa a mesma linha horizontal dos pódios, com nome e colocação exata', () => {
  const html = renderToStaticMarkup(<SeasonTrophyList awards={[award]} />);
  assert.match(html, /class="profile-history-list"/);
  assert.match(html, /class="profile-history-row"/);
  assert.match(html, /<img[^>]*src="\/assets\/trophies\/season-dragons\.svg"[^>]*\/>/);
  assert.match(html, /<span><strong>Temporada dos Dragões<\/strong><small>[^<]+<\/small><\/span><b>17º lugar<\/b>/);
  assert.doesNotMatch(html, /11–20º|1\.500 Ouro|md-season-trophy-card/);
});

test('todos os troféus e imagens originais permanecem presentes sem limitar a lista', () => {
  const awards = Array.from({length: 12}, (_, i) => ({...award, seasonId: i+1, seasonTitle: `Temporada ${i+1}`, placement: i+1}));
  const html = renderToStaticMarkup(<SeasonTrophyList awards={awards} />);
  assert.equal((html.match(/class="profile-history-row"/g) ?? []).length, 12);
  assert.match(html, /<strong>Temporada 12<\/strong>/);
  assert.match(html, /<b>12º lugar<\/b>/);
});

test('imagem de temporada ausente tem fallback; nome longo é escapado e posição não usa faixa', () => {
  const html = renderToStaticMarkup(<SeasonTrophyList awards={[{...award, seasonTitle:'Uma temporada <especial> e muito longa', trophyImageUrl:null, awardedAt:undefined, placement:2}]} />);
  assert.match(html, /src="\/assets\/trophies\/season-royal\.svg"/);
  assert.match(html, /Uma temporada &lt;especial&gt; e muito longa/);
  assert.match(html, /<small>—<\/small><\/span><b>2º lugar<\/b>/);
});
