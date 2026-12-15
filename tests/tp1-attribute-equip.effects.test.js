'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { EQUIP_SPELL_EFFECTS } = require('../src/game/legend-blue-eyes-pack');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Normal Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `tp1-monster-${id}`, faceDown: Boolean(opts.faceDown),
    position: opts.position || 'attack', ...opts };
}
function spell(id, name) {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: 'Equip', description: '',
    ownerId: 11, instanceId: `tp1-equip-${id}`, imageUrl: null };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(910000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(920000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 30159, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    game.players[id].normalSummoned = false;
    game.players[id].hand = [];
    game.players[id].field.monsters = [null, null, null, null, null];
    game.players[id].field.spells = [null, null, null, null, null];
  }
  return game;
}
function targeted(ownerId, slot, instanceId) { return { ownerId, zone: 'monster', slot, instanceId }; }

const FAMILY = [
  { id: 39897277, key: 'elfs_light', name: "Elf's Light", attribute: 'LIGHT' },
  { id: 2370081, key: 'steel_shell', name: 'Steel Shell', attribute: 'WATER' },
  { id: 18937875, key: 'burning_spear', name: 'Burning Spear', attribute: 'FIRE' },
  { id: 55321970, key: 'gust_fan', name: 'Gust Fan', attribute: 'WIND' }
];

test('TP1: os quatro equipamentos de atributo têm efeito validado e ID aprovado no catálogo', () => {
  for (const item of FAMILY) {
    assert.equal(getEffectDefinition({ id: item.id, name: item.name })?.key, item.key, `${item.name}: definição`);
    assert.ok(EQUIP_SPELL_EFFECTS[item.key], `${item.name}: metadados do equipamento`);
    const candidate = { id: item.id, name: item.name, card_type: 'Spell Card', first_tcg_date: '2002-09-01' };
    assert.equal(hasValidatedEffect(candidate), true, `${item.name}: efeito validado`);
    assert.equal(isApprovedGameCard(candidate), true, `${item.name}: elegível para o jogo`);
    assert.ok(CURATED_CARD_IDS.includes(item.id), `${item.name}: ID na whitelist explícita`);
  }
});

test('TP1: cada equipamento concede +400 ATK e -200 DEF somente ao atributo correto', () => {
  for (const item of FAMILY) {
    const game = fixture();
    const targetInstanceId = `target-${item.key}`;
    game.players[11].field.monsters[0] = monster(930000 + item.id, `Alvo ${item.attribute}`, {
      attribute: item.attribute, atk: 1200, def: 900, ownerId: 11, instanceId: targetInstanceId
    });
    game.players[11].hand = [spell(item.id, item.name)];
    const result = applyAction(game, 11, {
      type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
      target: targeted(11, 0, targetInstanceId)
    });
    assert.equal(result.ok, true, `${item.name}: ${result.reason}`);
    const shown = viewFor(game, 11).players['11'].field.monsters[0];
    assert.equal(shown.atk, 1600, `${item.name}: +400 ATK`);
    assert.equal(shown.def, 700, `${item.name}: -200 DEF`);
    const placed = game.players[11].field.spells.find(card => card?.name === item.name);
    assert.ok(placed, `${item.name}: permanece na zona de Magias/Armadilhas`);
    assert.equal(placed.equippedToInstanceId, targetInstanceId, `${item.name}: vínculo de equipamento`);
    assert.equal(game.players[11].hand.length, 0, `${item.name}: sai da mão após resolver`);
  }
});

test('TP1: equipamentos recusam atributo incompatível sem consumir a carta', () => {
  for (const item of FAMILY) {
    const game = fixture();
    const targetInstanceId = `wrong-target-${item.key}`;
    const wrongAttribute = item.attribute === 'LIGHT' ? 'DARK' : 'LIGHT';
    game.players[11].field.monsters[0] = monster(940000 + item.id, `Alvo incompatível ${item.attribute}`, {
      attribute: wrongAttribute, atk: 1200, def: 900, ownerId: 11, instanceId: targetInstanceId
    });
    game.players[11].hand = [spell(item.id, item.name)];
    const result = applyAction(game, 11, {
      type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
      target: targeted(11, 0, targetInstanceId)
    });
    assert.equal(result.ok, false, `${item.name} deve rejeitar ${wrongAttribute}`);
    assert.equal(game.players[11].hand[0].name, item.name, `${item.name}: permanece na mão se o alvo é inválido`);
    assert.equal(game.players[11].field.spells.some(card => card?.name === item.name), false, `${item.name}: não é colocada no campo`);
    assert.equal(viewFor(game, 11).players['11'].field.monsters[0].atk, 1200, `${item.name}: não altera ATK no alvo inválido`);
  }
});
