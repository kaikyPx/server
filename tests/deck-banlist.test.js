'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  BANLIST_ENTRIES,
  BANLIST_EFFECTIVE_DATE,
  BANLIST_SOURCE_URL,
  STATUS_META,
  getCardBanlistInfo,
  getPublicBanlist,
  validateDeckCardLimits
} = require('../src/game/banlist');

const ROOT = path.resolve(__dirname, '..');

test('lista do formato TCG Advanced publica a data, regras e fonte oficiais', () => {
  const list = getPublicBanlist();
  assert.equal(list.effectiveDate, '2026-10-19');
  assert.equal(list.effectiveDate, BANLIST_EFFECTIVE_DATE);
  assert.equal(list.sourceUrl, BANLIST_SOURCE_URL);
  assert.equal(list.rules.forbidden, 0);
  assert.equal(list.rules.limited, 1);
  assert.equal(list.rules['semi-limited'], 2);
  assert.equal(list.rules.unlimited, 3);
  assert.ok(list.entries.length > 0);
});

test('cartas proibidas ficam bloqueadas e cartas não listadas usam o limite livre de três', () => {
  assert.equal(getCardBanlistInfo(55144522, 'Pot of Greed').status, 'forbidden');
  assert.equal(getCardBanlistInfo(55144522).maxCopies, 0);
  assert.equal(getCardBanlistInfo(72892473, 'Card Destruction').status, 'limited');
  assert.equal(getCardBanlistInfo(83764718, 'Monster Reborn').maxCopies, 1);
  assert.equal(getCardBanlistInfo(99999999, 'Carta de teste').status, 'unlimited');
  assert.equal(getCardBanlistInfo(99999999, 'Carta de teste').maxCopies, 3);
});

test('validação de cópias rejeita proibidas e excedentes de cartas limitadas', () => {
  assert.equal(validateDeckCardLimits(new Map([[55144522, 1]])).status, 'forbidden');
  assert.equal(validateDeckCardLimits(new Map([[72892473, 2]])).maxCopies, 1);
  assert.equal(validateDeckCardLimits(new Map([[72892473, 1]])).ok, true);
  assert.equal(validateDeckCardLimits(new Map([[99999999, 3]])).ok, true);
  assert.equal(validateDeckCardLimits(new Map([[99999999, 4]])).maxCopies, 3);
});

test('o motor de regras suporta o limite semi-limitado de duas cópias', () => {
  const semiRule = { ...STATUS_META['semi-limited'], status: 'semi-limited', name: 'Carta semi-limitada de teste' };
  const resolver = (id) => id === 123456789 ? semiRule : getCardBanlistInfo(id);
  assert.equal(validateDeckCardLimits(new Map([[123456789, 2]]), new Map(), resolver).ok, true);
  assert.equal(validateDeckCardLimits(new Map([[123456789, 3]]), new Map(), resolver).maxCopies, 2);
});

test('a lista combina as seções Main, Extra e Side no servidor e impede burlar decks antigos', () => {
  const routes = fs.readFileSync(path.join(ROOT, 'src/routes/decks.routes.js'), 'utf8');
  const sockets = fs.readFileSync(path.join(ROOT, 'src/sockets/duel.socket.js'), 'utf8');
  assert.match(routes, /for \(const section of \['main', 'extra', 'side'\]\)/);
  assert.match(routes, /validateDeckCardLimits\(totalsByCard/);
  assert.match(routes, /router\.post\('\/:id\/activate'/);
  assert.match(routes, /SELECT dc\.card_id, SUM\(dc\.quantity\) AS quantity/);
  assert.match(sockets, /validateDeckCardLimits\(banlistTotals, banlistNames\)/);
  assert.match(sockets, /deck não é legal no formato TCG Advanced/i);
});

test('versões com o mesmo nome canônico compartilham o limite total de três cópias', () => {
  const { normalizeCardIdentity } = require('../src/game/banlist');
  assert.equal(normalizeCardIdentity('Dark Magician'), normalizeCardIdentity('Dark Magician (Alternate Art)'));
  assert.equal(normalizeCardIdentity('Dark Magician [Alt Art 2]'), normalizeCardIdentity('Dark Magician'));

  const names = new Map([[46986414, 'Dark Magician'], [90000001, 'Dark Magician (Alternate Art)']]);
  assert.equal(validateDeckCardLimits(new Map([[46986414, 2], [90000001, 1]]), names).ok, true);
  const overLimit = validateDeckCardLimits(new Map([[46986414, 2], [90000001, 2]]), names);
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.count, 4);
  assert.equal(overLimit.maxCopies, 3);
  assert.match(overLimit.error, /Dark Magician/);
});

test('restrição limitada também soma as versões com mesmo nome', () => {
  const names = new Map([[72892473, 'Card Destruction'], [90000002, 'Card Destruction (Alternate Art)']]);
  const result = validateDeckCardLimits(new Map([[72892473, 1], [90000002, 1]]), names);
  assert.equal(result.ok, false);
  assert.equal(result.maxCopies, 1);
  assert.equal(result.count, 2);
});

test('Deck Lab e API do servidor validam cópias pelo nome canônico em todas as seções', () => {
  const routes = fs.readFileSync(path.join(ROOT, 'src/routes/decks.routes.js'), 'utf8');
  assert.match(routes, /SELECT id, name, card_type, attribute_value, is_in_game FROM cards WHERE id IN/);
  assert.match(routes, /validateDeckCardLimits\(totalsByCard, namesByCard\)/);
});
