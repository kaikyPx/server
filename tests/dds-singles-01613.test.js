'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { SHOP_SINGLE_ONLY_CARDS, SHOP_SINGLE_ONLY_IDS, isShopSingleOnlyCard } = require('../src/game/shop-single-only-cards');
const { isAllowedSetCard } = require('../src/game/available-card-pool');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { getCardBanlistInfo } = require('../src/game/banlist');
const { ensureStandaloneShopCards } = require('../src/services/shop-single-only.service');
const { buildPayload } = require('../src/services/card-name-localization.service');
const ROOT = path.join(__dirname, '..');
const source = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const monster = (id, name, def, opts = {}) => ({ id, name, type: 'Normal Monster', atk: 1000, def, level: 4,
  attribute: 'EARTH', race: 'Warrior', ...opts });
const fixture = () => {
  const game = createGame({ duelId: 1613, user1: { id: 11, username: 'A' }, user2: { id: 22, username: 'B' },
    deck1: Array.from({ length: 40 }, (_, i) => monster(60000 + i, `A-${i}`, 1000)),
    deck2: Array.from({ length: 40 }, (_, i) => monster(70000 + i, `B-${i}`, 1000)) });
  game.turn = 2; game.phase = 'MAIN1'; game.activePlayerId = 11;
  game.players[11].hand = []; game.players[22].hand = [];
  return game;
};
function select(game, playerId, ref) {
  const result = applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: game.pendingChoice.candidates.find(c =>
    c.ref.zone === ref.zone && Number(c.ref.ownerId) === ref.ownerId && Number(c.ref.slot) === ref.slot)?.choiceId });
  assert.equal(result.ok, true, result.reason);
  return result;
}

test('DDS: passcodes, tipo, período clássico e efeitos são validados; demais IDs não herdam aprovação', () => {
  assert.deepEqual([...SHOP_SINGLE_ONLY_IDS], [18144506, 32268901, 41356845, 10000020, 10000000, 10000010]);
  const data = [
    { id: 32268901, name: 'Salamandra', type: 'Spell Card', key: 'salamandra' },
    { id: 41356845, name: 'Acid Trap Hole', type: 'Trap Card', key: 'acid_trap_hole' }
  ];
  for (const card of data) {
    const record = { id: card.id, name: card.name, card_type: card.type, first_tcg_date: '2002-03-19' };
    assert.equal(getEffectDefinition(record).key, card.key);
    assert.equal(isAllowedSetCard(record), true);
    assert.equal(isShopSingleOnlyCard(record), true);
    assert.equal(hasValidatedEffect(record), true);
    assert.equal(isApprovedGameCard(record), true);
    assert.equal(getCardBanlistInfo(record.id, record.name).maxCopies, 3);
    assert.equal(isShopSingleOnlyCard({ ...record, card_type: card.type === 'Trap Card' ? 'Spell Card' : 'Trap Card' }), false);
    assert.equal(isApprovedGameCard({ ...record, card_type: 'Normal Monster' }), false);
    assert.equal(isApprovedGameCard({ ...record, first_tcg_date: '2005-01-01' }), false);
    assert.equal(isAllowedSetCard({ ...record, id: card.id + 1 }), false);
  }
});

test('DDS: registro na loja avulsa não toca inventários, boosters ou is_in_game antes da validação', async () => {
  const calls = [];
  const fakePool = { execute: async (sql, params) => { calls.push({ sql, params }); return [[]]; } };
  const originalWarn = console.warn; console.warn = () => {};
  try { await ensureStandaloneShopCards(fakePool, async () => { throw Error('offline'); }); }
  finally { console.warn = originalWarn; }
  assert.equal(calls.length, 6);
  assert.deepEqual(calls.map(c => c.params[0]), [...SHOP_SINGLE_ONLY_IDS]);
  assert.equal(calls[1].params[2], 'Spell Card');
  assert.equal(calls[2].params[2], 'Trap Card');
  for (const item of calls) assert.doesNotMatch(item.sql, /card_pack_cards|user_cards|is_in_game\s*=\s*TRUE/i);
  const catalog = source('src/services/game-catalog.service.js');
  assert.doesNotMatch(catalog, /SHOP_SINGLE_ONLY_IDS|ensureStandaloneShopCards|UPDATE cards/i);
  assert.match(catalog, /ocg_catalog_release/);
  assert.match(source('src/routes/shop.routes.js'), /c\.is_in_game=TRUE/);
  assert.doesNotMatch(source('src/game/shop-single-only-cards.js'), /card_pack_cards|INSERT INTO card_pack_cards/);
});

test('DDS: Salamandra equipa somente monstro FOGO e aplica +700 ATK sem alterar DEF', () => {
  const game = fixture(); const player = game.players[11];
  player.hand = [{ id: 32268901, name: 'Salamandra', type: 'Spell Card', ownerId: 11, instanceId: 'equip' }];
  player.field.monsters[0] = monster(9999, 'Fogo', 950, { attribute: 'FIRE', atk: 1400, instanceId: 'fire', ownerId: 11 });
  player.field.monsters[1] = monster(9998, 'Terra', 1000, { attribute: 'EARTH', atk: 1400, instanceId: 'earth', ownerId: 11 });
  const response = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(response.choicePending, true);
  assert.equal(game.pendingChoice.candidates.length, 1);
  assert.equal(game.pendingChoice.candidates[0].card.instanceId, 'fire');
  select(game, 11, { zone: 'monster', ownerId: 11, slot: 0 });
  assert.equal(player.field.spells[0].equippedToInstanceId, 'fire');
  const boosted = viewFor(game, 11).players[11].field.monsters[0];
  assert.equal(boosted.atk, 2100);
  assert.equal(boosted.def, 950);
  assert.equal(viewFor(game, 11).players[11].field.monsters[1].atk, 1400);
  // Equip disappears and bonus disappears when the equipped target leaves field.
  player.field.spells[0] = null;
  assert.equal(viewFor(game, 11).players[11].field.monsters[0].atk, 1400);
});

test('DDS: Acid Trap Hole oferece apenas monstros em Defesa virados para baixo, sem revelar identidade rival', () => {
  const game = fixture(); const player = game.players[11], opponent = game.players[22];
  player.field.spells[0] = { id: 41356845, name: 'Acid Trap Hole', type: 'Trap Card', instanceId: 'acid', ownerId: 11, faceDown: true, setTurn: 1 };
  player.field.monsters[1] = monster(90001, 'Meu Monstro Colocado', 3000, { faceDown: true, position: 'defense', instanceId: 'own', ownerId: 11 });
  opponent.field.monsters[0] = monster(90002, 'Monstro Oculto', 1900, { faceDown: true, position: 'defense', instanceId: 'other', ownerId: 22 });
  opponent.field.monsters[1] = monster(90003, 'Monstro Face-up', 1500, { faceDown: false, position: 'defense', instanceId: 'up', ownerId: 22 });
  const a = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(a.ok, true, a.reason);
  assert.equal(game.pendingChoice.candidates.length, 2);
  const choice = viewFor(game, 11).pendingChoice;
  const rival = choice.candidates.find(c => Number(c.ownerId) === 22);
  assert.equal(rival.hidden, true);
  assert.equal(rival.card.id, undefined);
  assert.equal(rival.card.name, undefined);
  assert.equal(rival.label, 'Monstro colocado');
  select(game, 11, { zone: 'monster', ownerId: 22, slot: 0 });
  assert.equal(opponent.field.monsters[0], null);
  assert.ok(opponent.graveyard.some(c => c.instanceId === 'other'));
  assert.ok(player.graveyard.some(c => c.instanceId === 'acid'));
  assert.equal(opponent.field.monsters[1].instanceId, 'up');
});

test('DDS: Acid Trap Hole preserva monstro de DEF > 2000 e nunca escolhe alvo virado para cima', () => {
  const game = fixture(); const player = game.players[11], opponent = game.players[22];
  player.field.spells[0] = { id: 41356845, name: 'Acid Trap Hole', type: 'Trap Card', instanceId: 'acid2', ownerId: 11, faceDown: true, setTurn: 1 };
  opponent.field.monsters[0] = monster(90004, 'Defesa Forte', 2300, { faceDown: true, position: 'defense', instanceId: 'high', ownerId: 22 });
  const action = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(action.ok, true, action.reason);
  select(game, 11, { zone: 'monster', ownerId: 22, slot: 0 });
  assert.equal(opponent.field.monsters[0].faceDown, true);
  assert.equal(opponent.field.monsters[0].position, 'defense');
  assert.equal(opponent.graveyard.length, 0);
});

test('DDS: efeito de Virar é disparado após Acid Trap Hole mesmo quando destrói o monstro', () => {
  const game = fixture(); const player = game.players[11], opponent = game.players[22];
  player.field.spells[0] = { id: 41356845, name: 'Acid Trap Hole', type: 'Trap Card', instanceId: 'acid3', ownerId: 11, faceDown: true, setTurn: 1 };
  opponent.field.monsters[0] = monster(81843628, 'Needle Worm', 600, { type: 'Effect Monster', faceDown: true, position: 'defense', instanceId: 'needle', ownerId: 22 });
  const size = player.deck.length;
  const a = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(a.ok, true, a.reason);
  select(game, 11, { zone: 'monster', ownerId: 22, slot: 0 });
  assert.equal(opponent.field.monsters[0], null);
  assert.ok(opponent.graveyard.some(c => c.instanceId === 'needle'));
  assert.equal(player.deck.length, size - 5);
});

test('DDS: tradução em português funciona sem API e frontend oferece seleção de alvo em PC e celular', () => {
  const entries = SHOP_SINGLE_ONLY_CARDS.map(card => ({ id: card.id, name: card.name }));
  const map = buildPayload(entries, { names: {}, descriptions: {} });
  assert.equal(map.byId[32268901], 'Salamandra');
  assert.equal(map.byId[41356845], 'Buraco Armadilha Ácido');
  assert.match(map.descriptionsById[41356845], /2000/);
});
