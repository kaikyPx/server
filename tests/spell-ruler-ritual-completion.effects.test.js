'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { isApprovedGameCard } = require('../src/game/card-eligibility');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');
const { validateRitualSpell } = require('../src/game/summon.rules');

function card(id, name, type, ownerId = 11, options = {}) {
  return {
    id, name, type, card_type: type, ownerId, atk: options.atk ?? 1000,
    def: options.def ?? 1000, level: options.level ?? 4,
    race: options.race ?? 'Warrior', attribute: options.attribute ?? 'LIGHT',
    description: options.description ?? '', instanceId: options.instanceId || `srl-ritual-${id}-${ownerId}`,
    faceDown: options.faceDown ?? false, position: options.position || 'attack', ...options
  };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => card(980000 + i, `Deck A ${i}`, 'Normal Monster'));
  const deckB = Array.from({ length: 40 }, (_, i) => card(981000 + i, `Deck B ${i}`, 'Normal Monster', 22));
  const game = createGame({ duelId: 49131, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  const player = game.players[11];
  player.normalSummoned = false;
  player.hand = [];
  player.field.monsters = [null, null, null, null, null];
  player.field.spells = [null, null, null, null, null];
  player.field.fieldSpell = null;
  return game;
}

const PAIRS = [
  { monsterId: 91782219, monster: 'Crab Turtle', monsterLevel: 8, monsterType: 'Ritual Monster', spellId: 76806714, spell: 'Turtle Oath', materialLevel: 8 },
  { monsterId: 4849037, monster: 'Performance of Sword', monsterLevel: 6, monsterType: 'Ritual Monster', spellId: 43417563, spell: 'Commencement Dance', materialLevel: 6 }
];

test('Spell Ruler Ritual completion: Crab Turtle e Performance of Sword estão no pack e aprovados com suas Magias corretas', () => {
  for (const pair of PAIRS) {
    const monster = card(pair.monsterId, pair.monster, pair.monsterType, 11, { level: pair.monsterLevel });
    const spell = card(pair.spellId, pair.spell, 'Spell Card');
    assert.ok(SPELL_RULER_CARD_NAMES.includes(pair.monster));
    assert.ok(SPELL_RULER_CARD_NAMES.includes(pair.spell));
    assert.equal(isApprovedGameCard(monster), true, `${pair.monster} deve estar liberado`);
    assert.equal(isApprovedGameCard(spell), true, `${pair.spell} deve estar liberada`);
    assert.equal(validateRitualSpell(spell, monster).ok, true);
  }
});

test('Spell Ruler Ritual completion: materiais da mão e do campo somam níveis e liberam a zona ocupada pelo Tributo', () => {
  for (const pair of PAIRS) {
    const game = fixture();
    const player = game.players[11];
    player.field.monsters[0] = card(982000 + pair.monsterId % 1000, 'Material no Campo', 'Normal Monster', 11, { level: Math.floor(pair.materialLevel / 2) });
    player.hand = [
      card(pair.monsterId, pair.monster, pair.monsterType, 11, { level: pair.monsterLevel, atk: pair.monster === 'Crab Turtle' ? 2550 : 1950, def: pair.monster === 'Crab Turtle' ? 2500 : 1850 }),
      card(pair.spellId, pair.spell, 'Spell Card'),
      card(983000 + pair.monsterId % 1000, 'Material da Mão', 'Normal Monster', 11, { level: pair.materialLevel - Math.floor(pair.materialLevel / 2) })
    ];
    const result = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
      materials: [{ source: 'field', index: 0 }, { source: 'hand', index: 2 }], position: 'attack' });
    assert.equal(result.ok, true, `${pair.monster}: ${result.reason}`);
    const summoned = player.field.monsters.find(item => item?.id === pair.monsterId);
    assert.ok(summoned, `${pair.monster} deve entrar no campo`);
    assert.equal(summoned.summonMethod, 'ritual');
    assert.ok(player.graveyard.some(item => item.id === pair.spellId), 'a Magia de Ritual deve ir ao Cemitério');
    assert.ok(player.graveyard.some(item => item.name === 'Material no Campo'));
    assert.ok(player.graveyard.some(item => item.name === 'Material da Mão'));
  }
});

test('Spell Ruler Ritual completion: rejeita Magia trocada e materiais com nível abaixo do requisito sem consumir cartas', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [
    card(91782219, 'Crab Turtle', 'Ritual Monster', 11, { level: 8 }),
    card(43417563, 'Commencement Dance', 'Spell Card'),
    card(984001, 'Material Nível 7', 'Normal Monster', 11, { level: 7 })
  ];
  const wrongSpell = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(wrongSpell.ok, false);
  assert.equal(player.hand.length, 3);
  assert.equal(player.graveyard.length, 0);

  player.hand[1] = card(76806714, 'Turtle Oath', 'Spell Card');
  const insufficient = applyAction(game, 11, { type: 'RITUAL_SUMMON', ritualMonsterHandIndex: 0, ritualSpellHandIndex: 1,
    materials: [{ source: 'hand', index: 2 }], position: 'attack' });
  assert.equal(insufficient.ok, false);
  assert.equal(player.hand.length, 3);
  assert.equal(player.graveyard.length, 0);
});
