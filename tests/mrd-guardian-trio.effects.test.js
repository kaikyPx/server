'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Thunder', attribute: opts.attribute || 'WIND',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `mrd-guardian-${id}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function spell(id, name, opts = {}) {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: '', instanceId: `mrd-spell-${id}`, ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(81000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(82000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 2450, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = true;
  game.players[22].normalSummoned = true;
  return game;
}
const guardians = [
  { id: 25955164, name: 'Sanga of the Thunder', key: 'sanga_of_the_thunder' },
  { id: 62340868, name: 'Kazejin', key: 'kazejin' },
  { id: 98434877, name: 'Suijin', key: 'suijin' }
];

function declareAttack(game, attackerSlot = 0, targetSlot = 0) {
  return applyAction(game, 11, { type: 'ATTACK', attackerSlot, targetSlot });
}
function activateGuardian(game, slot = 0) {
  return applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'monster', slot });
}

 test('MRD: Sanga, Kazejin e Suijin compartilham o efeito rápido que zera o ATK apenas durante o cálculo de dano', () => {
  for (const guardianDef of guardians) {
    const game = fixture();
    game.players[11].field.monsters[0] = monster(83001, 'Atacante de teste', { ownerId: 11, instanceId: `attacker-${guardianDef.key}`, atk: 3000, def: 1000 });
    game.players[22].field.monsters[0] = monster(guardianDef.id, guardianDef.name, { ownerId: 22,
      instanceId: `guardian-${guardianDef.key}`, atk: 2600, def: 2200, position: 'attack' });

    const attack = declareAttack(game);
    assert.equal(attack.ok, true, attack.reason);
    assert.equal(attack.chainOpened, true, `${guardianDef.name} deve abrir uma janela de resposta quando for o monstro atacado`);
    assert.equal(game.chain?.priorityPlayerId, 22);

    const activated = activateGuardian(game);
    assert.equal(activated.ok, true, `${guardianDef.name}: ${activated.reason || 'ativação recusada'}`);
    assert.equal(game.chain, null, 'sem outras respostas, a corrente deve resolver automaticamente');
    assert.equal(game.players[22].field.monsters[0]?.instanceId, `guardian-${guardianDef.key}`, 'o Guardião sobrevive porque o ATK atacante vira 0');
    assert.equal(game.players[11].field.monsters[0], null, 'o atacante perde a batalha contra o ATK original do Guardião');
    assert.equal(game.players[11].lifePoints, 5400, 'o cálculo usa ATK 0 temporário e aplica a diferença de 2600');
    assert.equal(game.players[22].lifePoints, 8000, 'o Guardião não causa dano ao seu controlador');
    assert.equal(game.players[22].field.monsters[0].guardianDamageEffectUsed, true, 'o efeito foi gasto enquanto permanecer face-up');
  }
});

test('MRD: Guardião só pode usar o efeito uma vez por permanência face-up', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(83002, 'Atacante A', { ownerId: 11, instanceId: 'once-attacker-a', atk: 3000, def: 1000 });
  game.players[22].field.monsters[0] = monster(25955164, 'Sanga of the Thunder', { ownerId: 22, instanceId: 'once-sanga', atk: 2600, def: 2200 });
  assert.equal(declareAttack(game).chainOpened, true);
  assert.equal(activateGuardian(game).ok, true);
  assert.equal(game.players[22].field.monsters[0]?.guardianDamageEffectUsed, true);

  game.players[11].field.monsters[1] = monster(83003, 'Atacante B', { ownerId: 11, instanceId: 'once-attacker-b', atk: 3000, def: 1000 });
  game.phase = 'BATTLE';
  game.activePlayerId = 11;
  const secondAttack = declareAttack(game, 1, 0);
  assert.equal(secondAttack.ok, true, secondAttack.reason);
  assert.equal(secondAttack.chainOpened, undefined, 'o segundo ataque não deve abrir outra resposta do Guardião');
  assert.equal(game.players[22].field.monsters[0], null, 'sem o efeito, o segundo atacante destrói Sanga');
  assert.equal(game.players[22].lifePoints, 7600);
});

test('MRD: o ATK do atacante não é alterado permanentemente pelo efeito do Guardião', () => {
  const game = fixture();
  const attacker = monster(83006, 'Atacante protegido', { ownerId: 11, instanceId: 'temporary-atk-attacker', atk: 3000, def: 1000 });
  game.players[11].field.monsters[0] = attacker;
  game.players[11].wabokuUntilTurn = game.turn;
  game.players[22].field.monsters[0] = monster(98434877, 'Suijin', { ownerId: 22, instanceId: 'temporary-atk-suijin', atk: 2500, def: 2400 });
  assert.equal(declareAttack(game).chainOpened, true);
  assert.equal(activateGuardian(game).ok, true);
  assert.equal(game.players[11].field.monsters[0]?.instanceId, 'temporary-atk-attacker', 'Waboku mantém o atacante no campo durante o combate');
  assert.equal(viewFor(game, 11).players[11].field.monsters[0].atk, 3000, 'após a batalha o ATK volta ao valor normal');
  assert.equal(game.players[11].lifePoints, 8000);
});

test('MRD: Guardião colocado com a face para baixo não responde ao ataque que o revela', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(83004, 'Atacante forte', { ownerId: 11, instanceId: 'facedown-attacker', atk: 3000, def: 1000 });
  game.players[22].field.monsters[0] = monster(62340868, 'Kazejin', { ownerId: 22, instanceId: 'facedown-kazejin', atk: 2400, def: 2200,
    faceDown: true, position: 'defense' });
  const result = declareAttack(game);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.chainOpened, undefined, 'o Guardião não pode responder enquanto estiver face-down');
  assert.equal(game.players[22].field.monsters[0], null, 'o monstro revelado é destruído pelo ataque normal');
  assert.equal(game.players[22].lifePoints, 8000, 'monstros destruídos em Defesa não causam dano de batalha');
});

test('MRD: somente o Guardião que é o alvo exato do ataque pode responder', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(83005, 'Atacante de teste', { ownerId: 11, instanceId: 'slot-attacker', atk: 1800, def: 1000 });
  game.players[22].field.monsters[0] = monster(25955164, 'Sanga of the Thunder', { ownerId: 22, instanceId: 'slot-sanga', atk: 2600, def: 2200 });
  game.players[22].field.monsters[1] = monster(62340868, 'Kazejin', { ownerId: 22, instanceId: 'slot-kazejin', atk: 2400, def: 2200 });
  const attack = declareAttack(game, 0, 0);
  assert.equal(attack.chainOpened, true);
  const wrongGuardian = activateGuardian(game, 1);
  assert.equal(wrongGuardian.ok, false, 'Kazejin não pode responder enquanto Sanga é o monstro atacado');
  assert.match(wrongGuardian.reason || '', /Guardião só pode responder/);
  assert.ok(game.chain, 'a resposta inválida não deve encerrar a corrente');
});

test('MRD: virar um Guardião para baixo redefine seu uso único enquanto face-up', () => {
  const game = fixture();
  game.phase = 'MAIN1';
  game.activePlayerId = 22;
  const sanga = monster(25955164, 'Sanga of the Thunder', { ownerId: 22, instanceId: 'reset-sanga', atk: 2600, def: 2200, guardianDamageEffectUsed: true });
  game.players[22].field.monsters[0] = sanga;
  game.players[22].hand = [spell(14087893, 'Book of Moon', { ownerId: 22, instanceId: 'reset-book' })];
  const result = applyAction(game, 22, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'monster', slot: 0, instanceId: 'reset-sanga' } });
  assert.equal(result.ok, true, result.reason);
  assert.equal(sanga.faceDown, true);
  assert.equal(sanga.guardianDamageEffectUsed, undefined, 'o marcador deve ser removido ao virar para baixo');
});

test('MRD: os três Guardiões ficam com efeito validado e aprovados para o jogo', () => {
  for (const guardian of guardians) {
    const card = { id: guardian.id, name: guardian.name, card_type: 'Effect Monster', first_tcg_date: '2002-06-26' };
    assert.equal(hasValidatedEffect(card), true, `${guardian.name}: efeito deve estar validado`);
    assert.equal(isApprovedGameCard(card), true, `${guardian.name}: carta deve estar aprovada para o jogo`);
  }
});
