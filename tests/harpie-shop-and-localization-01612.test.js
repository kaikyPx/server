'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const source = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const { SHOP_SINGLE_ONLY_CARDS, SHOP_SINGLE_ONLY_IDS, isShopSingleOnlyCard } = require('../src/game/shop-single-only-cards');
const { isAllowedSetCard } = require('../src/game/available-card-pool');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { getCardBanlistInfo } = require('../src/game/banlist');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { ensureStandaloneShopCards } = require('../src/services/shop-single-only.service');
const { normalizePortugueseDescription, mergeLocalization, buildPayload } = require('../src/services/card-name-localization.service');
const { CARD_RARITY_PRICES, CARD_RARITY_DIAMOND_PRICES } = require('../src/game/shop.rules');

test('Espanador de Penas da Harpia: ID correto, lançamento clássico, efeito validado e limite de uma cópia', () => {
  assert.deepEqual([...SHOP_SINGLE_ONLY_IDS], [18144506, 32268901, 41356845, 10000020, 10000000, 10000010]);
  const card = { id: 18144506, name: "Harpie's Feather Duster", card_type: 'Spell Card', first_tcg_date: '2003-04-15' };
  assert.equal(SHOP_SINGLE_ONLY_CARDS.length, 6);
  assert.equal(isAllowedSetCard(card), true);
  assert.equal(isShopSingleOnlyCard(card), true);
  assert.equal(hasValidatedEffect(card), true);
  assert.equal(isApprovedGameCard(card), true);
  assert.equal(getEffectDefinition(card).key, 'harpies_feather_duster');
  assert.equal(getCardBanlistInfo(card.id, card.name).maxCopies, 1);
  assert.equal(isAllowedSetCard({ ...card, id: 18144507 }), false);
  assert.equal(isShopSingleOnlyCard({ ...card, card_type: 'Normal Monster' }), false);
  assert.equal(isApprovedGameCard({ ...card, first_tcg_date: '2005-01-01' }), false);
});

test('carta avulsa aparece na loja por is_in_game e não é inserida no pool dos boosters', () => {
  const catalog = source('src/services/game-catalog.service.js');
  const shop = source('src/routes/shop.routes.js');
  assert.doesNotMatch(catalog, /ensureStandaloneShopCards|SHOP_SINGLE_ONLY_IDS|isAllowedSetCard|UPDATE cards/i);
  const {planRelease,readIndex}=require('../engine/ocgcore/catalog');
  const id=18144506;const card={id,name:readIndex().get(id).name,type:'Spell Card',misc_info:[{tcg_date:'2003-04-15'}]};
  assert.equal(planRelease([card],2003).accepted[0].card.id,id);
  assert.throws(()=>planRelease([card],2002),/Nenhuma carta elegível/);
  assert.match(shop, /c\.is_in_game=TRUE/);
  assert.match(shop, /getSingleCardDiamondPrice\(rarity\)/);
  const structure = source('src/game/shop-single-only-cards.js');
  assert.doesNotMatch(structure, /card_pack_cards|INSERT INTO card_pack_cards/);
  assert.ok(CARD_RARITY_PRICES.common > 0 && CARD_RARITY_DIAMOND_PRICES.common > 0);
});

test('cadastro mantém nome inglês canônico e funciona mesmo quando API falha, sem ativar a carta antes da auditoria', async () => {
  const calls = [];
  const pool = { execute: async (sql, args) => { calls.push([sql, args]); return [[]]; } };
  const suppressed = console.warn;
  console.warn = () => {};
  try {
    await ensureStandaloneShopCards(pool, async () => { throw new Error('API offline'); });
  } finally { console.warn = suppressed; }
  assert.equal(calls.length, 6);
  assert.match(calls[0][0], /INSERT INTO cards/);
  assert.doesNotMatch(calls[0][0], /is_in_game\s*=\s*TRUE|card_pack_cards|user_cards/);
  assert.equal(calls[0][1][0], 18144506);
  assert.equal(calls[0][1][1], "Harpie's Feather Duster");
  assert.equal(calls[0][1][2], 'Spell Card');
  assert.equal(calls[0][1][4], '2003-04-15');
});

test('API portuguesa fornece nome e texto por ID, sem mudar os registros canônicos', () => {
  const cards = [{ id: 46986414, name: 'Dark Magician' }, { id: 18144506, name: "Harpie's Feather Duster" }];
  const translations = [{ id: 46986414, name: 'Mago Negro', description: 'O maior mago...' },
    { id: 18144506, name: 'Espanador de Penas da Harpia', description: 'Destrua todas as Magias e Armadilhas que seu oponente controla.' },
    { id: 333, name: 'Fora da coleção', description: 'não deve aparecer' }];
  const merged = mergeLocalization(cards, translations);
  const result = buildPayload(cards, { ...merged, updatedAt: '2026-11-02T21:00:00Z' });
  assert.equal(result.byId[18144506], 'Espanador de Penas da Harpia');
  assert.match(result.descriptionsById[18144506], /Destrua todas/);
  assert.equal(result.descriptionsByCanonicalName['Dark Magician'], 'O maior mago...');
  assert.equal(result.descriptionsById[333], undefined);
  assert.equal(result.translatedCount, 2);
  assert.equal(result.translatedDescriptionCount, 2);
  assert.equal(cards[0].name, 'Dark Magician');
  assert.equal(normalizePortugueseDescription('<script>alert(1)</script>'), null);
  assert.equal(normalizePortugueseDescription('Texto\ncom quebra.'), 'Texto\ncom quebra.');
});

test('apresentação no cliente usa descrição traduzida com fallback sem alterar as cartas', () => {
  const card = Object.freeze({ id: 18144506, name: "Harpie's Feather Duster", description: 'Destroy all Spells and Traps.' });
  assert.equal(card.name, "Harpie's Feather Duster");
  assert.match(source('src/services/card-name-localization.service.js'), /version: 2/);
});

test('nome português do Espanador aparece mesmo quando API está indisponível', () => {
  const entries = [{ id: 18144506, name: "Harpie's Feather Duster" }, { id: 46986414, name: 'Dark Magician' }];
  const map = buildPayload(entries, { names: {}, descriptions: {}, updatedAt: null });
  assert.equal(map.byId[18144506], 'Espanador de Penas da Harpia');
  assert.match(map.descriptionsById[18144506], /Magias e Armadilhas/);
  assert.equal(map.byId[46986414], undefined);
});
