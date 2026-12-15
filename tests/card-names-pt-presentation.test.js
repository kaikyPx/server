'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fetchCardsByIdsResilient } = require('../src/services/ygoprodeck.service');
const {
  normalizePortugueseName, mergeLocalization, buildPayload
} = require('../src/services/card-name-localization.service');

const root = path.join(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'src/services/card-name-localization.service.js'), 'utf8');
const routes = fs.readFileSync(path.join(root, 'src/routes/cards.routes.js'), 'utf8');
const catalog = fs.readFileSync(path.join(root, 'src/services/game-catalog.service.js'), 'utf8');

const canonical = Object.freeze([
  Object.freeze({ id: 46986414, name: 'Dark Magician' }),
  Object.freeze({ id: 89631139, name: 'Blue-Eyes White Dragon' }),
  Object.freeze({ id: 84834865, name: 'Flying Kamakiri #1' })
]);

test('tradução de nomes usa passcode e não substitui os nomes canônicos ou cartas originais', () => {
  const translated = [{ id: 46986414, name: 'Mago Negro' }, { id: 89631139, name: 'Dragão Branco de Olhos Azuis' }];
  const mapping = mergeLocalization(canonical, translated);
  const result = buildPayload(canonical, { names: mapping.names, updatedAt: '2026-10-31T12:00:00.000Z' });
  assert.equal(result.byId[46986414], 'Mago Negro');
  assert.equal(result.byCanonicalName['Dark Magician'], 'Mago Negro');
  assert.equal(result.byId[89631139], 'Dragão Branco de Olhos Azuis');
  assert.equal(result.byCanonicalName['Flying Kamakiri #1'], undefined);
  assert.equal(canonical[0].name, 'Dark Magician');
  assert.equal(canonical[1].name, 'Blue-Eyes White Dragon');
  assert.equal(result.catalogCount, 3);
  assert.equal(result.translatedCount, 2);
});

test('registros fora do catálogo são ignorados; valor malformado não é exposto como HTML', () => {
  const mapping = mergeLocalization(canonical, [
    { id: 99999999, name: 'Carta Fora do Jogo' },
    { id: 84834865, name: '<img src=x onerror=alert(1)>' },
    { id: 46986414, name: '  Mago   Negro  ' }
  ]);
  assert.equal(mapping.names[46986414], 'Mago Negro');
  assert.equal(mapping.names[99999999], undefined);
  assert.equal(mapping.names[84834865], undefined);
  assert.equal(normalizePortugueseName(''), null);
  assert.equal(normalizePortugueseName('  Dragão    do Tempo '), 'Dragão do Tempo');
});

test('mapa de tradução tem endpoint próprio, é leitura do MySQL e jamais altera cards.name', () => {
  assert.match(routes, /router\.get\('\/localized-names'/);
  assert.match(service, /SELECT id, name FROM cards WHERE is_in_game = TRUE/);
  assert.match(service, /fetchCardsByIdsResilient\(ids, undefined, 'pt'\)/);
  assert.match(service, /BATCH_SIZE = 35/);
  assert.match(service, /REFRESH_AFTER_MS/);
  assert.doesNotMatch(service, /UPDATE\s+cards|INSERT\s+INTO\s+cards|ALTER\s+TABLE\s+cards/i);
  assert.match(catalog, /ocg_catalog_release/);
  assert.doesNotMatch(catalog, /UPDATE cards|INSERT INTO cards/i);
  assert.match(fs.readFileSync(path.join(root, 'scripts/ocg-catalog-release.js'), 'utf8'), /UPDATE cards SET is_in_game=FALSE/);
});

test('consulta PT por passcode produz nomes para exibição sem persistência', async () => {
  const requested = [];
  const fetchStub = async url => {
    const query = new URL(url).searchParams;
    requested.push(query);
    return { ok: true, status: 200, json: async () => ({ data: [
      { id: 46986414, name: 'Mago Negro', type: 'Normal Monster', desc: 'Um mago...' },
      { id: 89631139, name: 'Dragão Branco de Olhos Azuis', type: 'Normal Monster' }
    ] }) };
  };
  const result = await fetchCardsByIdsResilient([46986414, 89631139], fetchStub, 'pt');
  assert.equal(result.cards[0].name, 'Mago Negro');
  assert.equal(result.cards[1].name, 'Dragão Branco de Olhos Azuis');
  assert.equal(requested.length, 1);
  assert.equal(requested[0].get('language'), 'pt');
  assert.equal(requested[0].get('id'), '46986414,89631139');
  assert.equal(canonical[0].name, 'Dark Magician');
});
