'use strict';

// Contrato entre a arena React (frontend/src/features/duel) e o motor: cada payload
// enviado pelo DuelBoardView precisa ser aceito por applyAction com o mesmo formato.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

const make = (id, name, extra = {}) => ({ id, name, type: 'Normal Monster', atk: 1200, def: 900, level: 4, ...extra });

function fixture({ turn = 2 } = {}) {
  const deck1 = Array.from({ length: 40 }, (_, i) => make(900000 + i, `Carta A ${i}`));
  const deck2 = Array.from({ length: 40 }, (_, i) => make(910000 + i, `Carta B ${i}`));
  const game = createGame({ duelId: 7001, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bob' }, deck1, deck2 });
  game.turn = turn; game.phase = 'MAIN1'; game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  return game;
}

const ok = (result) => assert.equal(result.ok, true, result.reason || result.error);

test('Invocar e Baixar usam SUMMON com posição', () => {
  const game = fixture();
  ok(applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense', tributeSlots: [] }));
  const placed = game.players[11].field.monsters.find(Boolean);
  assert.equal(placed.faceDown, true);
  assert.equal(placed.position, 'defense');
});

test('Invocação-Tributo envia tributeSlots escolhidos no campo', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...make(1, 'Tributo'), instanceId: 't1', faceDown: false, position: 'attack', summonedThisTurn: false };
  game.players[11].hand[0] = { ...make(2, 'Nível 5', { level: 5, atk: 2000 }), instanceId: 'h5' };
  ok(applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack', tributeSlots: [0] }));
  assert.equal(game.players[11].field.monsters.filter(Boolean).map(c => c.name).join(), 'Nível 5');
});

test('Fases usam SELECT_PHASE e ataque direto usa ATTACK com targetSlot null', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...make(3, 'Atacante'), instanceId: 'a1', faceDown: false, position: 'attack', summonedThisTurn: false, hasAttacked: false };
  ok(applyAction(game, 11, { type: 'SELECT_PHASE', phase: 'BATTLE' }));
  assert.equal(game.phase, 'BATTLE');
  ok(applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null }));
  // Sem cartas de resposta, a corrente do ataque pode exigir CHAIN_PASS dos dois lados.
  for (let i = 0; i < 4 && game.chain; i += 1) {
    ok(applyAction(game, Number(game.chain.priorityPlayerId), { type: 'CHAIN_PASS' }));
  }
  assert.equal(game.players[22].lifePoints, 8000 - 1200);
});

test('ADVANCE_PHASE avança uma fase (botão do mobile)', () => {
  const game = fixture();
  ok(applyAction(game, 11, { type: 'ADVANCE_PHASE' }));
  assert.notEqual(game.phase, 'MAIN1');
});

test('Mudança de posição usa SET_POSITION e virar usa FLIP_SUMMON', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = { ...make(4, 'Face'), instanceId: 'p1', faceDown: false, position: 'attack', summonedThisTurn: false, hasAttacked: false, positionChangedThisTurn: false };
  game.players[11].field.monsters[1] = { ...make(5, 'Virada'), instanceId: 'p2', faceDown: true, position: 'defense', summonedThisTurn: false, hasAttacked: false, positionChangedThisTurn: false };
  ok(applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'defense' }));
  assert.equal(game.players[11].field.monsters[0].position, 'defense');
  ok(applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 1, position: 'attack' }));
  assert.equal(game.players[11].field.monsters[1].faceDown, false);
});

test('Baixar Magia/Armadilha usa SET', () => {
  const game = fixture();
  game.players[11].hand[0] = { id: 999001, name: 'Armadilha Teste', type: 'Trap Card', race: 'Normal', instanceId: 's1' };
  ok(applyAction(game, 11, { type: 'SET', handIndex: 0 }));
  assert.ok(game.players[11].field.spells.some(card => card?.faceDown));
});

test('ações antigas do React continuam rejeitadas (guarda de regressão)', () => {
  const game = fixture();
  for (const type of ['NEXT_PHASE', 'SET_MONSTER', 'SET_SPELL_TRAP', 'ATTACK_DIRECT', 'CHANGE_POSITION', 'PASS_PRIORITY', 'RESOLVE_CHOICE', 'CANCEL_CHOICE']) {
    assert.equal(applyAction(game, 11, { type, handIndex: 0, slot: 0 }).ok, false, type);
  }
});

test('viewFor expõe os campos que a arena React consome', () => {
  const game = fixture();
  const view = viewFor(game, 11);
  for (const key of ['viewerId', 'firstPlayerId', 'activePlayerId', 'phase', 'players', 'chain', 'pendingChoice', 'pendingSternMysticReveal', 'pendingPrivateCardReveal', 'finalPhaseWindow', 'pendingOfferingSummon', 'log']) {
    assert.ok(key in view, key);
  }
  assert.equal(view.players[11].isMe, true);
  assert.equal(view.players[22].hand.length, 0, 'mão adversária nunca é enviada');
});

test('revelações privadas (Stern Mystic e Patrol Robo) expõem durationMs e cartas apenas para quem revelou', () => {
  const game = fixture();
  const stern = { id: 32344688, name: 'The Stern Mystic', type: 'Flip Effect Monster', atk: 1500, def: 1200, level: 4 };
  game.players[11].field.monsters[0] = { ...stern, instanceId: 'sm1', ownerId: 11, faceDown: true, position: 'defense', summonedThisTurn: false, setTurn: 1 };
  game.players[22].field.spells[0] = { id: 44095762, name: 'Mirror Force', type: 'Trap Card', instanceId: 'mf1', ownerId: 22, faceDown: true, setTurn: 1 };
  ok(applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0, position: 'attack' }));
  for (let i = 0; i < 4 && game.chain; i += 1) {
    ok(applyAction(game, Number(game.chain.priorityPlayerId), { type: 'CHAIN_PASS' }));
  }
  const view11 = viewFor(game, 11);
  const view22 = viewFor(game, 22);
  assert.ok(view11.pendingSternMysticReveal);
  assert.equal(view11.pendingSternMysticReveal.kind, 'stern_mystic');
  assert.equal(view11.pendingSternMysticReveal.durationMs, 2000);
  assert.equal(view11.pendingSternMysticReveal.cards[0].name, 'Mirror Force');
  assert.equal(view22.pendingSternMysticReveal, null, 'oponente nunca recebe a revelação privada');
});

test('banidas viradas para baixo do oponente chegam como { hidden: true } sem vazar identidade', () => {
  const game = fixture();
  game.players[22].banished.push(
    { id: 89631139, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', atk: 3000, def: 2500, level: 8, ownerId: 22, faceDown: true },
    { id: 46986414, name: 'Dark Magician', type: 'Normal Monster', atk: 2500, def: 2100, level: 7, ownerId: 22, faceDown: false },
  );
  const view11 = viewFor(game, 11);
  const view22 = viewFor(game, 22);
  const hiddenBanished = view11.players[22].banished[0];
  assert.equal(hiddenBanished.hidden, true);
  assert.equal('name' in hiddenBanished, false);
  assert.equal('id' in hiddenBanished, false);
  assert.equal(view11.players[22].banished[1].name, 'Dark Magician');
  assert.equal(view22.players[22].banished[0].name, 'Blue-Eyes White Dragon', 'o próprio dono vê sua carta banida face-down');
});

test('vitória por Exodia finaliza o duelo e expõe as 5 peças em viewFor().exodiaReveal', () => {
  const exodiaPieces = [
    make(33396948, 'Exodia the Forbidden One', { type: 'Effect Monster', atk: 1000, def: 1000, level: 3 }),
    make(44519536, 'Left Arm of the Forbidden One', { atk: 200, def: 300, level: 1 }),
    make(70903634, 'Right Arm of the Forbidden One', { atk: 200, def: 300, level: 1 }),
    make(7902349, 'Left Leg of the Forbidden One', { atk: 200, def: 300, level: 1 }),
    make(8124921, 'Right Leg of the Forbidden One', { atk: 200, def: 300, level: 1 }),
  ];
  const game = fixture();
  game.players[11].hand = exodiaPieces.slice(0, 4);
  game.players[11].deck.push(exodiaPieces[4]);
  game.players[11].hand.push({ id: 55144522, name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', instanceId: 'pog1' });
  ok(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 4 }));
  for (let i = 0; i < 4 && game.chain; i += 1) {
    ok(applyAction(game, Number(game.chain.priorityPlayerId), { type: 'CHAIN_PASS' }));
  }
  assert.equal(game.status, 'finished');
  assert.equal(game.winCondition, 'EXODIA');
  assert.equal(game.winnerId, 11);
  const view11 = viewFor(game, 11);
  const view22 = viewFor(game, 22);
  assert.equal(Array.isArray(view11.exodiaReveal), true);
  assert.equal(view11.exodiaReveal.length, 5);
  assert.deepEqual(
    view11.exodiaReveal.map(p => p.id),
    [33396948, 44519536, 70903634, 7902349, 8124921],
  );
  assert.equal(view22.exodiaReveal.length, 5, 'ambos os jogadores recebem exodiaReveal para o overlay de vitória');
});
