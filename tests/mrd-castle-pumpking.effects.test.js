'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');

function monster(id, name, opts = {}) {
  return {
    id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1000, def: opts.def ?? 1000,
    level: opts.level ?? 4, race: opts.race || 'Zombie', attribute: opts.attribute || 'DARK',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `mrd-castle-${id}-${name}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts
  };
}
function spell(id, name, opts = {}) {
  return { id, name, type: 'Spell Card', ownerId: 11, instanceId: `mrd-spell-${id}`, ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(970000 + i, `Deck A ${i}`, { type: 'Normal Monster', race: 'Warrior' }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(971000 + i, `Deck B ${i}`, { type: 'Normal Monster', race: 'Warrior' }));
  const game = createGame({ duelId: 2512, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  for (const id of game.playerOrder) {
    const player = game.players[id];
    player.normalSummoned = false;
    player.hand = [];
    player.field.monsters = [null, null, null, null, null];
    player.field.spells = [null, null, null, null, null];
    player.field.fieldSpell = null;
  }
  return game;
}
function endActiveTurn(game) {
  const playerId = game.activePlayerId;
  game.phase = 'END';
  game.finalPhaseWindow = null;
  const result = applyAction(game, playerId, { type: 'END_TURN' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice, null);
}
function viewedMonster(game, playerId, slot) {
  return viewFor(game, playerId).players[playerId].field.monsters[slot];
}

test('MRD: Castle of Dark Illusions boosts face-up Zombies on flip and gains one 200-point increment per eligible Standby Phase', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(62121, 'Castle of Dark Illusions', {
    ownerId: 11, instanceId: 'castle-flip-trigger', type: 'Flip Effect Monster', race: 'Fiend',
    atk: 920, def: 1930, faceDown: true, position: 'defense', setTurn: 1
  });
  game.players[11].field.monsters[1] = monster(970101, 'Alice Zombie', { ownerId: 11, instanceId: 'zombie-own', atk: 1200, def: 1000, race: 'Zombie' });
  game.players[22].field.monsters[0] = monster(970102, 'Bruno Zombie', { ownerId: 22, instanceId: 'zombie-rival', atk: 900, def: 1200, race: 'Zombie' });
  game.players[11].field.monsters[2] = monster(970103, 'Alice Fiend', { ownerId: 11, instanceId: 'fiend-own', atk: 1100, def: 900, race: 'Fiend' });
  game.players[22].field.monsters[1] = monster(970104, 'Set Zombie', { ownerId: 22, instanceId: 'zombie-set', atk: 700, def: 800, race: 'Zombie', faceDown: true, position: 'defense' });

  const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.monsters[0].castleOfDarkIllusionsActive, true);
  assert.equal(viewedMonster(game, 11, 1).atk, 1400);
  assert.equal(viewedMonster(game, 11, 1).def, 1200);
  assert.equal(viewedMonster(game, 11, 2).atk, 1100, 'non-Zombies must not receive the Castle bonus');
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 1100, 'the effect also boosts face-up rival Zombies');
  assert.equal(viewFor(game, 11).players[22].field.monsters[1].hidden, true, 'face-down Zombies do not get the immediate boost');

  const card = { id: 62121, name: 'Castle of Dark Illusions', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
  assert.equal(hasValidatedEffect(card), true);
  assert.equal(isApprovedGameCard(card), true);
  assert.ok(CURATED_CARD_IDS.map(Number).includes(62121), 'Castle of Dark Illusions must be in the curated import whitelist');
});

test('MRD: Pumpking gains 100 ATK/DEF while Castle is face-up and resets its counted bonus when Castle leaves', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(62121, 'Castle of Dark Illusions', {
    ownerId: 11, instanceId: 'castle-reset', type: 'Flip Effect Monster', race: 'Fiend',
    atk: 920, def: 1930, faceDown: false, castleOfDarkIllusionsActive: true, castleOfDarkIllusionsStandbyCount: 2
  });
  game.players[11].field.monsters[1] = monster(29155212, 'Pumpking the King of Ghosts', {
    ownerId: 11, instanceId: 'pumpking-reset', atk: 1800, def: 2000, race: 'Zombie',
    castleOfDarkIllusionsAtkBonus: 200, castleOfDarkIllusionsDefBonus: 200, pumpkingStandbyCount: 3
  });
  const pumpkingCard = { id: 29155212, name: 'Pumpking the King of Ghosts', card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
  assert.equal(hasValidatedEffect(pumpkingCard), true);
  assert.equal(isApprovedGameCard(pumpkingCard), true);
  assert.ok(CURATED_CARD_IDS.map(Number).includes(29155212), 'Pumpking must be in the curated import whitelist');
  assert.equal(viewedMonster(game, 11, 1).atk, 2400, 'base + Castle Zombie bonus + ongoing and accumulated Pumpking bonus');
  assert.equal(viewedMonster(game, 11, 1).def, 2600);

  game.players[11].hand = [spell(14087893, 'Book of Moon', { instanceId: 'book-moon-reset' })];
  const setCastle = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 11, zone: 'monster', slot: 0, instanceId: 'castle-reset' } });
  assert.equal(setCastle.ok, true, setCastle.reason);
  assert.equal(game.players[11].field.monsters[0].faceDown, true);
  assert.equal(game.players[11].field.monsters[1].pumpkingStandbyCount, 0, 'Pumpking progress resets when no face-up Castle remains');
  assert.equal(viewedMonster(game, 11, 1).atk, 2000, 'Pumpking loses its conditional +100 and counted bonus, retaining the already-resolved Castle boost');
  assert.equal(viewedMonster(game, 11, 1).def, 2200);
});

test('MRD: Castle and Pumpking accumulate only during their controller\'s Standby Phases, up to four increments', () => {
  const game = fixture();
  game.activePlayerId = 22;
  game.phase = 'END';
  game.players[11].field.monsters[0] = monster(62121, 'Castle of Dark Illusions', {
    ownerId: 11, instanceId: 'castle-standby', type: 'Flip Effect Monster', race: 'Fiend',
    faceDown: false, castleOfDarkIllusionsActive: true, castleOfDarkIllusionsStandbyCount: 0
  });
  game.players[11].field.monsters[1] = monster(29155212, 'Pumpking the King of Ghosts', {
    ownerId: 11, instanceId: 'pumpking-standby', atk: 1800, def: 2000, race: 'Zombie'
  });
  game.players[22].field.monsters[0] = monster(970201, 'Opposing Zombie', { ownerId: 22, instanceId: 'zombie-standby', atk: 1000, def: 1000, race: 'Zombie' });

  // Five of the controller's own Standby Phases must stop at four increments.
  for (let ownStandby = 0; ownStandby < 5; ownStandby++) {
    endActiveTurn(game); // opponent's turn ends; Alice's Standby Phase begins
    assert.equal(game.activePlayerId, 11);
    if (ownStandby < 4) {
      assert.equal(game.players[11].field.monsters[0].castleOfDarkIllusionsStandbyCount, ownStandby + 1);
      assert.equal(game.players[11].field.monsters[1].pumpkingStandbyCount, ownStandby + 1);
    }
    if (ownStandby < 4) {
      endActiveTurn(game); // Alice's turn ends; Bruno becomes active
      assert.equal(game.activePlayerId, 22);
    }
  }
  assert.equal(game.players[11].field.monsters[0].castleOfDarkIllusionsStandbyCount, 4);
  assert.equal(game.players[11].field.monsters[1].pumpkingStandbyCount, 4);
  assert.equal(game.players[11].field.monsters[1].castleOfDarkIllusionsAtkBonus, 800, 'Pumpking is also a Zombie and receives Castle increments');
  assert.equal(game.players[22].field.monsters[0].castleOfDarkIllusionsAtkBonus, 800, 'opposing face-up Zombies also receive Castle increments');
  assert.equal(viewedMonster(game, 11, 1).atk, 3100, 'Pumpking stops gaining its own +100 increments after four eligible Standby Phases');
  assert.equal(viewedMonster(game, 11, 1).def, 3300);
});
