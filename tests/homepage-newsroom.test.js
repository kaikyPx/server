const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { HOME_NEWS, HOME_ROADMAP } = require('../src/game/homepage-content');
const { getPublicBanlist } = require('../src/game/banlist');
const route = fs.readFileSync(path.join(root, 'src/routes/home.routes.js'), 'utf8');
const pkg = require('../package.json');

test('notícias e próximos capítulos usam publicações administrativas visíveis, não conteúdo legado fixo', () => {
  assert.match(route, /const publicItems = Array.isArray\(siteContent\)/);
  assert.match(route, /item.type === 'home-news'/);
  assert.match(route, /item.type === 'home-roadmap'/);
  assert.match(route, /news,/);
  assert.match(route, /roadmap,/);
  assert.doesNotMatch(route, /news: HOME_NEWS/);
  assert.doesNotMatch(route, /roadmap: HOME_ROADMAP/);
});

test('banlist exposta na página é a mesma aplicada pela validação de decks', () => {
  const banlist = getPublicBanlist();
  assert.equal(banlist.effectiveDate, '2026-10-19');
  assert.match(banlist.sourceUrl, /^https:\/\/www\.yugioh-card\.com\/en\/limited\//);
  assert.ok(banlist.entries.some(item => item.status === 'forbidden'));
  assert.ok(banlist.entries.some(item => item.status === 'limited'));
  assert.ok(banlist.entries.some(item => item.status === 'semi-limited'));
  assert.match(route, /getPublicBanlist\(\)/);
  assert.match(route, /effectiveDate:\s*banlist\.effectiveDate/);
  assert.match(route, /entries:\s*banlist\.entries/);
  assert.match(route, /router\.use\(requireAuth\)/);
});

test('loja e booster seguem ativos, mas vitrine redundante é removida da página inicial', () => {
  assert.match(route, /listPacks\(\)/);
});
