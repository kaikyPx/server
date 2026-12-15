'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { translateMissingCards, buildPayload } = require('../src/services/card-name-localization.service');

test('0.16.96 tradutor automático reserva requisições para efeitos mesmo com nomes pendentes', async () => {
  const rows = [{ id: 95178994, name: 'Giant Germ' }, { id: 46986414, name: 'Dark Magician' }];
  const original = JSON.stringify(rows);
  const translations = [];
  const today = Date.parse('2026-11-11T12:00:00Z');
  const result = await translateMissingCards(rows, { names: {}, descriptions: {} }, {
    prioritizeDescriptions: true, maxItems: 4, now: () => today, env: { CARD_TRANSLATION_LIBRE_URL: 'http://127.0.0.1:5000' },
    pause: async () => {}, save: async () => {},
    fetchEnglish: async ids => ({ cards: ids.map(id => ({ id, description: `When card ${id} is sent to the Graveyard, inflict damage.` })) }),
    translate: async text => { translations.push(text); return `Tradução ${text}`; }
  });
  assert.equal(result.processed, 4);
  assert.equal(result.translated, 4);
  assert.equal(translations.length, 4);
  assert.ok(translations[0].startsWith('When card'));
  assert.ok(result.cache.autoDescriptions[95178994]);
  assert.ok(result.cache.autoDescriptions[46986414]);
  assert.ok(result.cache.autoNames[95178994]);
  assert.ok(result.cache.autoNames[46986414]);
  assert.equal(JSON.stringify(rows), original);
  assert.equal(buildPayload(rows, result.cache).autoDescriptionCount, 2);
});
