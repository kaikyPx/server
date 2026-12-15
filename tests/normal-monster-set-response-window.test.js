'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');

function card(id, name, type = 'Normal Monster', props = {}) {
  return { id, name, type, level: 4, atk: 1400, def: 1200, race: 'Warrior', ...props };
}
function fixture() {
  const game = createGame({ duelId: 15042,
    user1: { id: 11, username: 'Jogador A' }, user2: { id: 22, username: 'Jogador B' },
    deck1: Array.from({ length: 40 }, (_, i) => card(i + 10000, `A${i}`)),
    deck2: Array.from({ length: 40 }, (_, i) => card(i + 20000, `B${i}`)) });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].hand = [card(60001, 'Monstro colocado', 'Normal Monster', { instanceId: 'set-60001', ownerId: 11 })];
  return game;
}
function setBackrow(game, playerId, slot, id, name, type = 'Trap Card') {
  game.players[playerId].field.spells[slot] = card(id, name, type, {
    ownerId: playerId, instanceId: `set-${playerId}-${id}-${slot}`,
    faceDown: true, setTurn: 1, activated: false, level: 0, atk: 0, def: 0
  });
}

test('Baixar monstro em Defesa não cria janela para Armadilhas de Invocação ou genéricas', () => {
  const game = fixture();
  setBackrow(game, 22, 0, 12607053, 'Waboku');
  setBackrow(game, 22, 1, 41420027, 'Solemn Judgment');
  setBackrow(game, 22, 2, 4206964, 'Trap Hole');
  setBackrow(game, 22, 3, 98069388, 'Horn of Heaven');
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense', tributeSlots: [] });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.chainOpened, false);
  assert.equal(game.chain, null, 'nem Waboku pode abrir resposta genérica à Colocação');
  assert.equal(game.players[11].normalSummoned, true);
  assert.equal(game.players[11].field.monsters[0].faceDown, true);
  assert.equal(game.players[11].field.monsters[0].position, 'defense');
  assert.equal(viewFor(game, 22).chain, null, 'nenhum modal de resposta deve ser enviado ao adversário');
  assert.equal(viewFor(game, 22).players[11].field.monsters[0].hidden, true);
  assert.equal(game.players[22].field.spells.filter(Boolean).length, 4, 'Armadilhas continuam Baixadas');
  assert.equal(game.log.some(entry => /Janela de resposta aberta/.test(entry.message || '')), false);
});

test('Baixar monstros em turnos consecutivos não dispara repetidamente janelas genéricas', () => {
  const game = fixture();
  setBackrow(game, 22, 0, 12607053, 'Waboku');
  for (let turn = 2; turn < 5; turn++) {
    game.turn = turn;
    game.players[11].normalSummoned = false;
    game.players[11].hand = [card(60001 + turn, `Colocado ${turn}`, 'Normal Monster', { ownerId: 11, instanceId: `placed-${turn}` })];
    const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.chainOpened, false);
    assert.equal(game.chain, null);
  }
  assert.equal(game.players[11].field.monsters.filter(Boolean).length, 3);
  assert.equal(game.log.some(entry => /Janela de resposta aberta/.test(entry.message || '')), false);
});

test('Invocação em Ataque ainda abre respostas válidas e não é afetada pelo bloqueio de Colocação', () => {
  const game = fixture();
  setBackrow(game, 22, 0, 12607053, 'Waboku');
  const result = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.chainOpened, true);
  assert.equal(game.chain?.context.kind, 'summon');
  assert.equal(game.chain?.context.faceDown, false);
  assert.equal(game.chain?.priorityPlayerId, 22);
});

test('Invocação por Virar continua permitindo respostas quando uma Armadilha está disponível', () => {
  const game = fixture();
  game.players[11].hand = [];
  game.players[11].field.monsters[0] = card(60001, 'Monstro colocado', 'Normal Monster', {
    ownerId: 11, instanceId: 'old-set', faceDown: true, position: 'defense', summonedThisTurn: false
  });
  setBackrow(game, 22, 0, 12607053, 'Waboku');
  const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.chainOpened, true);
  assert.equal(game.chain?.context.kind, 'summon');
  assert.equal(game.chain?.context.summonMethod, 'flip');
});

test('Oferta Suprema: Colocação em Defesa durante a Batalha conclui sem abrir nova janela de Invocação', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.activePlayerId = 22;
  game.players[22].field.monsters[0] = card(61000, 'Atacante', 'Normal Monster', {
    ownerId: 22, instanceId: 'attacker', position: 'attack', faceDown: false, summonedThisTurn: false, hasAttacked: false, atk: 1800
  });
  setBackrow(game, 11, 0, 80604091, 'Ultimate Offering');
  setBackrow(game, 22, 0, 12607053, 'Waboku');
  game.players[11].hand = [card(61001, 'Defensor Baixado', 'Normal Monster', { ownerId: 11, instanceId: 'offering-set' })];
  const attack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, true, attack.reason);
  assert.equal(game.chain?.priorityPlayerId, 11);
  const activation = applyAction(game, 11, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  const passed = applyAction(game, 22, { type: 'CHAIN_PASS' });
  assert.equal(passed.ok, true, passed.reason);
  assert.equal(game.pendingOfferingSummon?.playerId, 11);
  const resolved = applyAction(game, 11, { type: 'ULTIMATE_OFFERING_SUMMON', handIndex: 0, position: 'defense', tributeSlots: [] });
  assert.equal(resolved.ok, true, resolved.reason);
  assert.equal(game.pendingOfferingSummonContext, null);
  assert.equal(game.chain, null, 'Waboku do oponente não deve abrir outra janela pela Colocação');
  assert.equal(game.players[11].field.monsters.some(monster => monster?.instanceId === 'offering-set' && monster.faceDown), true);
  assert.equal(game.log.filter(entry => /respostas antes da continuação do duelo/.test(entry.message || '')).length, 0);
});
