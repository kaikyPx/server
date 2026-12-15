'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { selectStarterCards, isExtraDeckMonster } = require('../src/services/ygoprodeck.service');
const { getCardBanlistInfo, normalizeCardIdentity, validateDeckCardLimits } = require('../src/game/banlist');

const root = path.resolve(__dirname, '..');

function card(id, name, type, frameType = 'normal') {
  return {
    id, name, card_type: type, frame_type: frameType, description: '', atk: 1000, def: 1000,
    level_value: 4, race: 'Warrior', attribute_value: 'EARTH', archetype: null,
    first_tcg_date: '2002-01-01', image_url: null, source_url: null
  };
}

test('o novo deck inicial tem 40 cartas únicas, usa Main Deck legal e exclui cartas proibidas e de Extra Deck', () => {
  const candidates = [];
  for (let i = 1; i <= 32; i++) candidates.push(card(30000000 + i, `Monstro Normal ${i}`, 'Normal Monster'));
  for (let i = 1; i <= 8; i++) candidates.push(card(31000000 + i, `Monstro de Efeito ${i}`, 'Effect Monster', 'effect'));
  for (let i = 1; i <= 12; i++) candidates.push(card(32000000 + i, `Magia ${i}`, 'Spell Card', 'spell'));
  for (let i = 1; i <= 10; i++) candidates.push(card(33000000 + i, `Armadilha ${i}`, 'Trap Card', 'trap'));
  candidates.push(card(55144522, 'Pot of Greed', 'Spell Card', 'spell'));
  candidates.push(card(34000001, 'Fusão de Teste', 'Fusion Monster', 'fusion'));
  candidates.push(card(34000002, 'Monstro Link de Teste', 'Link Monster', 'link'));
  candidates.push(card(34000003, 'Monstro Normal 1 (Alternate Art)', 'Normal Monster'));

  const starter = selectStarterCards(candidates, 40);
  assert.equal(starter.length, 40);
  assert.equal(new Set(starter.map(item => normalizeCardIdentity(item.name))).size, 40, 'o deck não pode repetir identidade de carta');
  assert.ok(starter.every(item => getCardBanlistInfo(item.id, item.name).status !== 'forbidden'));
  assert.ok(starter.every(item => !isExtraDeckMonster({ card_type: item.type, frame_type: item.frameType })));
  assert.ok(starter.every(item => !/Pot of Greed|Fusão de Teste|Monstro Link de Teste/i.test(item.name)));
  const totals = new Map(starter.map(item => [item.id, 1]));
  const names = new Map(starter.map(item => [item.id, item.name]));
  assert.equal(validateDeckCardLimits(totals, names).ok, true);
  assert.equal(starter.filter(item => /Normal Monster/i.test(item.type)).length, 24);
  assert.equal(starter.filter(item => /Spell/i.test(item.type)).length, 8);
  assert.equal(starter.filter(item => /Trap/i.test(item.type)).length, 5);
});

test('o carregamento autenticado da lista de decks garante um deck inicial ativo sem resgate manual', () => {
  const routes = fs.readFileSync(path.join(root, 'src/routes/decks.routes.js'), 'utf8');
  assert.match(routes, /async function ensureActiveStarterDeck\(userId\)/);
  assert.match(routes, /req\.method === 'GET' && req\.path === '\/'[\s\S]*?ensureActiveStarterDeck\(req\.user\.id\)/);
  assert.match(routes, /INSERT INTO decks \(user_id, name, is_active\) VALUES \(\?, \?, TRUE\)/);
  assert.match(routes, /UPDATE decks SET is_active=FALSE WHERE user_id=\?/);
  assert.match(routes, /UPDATE decks SET is_active=TRUE WHERE id=\? AND user_id=\?/);
  assert.match(routes, /SELECT id FROM users WHERE id=\? FOR UPDATE/);
});
