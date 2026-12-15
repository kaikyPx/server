'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getResolvedBanlistEntries, getCardBanlistInfo, replaceAdminBanlistOverrides } = require('../src/game/banlist');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('símbolos usam restrição efetiva de cada ID, inclusive artes alternativas e zeros iniciais', () => {
  const rows = [
    { id: '83764719', name: 'Monster Reborn' },
    { id: 83764718, name: 'Monster Reborn' },
    { id: 55144522, name: 'Pot of Greed' },
    { id: 72302403, name: 'Swords of Revealing Light' },
    { id: '04031928', name: 'Change of Heart' },
    { id: 987654321, name: 'Monster Reborn (Alternate Art 2)' },
    { id: 46986414, name: 'Dark Magician' },
  ];
  const result = getResolvedBanlistEntries(rows);
  assert.deepEqual(result.map(x => [x.cardId, x.status, x.maxCopies]), [
    [83764719, 'limited', 1], [83764718, 'limited', 1], [55144522, 'forbidden', 0],
    [72302403, 'semi-limited', 2], [4031928, 'limited', 1], [987654321, 'limited', 1],
  ]);
  for (const row of result) assert.equal(row.status, getCardBanlistInfo(row.cardId, row.name).status);
});

test('alterações do Pegasus refletem nas variantes e liberação retira o símbolo', () => {
  const cards = [{ id: 83764718, name: 'Monster Reborn' }, { id: 83764719, name: 'Monster Reborn' }];
  try {
    replaceAdminBanlistOverrides([{ card_id: 83764718, name: 'Monster Reborn', status: 'unlimited' }]);
    assert.deepEqual(getResolvedBanlistEntries(cards), []);
    replaceAdminBanlistOverrides([{ card_id: 83764718, name: 'Monster Reborn', status: 'forbidden' }]);
    assert.deepEqual(getResolvedBanlistEntries(cards).map(x => x.maxCopies), [0, 0]);
    replaceAdminBanlistOverrides([{ card_id: 83764718, name: 'Monster Reborn', status: 'semi-limited' }]);
    assert.deepEqual(getResolvedBanlistEntries(cards).map(x => x.maxCopies), [2, 2]);
    replaceAdminBanlistOverrides([]);
    assert.deepEqual(getResolvedBanlistEntries(cards).map(x => x.maxCopies), [1, 1]);
  } finally { replaceAdminBanlistOverrides([]); }
});

test('API compartilhada é autenticada, sem reparo de deck e sem cache HTTP', () => {
  const route = read('src/routes/decks.routes.js');
  const start = route.indexOf("router.get('/banlist'");
  assert.ok(start > route.indexOf('router.use(requireAuth)'));
  assert.ok(start < route.indexOf('await ensureGameCatalog()'));
  const end = route.indexOf('async function repairLegacyStarterDeck', start);
  const endpoint = route.slice(start, end);
  assert.match(endpoint, /SELECT id, name FROM cards/);
  assert.match(endpoint, /resolvedEntries: getResolvedBanlistEntries\(cards\)/);
  assert.match(endpoint, /Cache-Control', 'no-store'/);
});

test('componentes usam os SVGs existentes sem interceptar toque e com cache comum', () => {
  const base = 'frontend/src/components/shared/banlist/';
  const css = read(base + 'banlistBadge.css');
  for (const status of ['forbidden', 'limited', 'semi-limited']) {
    assert.ok(css.includes(`/assets/icons/banlist-${status}.svg`));
    assert.ok(fs.existsSync(path.join(root, `frontend/public/assets/icons/banlist-${status}.svg`)));
  }
  assert.match(css, /pointer-events: none/);
  assert.match(read(base + 'BanlistBadge.tsx'), /if \(!status \|\| !Object\.prototype\.hasOwnProperty\.call/);
  const hook = read(base + 'useBanlistRules.ts');
  assert.match(hook, /queryKey: queryKeys.cards.banlist/);
  assert.match(hook, /resolvedEntries \?\? query.data\?\.entries/);
  const admin = read('frontend/src/features/admin/tabs/BanlistTab.tsx');
  assert.equal((admin.match(/queryKey: \['cards', 'banlist'\]/g) || []).length, 2);
});

test('símbolos estão no Deck Lab, loja, detalhes de pack, estrutura e abertura revelada', () => {
  const deck = read('frontend/src/features/decks/pages/DecksPage.tsx');
  assert.equal((deck.match(/<BanlistBadge status=\{rule\?\.status\}/g)||[]).length, 2);
  assert.match(deck, /visibleOwnedCatalog\.filter/);
  assert.match(deck, /\(banlistMap.get\(c.id\)\?\.maxCopies \?\? 3\) < 3/);
  assert.match(deck, /if \(maxAllowed <= 0\)/);
  const shop = read('frontend/src/features/shop/pages/ShopPage.tsx');
  assert.equal((shop.match(/<BanlistBadge status=\{banlistMap.get\(card.id\)\?\.status\}/g)||[]).length, 2);
  const modal = read('frontend/src/features/shop/components/ShopModals.tsx');
  assert.equal((modal.match(/<BanlistBadge/g)||[]).length, 3);
  assert.match(modal, /c.cardId \?\? c.id/);
  const opening = read('frontend/src/features/shop/components/PackOpeningModal.tsx');
  assert.match(opening, /\{revealed \? <BanlistBadge status=\{banlistStatus\} \/> : null\}/);
  assert.equal((opening.match(/banlistStatus=\{banlistMap.get\(/g)||[]).length, 2);
  assert.match(read('frontend/src/features/shop/components/card-trade/CardTradeModalShell.tsx'), /<BanlistBadge/);
  assert.match(read('frontend/src/features/collection/components/CardDetailModal.tsx'), /<BanlistBadge/);
});
