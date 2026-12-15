'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  translateText, splitTranslationText, cleanTranslatedText, getLibreUrl
} = require('../src/services/card-machine-translation.service');
const {
  isNameMissing, isDescriptionMissing, translateMissingCards, buildPayload,
  chargeTranslation, remainingDailyQuota
} = require('../src/services/card-name-localization.service');

const now = new Date('2026-11-11T06:00:00.000Z').getTime();
const rows = [
  { id: 46986414, name: 'Dark Magician' },
  { id: 89631139, name: 'Blue-Eyes White Dragon' },
  { id: 84834865, name: 'Flying Kamakiri #1' }
];
const context = { now: () => now, env: {}, pause: async () => {}, save: async () => {} };

test('fallback: traduz apenas nomes faltantes, por passcode; nomes oficiais e engine permanecem intactos', async () => {
  const cache = { version: 2, names: { 46986414: 'Mago Negro' }, descriptions: {}, checked: rows.map(r => r.id) };
  const originals = JSON.stringify(rows);
  const translatedNames = [];
  const result = await translateMissingCards(rows, cache, { ...context,
    translate: async name => { translatedNames.push(name); return `PT ${name}`; }
  });
  assert.deepEqual(translatedNames, ['Blue-Eyes White Dragon', 'Flying Kamakiri #1']);
  const payload = buildPayload(rows, result.cache);
  assert.equal(payload.byId[46986414], 'Mago Negro');
  assert.equal(payload.byId[89631139], 'PT Blue-Eyes White Dragon');
  assert.equal(payload.byId[84834865], 'PT Flying Kamakiri #1');
  assert.equal(payload.autoTranslatedCount, 2);
  assert.equal(payload.catalogCount, 3);
  assert.equal(JSON.stringify(rows), originals);
  assert.equal(cache.autoNames, undefined);
});

test('fallback: texto oficial português vence tradução automática gravada anteriormente', () => {
  const cache = {
    names: { 46986414: 'Mago Negro', 89631139: 'Blue-Eyes White Dragon' },
    autoNames: { 46986414: 'Mago Escuro', 89631139: 'Dragão Branco de Olhos Azuis' }
  };
  const payload = buildPayload(rows, cache);
  assert.equal(payload.byId[46986414], 'Mago Negro');
  assert.equal(payload.byId[89631139], 'Dragão Branco de Olhos Azuis');
});

test('fallback: descrição inglesa é consultada e traduzida só após terminar os nomes', async () => {
  const subset = [{ id: 46986414, name: 'Dark Magician' }];
  const cache = { names: { 46986414: 'Mago Negro' }, descriptions: {} };
  let enCalls = 0;
  const answer = await translateMissingCards(subset, cache, { ...context,
    fetchEnglish: async ids => {
      enCalls++;
      assert.deepEqual(ids, [46986414]);
      return { cards: [{ id: 46986414, description: 'A spellcaster with a mighty attack.' }] };
    },
    translate: async () => 'Um mago com um ataque poderoso.'
  });
  assert.equal(enCalls, 1);
  assert.equal(answer.cache.autoDescriptions[46986414], 'Um mago com um ataque poderoso.');
  assert.equal(buildPayload(subset, answer.cache).descriptionsById[46986414], 'Um mago com um ataque poderoso.');
  assert.equal(isDescriptionMissing(subset[0], answer.cache, now), false);
});

test('fallback: consulta inglesa não acontece se todos os nomes faltantes são a prioridade', async () => {
  const translated = await translateMissingCards(rows.slice(0, 1), { names: {} }, {
    ...context, fetchEnglish: () => { throw Error('English call inesperada'); },
    translate: async text => `PT ${text}`
  });
  assert.equal(translated.translated, 1);
});

test('fallback: tentativas sem tradução válida não substituem inglês e aguardam 7 dias', async () => {
  const current = await translateMissingCards(rows.slice(0, 1), {}, { ...context, translate: async text => text });
  assert.equal(current.cache.autoNames[46986414], undefined);
  assert.equal(isNameMissing(rows[0], current.cache, now + 60 * 60 * 1000), false);
  assert.equal(isNameMissing(rows[0], current.cache, now + 8 * 24 * 60 * 60 * 1000), true);
});

test('provedor MyMemory: solicita en -> pt-BR por HTTPS sem API key, validando a resposta', async () => {
  let href;
  const result = await translateText('Dark Magician', { env: {}, fetchImpl: async (url, options) => {
    href = new URL(url);
    assert.equal(options.headers.Accept, 'application/json');
    return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: 'Mago Negro' } }) };
  } });
  assert.equal(result, 'Mago Negro');
  assert.equal(href.origin, 'https://api.mymemory.translated.net');
  assert.equal(href.searchParams.get('langpair'), 'en|pt-BR');
  assert.equal(href.searchParams.get('q'), 'Dark Magician');
  assert.equal(href.searchParams.has('de'), false);
});

test('provedor LibreTranslate opcional envia POST com idioma e chave somente no servidor', async () => {
  const result = await translateText('Dark Magician', {
    env: { CARD_TRANSLATION_LIBRE_URL: 'http://127.0.0.1:5000', CARD_TRANSLATION_LIBRE_KEY: 'testkey' },
    fetchImpl: async (url, request) => {
      assert.equal(url, 'http://127.0.0.1:5000/translate');
      assert.equal(request.method, 'POST');
      const body = JSON.parse(request.body);
      assert.equal(body.target, 'pt');
      assert.equal(body.api_key, 'testkey');
      return { ok: true, json: async () => ({ translatedText: 'Mago Negro' }) };
    }
  });
  assert.equal(result, 'Mago Negro');
  assert.throws(() => getLibreUrl({CARD_TRANSLATION_LIBRE_URL:'http://example.com'}), /HTTPS/);
});

test('provider: recusa HTML, quotas e respostas malformadas', async () => {
  assert.equal(cleanTranslatedText('<script>alert(1)</script>'), null);
  assert.equal(cleanTranslatedText('You have reached your daily quota'), null);
  await assert.rejects(translateText('abc', { env: {}, fetchImpl: async () => ({ ok: true,
    json: async () => ({ responseStatus: 429, responseDetails: 'Too many requests' }) }) }), /Too many/);
});

test('limite MyMemory é diário, persiste no cache e não consume cota do LibreTranslate configurado', () => {
  const cache = {};
  chargeTranslation(cache, 'x'.repeat(4400), {}, now);
  assert.equal(remainingDailyQuota(cache, {}, now), 100);
  assert.throws(() => chargeTranslation(cache, 'y'.repeat(101), {}, now), /Cota diária/);
  assert.equal(remainingDailyQuota(cache, {}, now + 86400000), 4500);
  chargeTranslation(cache, 'z'.repeat(1000), {CARD_TRANSLATION_LIBRE_URL: 'http://127.0.0.1:5000'}, now);
  assert.equal(cache.autoUsage.used, 4400);
});

test('descrições longas são divididas em trechos até 400 bytes UTF-8', () => {
  const source = 'Dragão especial. ' + 'Blue-Eyes White Dragon attacks. '.repeat(100);
  const parts = splitTranslationText(source);
  assert.ok(parts.length > 5);
  assert.ok(parts.every(part => Buffer.byteLength(part, 'utf8') <= 400));
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), source.trim());
});

test('cliente repete a consulta enquanto houver traduções pendentes; servidor desabilita cache do endpoint', () => {
  const routes = fs.readFileSync(path.join(__dirname, '../src/routes/cards.routes.js'), 'utf8');
  assert.match(routes, /private, no-store/);
  const engine = fs.readFileSync(path.join(__dirname, '../src/game/duel.engine.js'), 'utf8');
  assert.doesNotMatch(engine, /card-machine-translation/);
});
