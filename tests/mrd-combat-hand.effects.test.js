'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { getEffectDefinition } = require('../src/game/effects.registry');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `card-${id}-${name}`,
    faceDown: Boolean(opts.faceDown), position: opts.position || 'attack', ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(700000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(710000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 2470, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  game.players[11].hand = [];
  game.players[22].hand = [];
  game.players[11].field.monsters = [null, null, null, null, null];
  game.players[22].field.monsters = [null, null, null, null, null];
  game.players[11].field.spells = [null, null, null, null, null];
  game.players[22].field.spells = [null, null, null, null, null];
  return game;
}
function battle(game, activePlayerId = 11, turn = 2) {
  game.activePlayerId = activePlayerId;
  game.turn = turn;
  game.phase = 'BATTLE';
  game.players[activePlayerId].normalSummoned = true;
}


test(`MRD: Queen's Double e Bickuribox usam passcodes distintos`, () => {
  assert.equal(getEffectDefinition({ id: 5901497, name: "Queen's Double" })?.key, 'queens_double');
  assert.equal(getEffectDefinition({ id: 25655502, name: 'Bickuribox' }), null,
    `Bickuribox não pode herdar o efeito de ataque direto de Queen's Double`);
  assert.equal(isApprovedGameCard({ id: 5901497, name: "Queen's Double", card_type: 'Effect Monster', first_tcg_date: '2002-06-26' }), true);
});

test("MRD: Queen's Double pode atacar diretamente mesmo quando o oponente controla monstros", () => {
  const game = fixture();
  const queen = monster(5901497, "Queen's Double", { ownerId: 11, instanceId: 'queens-double', atk: 350, def: 300 });
  game.players[11].field.monsters[0] = queen;
  game.players[22].field.monsters[0] = monster(70001, 'Defensor rival', { ownerId: 22, atk: 2000, def: 1500 });
  battle(game);
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[22].lifePoints, 7650);
});

test('MRD: Dark Elf paga 1000 LP ao declarar ataque e recusa o ataque se não pode pagar', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(21417692, 'Dark Elf', { ownerId: 11, instanceId: 'dark-elf', atk: 2000, def: 1500 });
  game.players[22].field.monsters[0] = monster(70002, 'Alvo fraco', { ownerId: 22, atk: 1500, def: 1000 });
  battle(game);
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].lifePoints, 7000);
  assert.equal(game.players[22].lifePoints, 7500);
  const broke = fixture();
  broke.players[11].lifePoints = 1000;
  broke.players[11].field.monsters[0] = monster(21417692, 'Dark Elf', { ownerId: 11, instanceId: 'dark-elf-no-cost', atk: 2000 });
  battle(broke);
  const rejected = applyAction(broke, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(rejected.ok, false);
  assert.equal(broke.players[11].lifePoints, 1000);
  assert.equal(broke.players[11].field.monsters[0].hasAttacked, undefined);
});

test('MRD: Electric Lizard impede o atacante não-Zumbi no turno seguinte de seu controlador', () => {
  const game = fixture();
  const attacker = monster(70003, 'Atacante não-Zumbi', { ownerId: 11, instanceId: 'electric-lizard-attacker', atk: 600, race: 'Warrior' });
  game.players[11].field.monsters[0] = attacker;
  game.players[22].field.monsters[0] = monster(55875323, 'Electric Lizard', { ownerId: 22, instanceId: 'electric-lizard', atk: 850, def: 1000, position: 'defense' });
  battle(game, 11, 2);
  const firstAttack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(firstAttack.ok, true, firstAttack.reason);
  assert.equal(attacker.cannotAttackTurn, 4);
  battle(game, 11, 4);
  attacker.hasAttacked = false;
  const blockedAttack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(blockedAttack.ok, false);
  assert.match(blockedAttack.reason, /Electric Lizard/);

  const zombieGame = fixture();
  const zombie = monster(70004, 'Zumbi atacante', { ownerId: 11, instanceId: 'zombie-attacker', atk: 600, race: 'Zombie' });
  zombieGame.players[11].field.monsters[0] = zombie;
  zombieGame.players[22].field.monsters[0] = monster(55875323, 'Electric Lizard', { ownerId: 22, instanceId: 'electric-lizard-vs-zombie', atk: 850, def: 1000, position: 'defense' });
  battle(zombieGame, 11, 2);
  assert.equal(applyAction(zombieGame, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 }).ok, true);
  assert.equal(zombie.cannotAttackTurn, undefined);
});

test('MRD: Kuriboh é descartado da mão para impedir dano de batalha de ataque rival', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(70005, 'Atacante rival', { ownerId: 11, instanceId: 'kuriboh-test-attacker', atk: 1800 });
  game.players[22].hand = [monster(40640057, 'Kuriboh', { ownerId: 22, instanceId: 'kuriboh-hand', atk: 300, def: 200 })];
  battle(game, 11, 2);
  const attack = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attack.ok, true, attack.reason);
  assert.equal(attack.chainOpened, true, 'Kuriboh deve abrir a janela de resposta mesmo vindo da mão');
  const activated = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.players[22].lifePoints, 8000, 'Kuriboh impede o dano do ataque direto');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'kuriboh-hand'));
  assert.ok(!game.players[22].hand.some(card => card.instanceId === 'kuriboh-hand'));
  assert.match(game.log.map(item => item.message || '').join('\n'), /Kuriboh.*não sofrerá dano de batalha/);
});

test('MRD: Thunder Dragon descarta a si mesmo e busca até duas cópias no Deck', () => {
  const game = fixture();
  const source = monster(31786629, 'Thunder Dragon', { ownerId: 11, instanceId: 'thunder-dragon-source', atk: 1600, def: 1500, race: 'Thunder' });
  const copy1 = monster(31786629, 'Thunder Dragon', { ownerId: 11, instanceId: 'thunder-dragon-copy-1', atk: 1600, def: 1500, race: 'Thunder' });
  const copy2 = monster(31786629, 'Thunder Dragon', { ownerId: 11, instanceId: 'thunder-dragon-copy-2', atk: 1600, def: 1500, race: 'Thunder' });
  game.players[11].hand = [source];
  game.players[11].deck = [monster(70006, 'Carta qualquer'), copy1, monster(70007, 'Carta qualquer 2'), copy2];
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'thunder-dragon-source'));
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'thunder-dragon-copy-1'));
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'thunder-dragon-copy-2'));
  assert.ok(!game.players[11].deck.some(card => /^thunder dragon$/i.test(card.name)));
});

test('MRD: novas cartas de combate e mão têm efeitos aprovados no catálogo', () => {
  for (const [id, name, type] of [
    [5901497, "Queen's Double", 'Effect Monster'],
    [21417692, 'Dark Elf', 'Effect Monster'],
    [55875323, 'Electric Lizard', 'Effect Monster'],
    [40640057, 'Kuriboh', 'Effect Monster'],
    [31786629, 'Thunder Dragon', 'Effect Monster']
  ]) {
    const card = { id, name, card_type: type, first_tcg_date: '2002-06-26' };
    assert.equal(hasValidatedEffect(card), true, `${name} deve ter efeito validado`);
    assert.equal(isApprovedGameCard(card), true, `${name} deve ser aprovado para o jogo`);
  }
});
