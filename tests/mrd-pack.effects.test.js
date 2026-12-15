'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { isApprovedGameCard, hasValidatedEffect } = require('../src/game/card-eligibility');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `card-${id}-${name}`, faceDown: Boolean(opts.faceDown),
    position: opts.position || 'attack', ...opts };
}
function spell(id, name, opts = {}) {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: '', instanceId: `spell-${id}`, ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(50000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(60000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 2360, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  return game;
}
function ref(ownerId, zone, slot, instanceId) {
  return { ownerId, zone, slot, ...(instanceId ? { instanceId } : {}) };
}
function choosePendingTarget(game, playerId, instanceId) {
  const choice = game.pendingChoice;
  assert.ok(choice, 'o efeito deveria abrir uma seleção de alvo');
  const candidate = choice.candidates.find(item => item.card.instanceId === instanceId);
  assert.ok(candidate, `alvo ${instanceId} deve ser oferecido na seleção`);
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}

test('MRD: Barrel Dragon destrói o alvo com pelo menos duas caras em três lançamentos', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(28002611, 'Barrel Dragon', { ownerId: 11, instanceId: 'barrel-dragon', atk: 2600, def: 2200 });
  game.players[22].field.monsters[0] = monster(70001, 'Alvo rival', { ownerId: 22, instanceId: 'barrel-target', atk: 1600, def: 1000 });
  const originalRandom = Math.random;
  const results = [0.1, 0.8, 0.2];
  Math.random = () => results.length ? results.shift() : 0.8;
  try {
    const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.pendingChoice?.effectKey, 'barrel_dragon');
    const selected = choosePendingTarget(game, 11, 'barrel-target');
    assert.equal(selected.ok, true, selected.reason);
    assert.equal(game.players[22].field.monsters[0], null);
    assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'barrel-target'));
    assert.match(game.log.map(item => item.message || '').join('\n'), /2 cara.*destruiu/);
  } finally {
    Math.random = originalRandom;
  }
});

test('MRD: Barrel Dragon não destrói o alvo quando só sai uma cara', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(28002611, 'Barrel Dragon', { ownerId: 11, instanceId: 'barrel-dragon-fail', atk: 2600, def: 2200 });
  game.players[22].field.monsters[0] = monster(70002, 'Alvo preservado', { ownerId: 22, instanceId: 'barrel-target-fail' });
  const originalRandom = Math.random;
  const results = [0.1, 0.8, 0.7];
  Math.random = () => results.length ? results.shift() : 0.8;
  try {
    const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
    assert.equal(result.ok, true, result.reason);
    assert.equal(choosePendingTarget(game, 11, 'barrel-target-fail').ok, true);
    assert.equal(game.players[22].field.monsters[0]?.instanceId, 'barrel-target-fail');
  } finally {
    Math.random = originalRandom;
  }
});

test('MRD: Catapult Turtle oferece outro monstro como Tributo e causa metade do ATK dele', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(95727991, 'Catapult Turtle', { ownerId: 11, instanceId: 'catapult-turtle', atk: 1000, def: 2000 });
  game.players[11].field.monsters[1] = monster(70003, 'Dragão de teste', { ownerId: 11, instanceId: 'catapult-tribute', atk: 1800, def: 1200 });
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice?.effectKey, 'catapult_turtle');
  const selected = choosePendingTarget(game, 11, 'catapult-tribute');
  assert.equal(selected.ok, true, selected.reason);
  assert.equal(game.players[11].field.monsters[1], null);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'catapult-tribute'));
  assert.equal(game.players[22].lifePoints, 7100);
});

test('MRD: Shield & Sword troca os atributos originais dos monstros que estavam face-up ao resolver', () => {
  const game = fixture();
  game.players[11].hand = [spell(52097679, 'Shield & Sword', { instanceId: 'shield-sword-hand', ownerId: 11 })];
  game.players[11].field.monsters[0] = monster(70004, 'Monstro aliado', { ownerId: 11, instanceId: 'shield-own', atk: 1700, def: 400 });
  game.players[22].field.monsters[0] = monster(70005, 'Monstro rival', { ownerId: 22, instanceId: 'shield-rival', atk: 900, def: 2100 });
  game.players[11].field.monsters[1] = monster(70006, 'Monstro colocado', { ownerId: 11, instanceId: 'shield-facedown', atk: 1200, def: 1600, faceDown: true, position: 'defense' });
  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(result.ok, true, result.reason);
  let ownView = viewFor(game, 11).players[11].field.monsters;
  let rivalView = viewFor(game, 11).players[22].field.monsters;
  assert.deepEqual([ownView[0].atk, ownView[0].def], [400, 1700]);
  assert.deepEqual([rivalView[0].atk, rivalView[0].def], [2100, 900]);
  assert.equal(ownView[1].atk, 1200, 'monstro colocado não entra na troca de atributos');
  game.players[11].field.monsters[2] = monster(70007, 'Monstro Invocado depois', { ownerId: 11, instanceId: 'shield-late', atk: 1900, def: 500 });
  ownView = viewFor(game, 11).players[11].field.monsters;
  assert.deepEqual([ownView[2].atk, ownView[2].def], [1900, 500], 'monstro que entrou depois da resolução não é afetado');
});

test('MRD: Máscara das Trevas recupera uma Armadilha escolhida no Cemitério após ser revelada', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(28933734, 'Mask of Darkness', { ownerId: 11, instanceId: 'mask-darkness', faceDown: true, position: 'defense', type: 'Flip Effect Monster', atk: 900, def: 400 });
  game.players[11].graveyard = [
    { id: 80001, name: 'Monstro no Cemitério', type: 'Normal Monster', instanceId: 'mask-nontrap', ownerId: 11 },
    { id: 80002, name: 'Armadilha de teste', type: 'Trap Card', instanceId: 'mask-trap', ownerId: 11 }
  ];
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.pendingChoice?.type, 'flip_target');
  assert.equal(game.pendingChoice?.effectKey, 'mask_of_darkness');
  assert.equal(game.pendingChoice.candidates.length, 1);
  assert.equal(game.pendingChoice.candidates[0].card.instanceId, 'mask-trap');
  const selected = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceId: game.pendingChoice.candidates[0].choiceId });
  assert.equal(selected.ok, true, selected.reason);
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'mask-trap'));
  assert.ok(!game.players[11].graveyard.some(card => card.instanceId === 'mask-trap'));
});

test('MRD: novas cartas só são aprovadas quando seu efeito está na whitelist validada', () => {
  for (const [id, name, type] of [
    [28002611, 'Barrel Dragon', 'Effect Monster'],
    [95727991, 'Catapult Turtle', 'Effect Monster'],
    [52097679, 'Shield & Sword', 'Spell Card'],
    [28933734, 'Mask of Darkness', 'Flip Effect Monster'],
    [897819, 'Big Eye', 'Flip Effect Monster'],
    [571160, 'Yado Karu', 'Flip Effect Monster']
  ]) {
    const card = { id, name, card_type: type, first_tcg_date: '2002-06-26' };
    assert.equal(hasValidatedEffect(card), true, `${name} precisa ter efeito validado`);
    assert.equal(isApprovedGameCard(card), true, `${name} precisa estar aprovado para o jogo`);
  }
});

function trap(id, name, opts = {}) {
  return { id, name, type: 'Trap Card', atk: 0, def: 0, level: 0, race: '', instanceId: `trap-${id}`, ...opts };
}
function setPhaseBattle(game, activePlayerId = 11) {
  game.activePlayerId = activePlayerId;
  game.phase = 'BATTLE';
  game.players[activePlayerId].normalSummoned = true;
}
function chooseMultiplePendingTargets(game, playerId, instanceIds) {
  const choice = game.pendingChoice;
  assert.ok(choice, 'o efeito deveria abrir seleção de múltiplas cartas');
  const choiceIds = instanceIds.map(instanceId => {
    const candidate = choice.candidates.find(item => item.card.instanceId === instanceId);
    assert.ok(candidate, `carta ${instanceId} deve estar no painel de seleção`);
    return candidate.choiceId;
  });
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceIds });
}

test('MRD: Magician of Faith recupera uma Magia escolhida do Cemitério após ser virada', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(31560081, 'Magician of Faith', { ownerId: 11, instanceId: 'faith', faceDown: true, position: 'defense', type: 'Flip Effect Monster' });
  game.players[11].graveyard = [
    { id: 71001, name: 'Armadilha de teste', type: 'Trap Card', ownerId: 11, instanceId: 'faith-trap' },
    spell(71002, 'Magia de teste', { ownerId: 11, instanceId: 'faith-spell' })
  ];
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.pendingChoice?.effectKey, 'magician_of_faith');
  assert.equal(game.pendingChoice.candidates.length, 1);
  assert.equal(choosePendingTarget(game, 11, 'faith-spell').ok, true);
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'faith-spell'));
  assert.ok(!game.players[11].graveyard.some(card => card.instanceId === 'faith-spell'));
});

test('MRD: Princess of Tsurugi causa 500 de dano por Magia/Armadilha que o oponente controla', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(64751286, "Princess of Tsurugi", { ownerId: 11, instanceId: 'tsurugi', faceDown: true, position: 'defense' });
  game.players[22].field.spells[0] = spell(71003, 'Magia rival', { ownerId: 22, instanceId: 'tsurugi-spell' });
  game.players[22].field.spells[1] = trap(71004, 'Armadilha rival', { ownerId: 22, instanceId: 'tsurugi-trap' });
  game.players[22].field.fieldSpell = spell(71005, 'Campo rival', { ownerId: 22, instanceId: 'tsurugi-field', isFieldSpell: true });
  const before = game.players[22].lifePoints;
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.players[22].lifePoints, before - 1500);
  assert.equal(game.pendingChoice, null);
});

test('MRD: The Immortal of Thunder ganha 3000 LP e cobra a penalidade ao chegar ao Cemitério', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(91231901, 'The Immortal of Thunder', { ownerId: 11, instanceId: 'immortal-thunder', faceDown: true, position: 'defense', atk: 1500, def: 1300 });
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.players[11].lifePoints, 11000);
  assert.equal(game.players[11].field.monsters[0].immortalThunderFlipped, true);
  game.players[22].field.monsters[0] = monster(71006, 'Atacante rival', { ownerId: 22, instanceId: 'immortal-attacker', atk: 2200, def: 1000 });
  setPhaseBattle(game, 22);
  const attacked = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[11].lifePoints, 5300, 'o dano de batalha de 700 ocorre antes da penalidade de 5000 LP');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'immortal-thunder'));
});

test('MRD: White Magical Hat descarta uma carta da mão rival depois de causar dano de batalha', () => {
  const game = fixture();
  game.players[11].hand = [];
  game.players[22].hand = [spell(71007, 'Carta rival A', { ownerId: 22, instanceId: 'white-hat-a' }), spell(71008, 'Carta rival B', { ownerId: 22, instanceId: 'white-hat-b' })];
  game.players[11].field.monsters[0] = monster(15150365, 'White Magical Hat', { ownerId: 11, instanceId: 'white-hat', atk: 1000 });
  setPhaseBattle(game, 11);
  const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[22].lifePoints, 7000);
  assert.equal(game.players[22].hand.length, 1);
  assert.equal(game.players[22].graveyard.length, 1);
});

test('MRD: Masked Sorcerer compra uma carta quando causa dano de batalha', () => {
  const game = fixture();
  game.players[11].hand = [];
  game.players[11].deck = [monster(71009, 'Topo de teste', { ownerId: 11, instanceId: 'sorcerer-top' })];
  game.players[11].field.monsters[0] = monster(10189126, 'Masked Sorcerer', { ownerId: 11, instanceId: 'masked-sorcerer', atk: 900 });
  setPhaseBattle(game, 11);
  const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.ok(game.players[11].hand.some(card => card.instanceId === 'sorcerer-top'));
  assert.equal(game.players[11].deck.length, 0);
});

test('MRD: The Bistro Butcher faz o oponente comprar duas cartas após dano de batalha', () => {
  const game = fixture();
  game.players[22].hand = [];
  game.players[22].deck = [monster(71010, 'Topo rival A', { ownerId: 22, instanceId: 'bistro-top-a' }), monster(71011, 'Topo rival B', { ownerId: 22, instanceId: 'bistro-top-b' })];
  game.players[11].field.monsters[0] = monster(7595020, 'The Bistro Butcher', { ownerId: 11, instanceId: 'bistro-butcher', atk: 1800 });
  setPhaseBattle(game, 11);
  const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[22].hand.length, 2);
  assert.equal(game.players[22].deck.length, 0);
});

test('MRD: Cannon Soldier pode tributar repetidamente monstros aliados para causar 500 de dano', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(11384280, 'Cannon Soldier', { ownerId: 11, instanceId: 'cannon-soldier', atk: 1400 });
  game.players[11].field.monsters[1] = monster(71012, 'Tributo A', { ownerId: 11, instanceId: 'cannon-tribute-a' });
  const before = game.players[22].lifePoints;
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'cannon_soldier');
  assert.equal(choosePendingTarget(game, 11, 'cannon-tribute-a').ok, true);
  assert.equal(game.players[22].lifePoints, before - 500);
  assert.equal(game.players[11].field.monsters[1], null);
  game.players[11].field.monsters[1] = monster(71013, 'Tributo B', { ownerId: 11, instanceId: 'cannon-tribute-b' });
  const second = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(second.ok, true, second.reason);
  assert.equal(choosePendingTarget(game, 11, 'cannon-tribute-b').ok, true);
  assert.equal(game.players[22].lifePoints, before - 1000);
});

test('MRD: Block Attack muda para Defesa um monstro rival em Ataque', () => {
  const game = fixture();
  game.players[11].hand = [spell(25880422, 'Block Attack', { ownerId: 11, instanceId: 'block-attack' })];
  game.players[22].field.monsters[0] = monster(71014, 'Monstro em Ataque', { ownerId: 22, instanceId: 'block-target', position: 'attack' });
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'block_attack');
  assert.equal(choosePendingTarget(game, 11, 'block-target').ok, true);
  assert.equal(game.players[22].field.monsters[0].position, 'defense');
});

test('MRD: Share the Pain deixa cada duelista escolher e tributar seu próprio monstro', () => {
  const game = fixture();
  game.players[11].hand = [spell(56830749, 'Share the Pain', { ownerId: 11, instanceId: 'share-pain' })];
  game.players[11].field.monsters[0] = monster(71015, 'Tributo de Alice', { ownerId: 11, instanceId: 'share-own' });
  game.players[22].field.monsters[0] = monster(71016, 'Tributo de Bruno', { ownerId: 22, instanceId: 'share-rival' });
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.type, 'share_the_pain_own_tribute');
  assert.equal(choosePendingTarget(game, 11, 'share-own').ok, true);
  assert.equal(game.pendingChoice?.type, 'share_the_pain_rival_tribute');
  const rivalChoice = game.pendingChoice.candidates.find(candidate => candidate.card.instanceId === 'share-rival');
  assert.ok(rivalChoice);
  const response = applyAction(game, 22, { type: 'RESOLVE_PENDING_CHOICE', choiceId: rivalChoice.choiceId });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[11].field.monsters[0], null);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'share-own'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'share-rival'));
});

test('MRD: Soul Release baneia as cartas selecionadas em ambos os Cemitérios', () => {
  const game = fixture();
  game.players[11].hand = [spell(5758500, 'Soul Release', { ownerId: 11, instanceId: 'soul-release' })];
  game.players[11].graveyard = [
    monster(71017, 'Monstro A', { ownerId: 11, instanceId: 'soul-own-a' }),
    monster(71018, 'Monstro B', { ownerId: 11, instanceId: 'soul-own-b' }),
    spell(71024, 'Magia no Cemitério', { ownerId: 11, instanceId: 'soul-spell' })
  ];
  game.players[22].graveyard = [monster(71019, 'Monstro rival', { ownerId: 22, instanceId: 'soul-rival' })];
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'soul_release');
  assert.equal(chooseMultiplePendingTargets(game, 11, ['soul-own-b', 'soul-rival', 'soul-spell']).ok, true);
  assert.ok(!game.players[11].graveyard.some(card => ['soul-own-b', 'soul-spell'].includes(card.instanceId)));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'soul-own-a'));
  assert.ok(game.players[11].banished.some(card => card.instanceId === 'soul-own-b'));
  assert.ok(game.players[11].banished.some(card => card.instanceId === 'soul-spell'));
  assert.ok(game.players[22].banished.some(card => card.instanceId === 'soul-rival'));
});

test('MRD: The Cheerful Coffin permite descartar até três monstros escolhidos da mão', () => {
  const game = fixture();
  game.players[11].hand = [
    spell(41142615, 'The Cheerful Coffin', { ownerId: 11, instanceId: 'cheerful-coffin' }),
    monster(71020, 'Monstro para descartar A', { ownerId: 11, instanceId: 'coffin-a' }),
    monster(71021, 'Monstro para descartar B', { ownerId: 11, instanceId: 'coffin-b' })
  ];
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'the_cheerful_coffin');
  assert.equal(chooseMultiplePendingTargets(game, 11, ['coffin-a', 'coffin-b']).ok, true);
  assert.equal(game.players[11].hand.length, 0);
  assert.equal(game.players[11].graveyard.length, 3, 'inclui os dois monstros descartados e a Magia resolvida');
  assert.deepEqual(new Set(game.players[11].graveyard.map(card => card.instanceId)), new Set(['coffin-a', 'coffin-b', 'cheerful-coffin']));
});

test("MRD: Robbin' Goblin faz o oponente descartar após o dano de batalha de um monstro aliado", () => {
  const game = fixture();
  game.players[11].hand = [];
  game.players[22].hand = [spell(71022, 'Carta descartável', { ownerId: 22, instanceId: 'robbin-discard' })];
  game.players[11].field.monsters[0] = monster(71023, 'Monstro atacante', { ownerId: 11, instanceId: 'robbin-attacker', atk: 1000 });
  game.players[11].field.spells[0] = trap(88279736, "Robbin' Goblin", { ownerId: 11, instanceId: 'robbin-goblin', faceDown: false, activated: true, continuous: true });
  setPhaseBattle(game, 11);
  const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(attacked.ok, true, attacked.reason);
  assert.equal(game.players[22].hand.length, 0);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'robbin-discard'));
});

test('MRD: as cinco famílias de monstros que atacam diretamente ignoram monstros rivais', () => {
  for (const [id, name] of [[69669405, 'Mystic Lamp'], [12472242, 'Leghul'], [58861941, 'Ooguchi'], [32809211, 'Jinzo #7'], [21347810, 'Rainbow Flower']]) {
    const game = fixture();
    game.players[11].field.monsters[0] = monster(id, name, { ownerId: 11, instanceId: `direct-${name}`, atk: 500 });
    game.players[22].field.monsters[0] = monster(71024, 'Bloqueador rival', { ownerId: 22, instanceId: `blocker-${name}`, atk: 2000 });
    const before = game.players[22].lifePoints;
    setPhaseBattle(game, 11);
    const attacked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
    assert.equal(attacked.ok, true, `${name}: ${attacked.reason}`);
    assert.equal(game.players[22].lifePoints, before - 500, `${name} deve conseguir atacar diretamente`);
    assert.ok(game.players[22].field.monsters[0], `${name} não deve destruir o bloqueador pelo efeito de ataque direto`);
  }
});

test("MRD: Hoshiningen, Star Boy, Little Chimera, Milus Radiant, Bladefly e Witch's Apprentice aplicam bônus por atributo", () => {
  const cases = [
    ['Hoshiningen', 'LIGHT', 'DARK'], ['Star Boy', 'WATER', 'FIRE'], ['Little Chimera', 'FIRE', 'WATER'],
    ['Milus Radiant', 'EARTH', 'WIND'], ['Bladefly', 'WIND', 'EARTH'], ["Witch's Apprentice", 'DARK', 'LIGHT']
  ];
  for (const [name, boosted, penalized] of cases) {
    const game = fixture();
    game.players[11].field.monsters[4] = monster(71025, name, { ownerId: 11, instanceId: `aura-${name}`, atk: 700, def: 600 });
    game.players[11].field.monsters[0] = monster(71026, 'Monstro beneficiado', { ownerId: 11, instanceId: `boost-${name}`, atk: 1000, def: 800, attribute: boosted });
    game.players[22].field.monsters[0] = monster(71027, 'Monstro penalizado', { ownerId: 22, instanceId: `penalty-${name}`, atk: 1000, def: 800, attribute: penalized });
    const own = viewFor(game, 11).players[11].field.monsters[0];
    const rival = viewFor(game, 11).players[22].field.monsters[0];
    assert.deepEqual([own.atk, own.def], [1500, 1300], `${name}: bônus de +500 ATK/DEF`);
    assert.deepEqual([rival.atk, rival.def], [600, 400], `${name}: penalidade de -400 ATK/DEF`);
  }
});

test('MRD: Muka Muka ganha 300 ATK/DEF por carta na mão e Shadow Ghoul ganha 100 ATK por monstro no Cemitério', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(98795934, 'Muka Muka', { ownerId: 11, instanceId: 'muka-muka', atk: 600, def: 300 });
  game.players[11].hand = [spell(71028, 'Carta de mão A'), spell(71029, 'Carta de mão B'), spell(71030, 'Carta de mão C')];
  game.players[11].field.monsters[1] = monster(95486406, 'Shadow Ghoul', { ownerId: 11, instanceId: 'shadow-ghoul', atk: 1600, def: 1300 });
  game.players[11].graveyard = [monster(71031, 'GY A'), monster(71032, 'GY B'), monster(71033, 'GY C')];
  const stats = viewFor(game, 11).players[11].field.monsters;
  assert.deepEqual([stats[0].atk, stats[0].def], [1500, 1200]);
  assert.deepEqual([stats[1].atk, stats[1].def], [1900, 1300]);
});

test('MRD: Lava Battleguard e Swamp Battleguard recebem +500 ATK quando o parceiro está face-up', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(20394040, 'Lava Battleguard', { ownerId: 11, instanceId: 'lava-battleguard', atk: 1550, def: 1800 });
  game.players[11].field.monsters[1] = monster(40410057, 'Swamp Battleguard', { ownerId: 11, instanceId: 'swamp-battleguard', atk: 1800, def: 1500 });
  const stats = viewFor(game, 11).players[11].field.monsters;
  assert.equal(stats[0].atk, 2050);
  assert.equal(stats[1].atk, 2300);
  game.players[11].field.monsters[1].faceDown = true;
  const alone = viewFor(game, 11).players[11].field.monsters[0];
  assert.equal(alone.atk, 1550, 'o bônus desaparece quando o parceiro fica virado para baixo');
});

test('MRD: Sword of Deep-Seated equipa qualquer monstro e volta ao topo do Deck quando enviada ao Cemitério', () => {
  const game = fixture();
  game.players[11].hand = [spell(8955803, 'Sword of Deep-Seated', { ownerId: 11, instanceId: 'sword-deep-seated' })];
  game.players[11].field.monsters[0] = monster(71034, 'Monstro de qualquer Raça', { ownerId: 11, instanceId: 'sword-target', atk: 1000, def: 800, race: 'Warrior' });
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'sword_of_deep_seated');
  assert.equal(choosePendingTarget(game, 11, 'sword-target').ok, true);
  const equipped = viewFor(game, 11).players[11].field.monsters[0];
  assert.deepEqual([equipped.atk, equipped.def], [1500, 1300]);
  game.players[11].hand = [spell(19613556, 'Heavy Storm', { ownerId: 11, instanceId: 'heavy-for-sword' })];
  const storm = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(storm.ok, true, storm.reason);
  assert.equal(game.players[11].field.spells[0], null);
  assert.equal(game.players[11].deck.at(-1)?.instanceId, 'sword-deep-seated');
  assert.ok(!game.players[11].graveyard.some(card => card.instanceId === 'sword-deep-seated'));
});


test('MRD: Crass Clown devolve um monstro rival à mão quando muda de Defesa para Ataque', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(93889755, 'Crass Clown', { ownerId: 11, instanceId: 'crass-clown', position: 'defense', faceDown: false, positionChangedThisTurn: false, summonedThisTurn: false });
  game.players[22].field.monsters[0] = monster(71001, 'Alvo para devolver', { ownerId: 22, instanceId: 'crass-target' });
  const changed = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'attack' });
  assert.equal(changed.ok, true, changed.reason);
  assert.equal(game.pendingChoice?.type, 'position_effect_target');
  assert.equal(game.pendingChoice?.effectKey, 'crass_clown');
  assert.equal(choosePendingTarget(game, 11, 'crass-target').ok, true);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.ok(game.players[22].hand.some(card => card.instanceId === 'crass-target'));
});

test('MRD: Dream Clown destrói um monstro rival quando muda de Ataque para Defesa', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(47683339, 'Dream Clown', { ownerId: 11, instanceId: 'dream-clown', position: 'attack', faceDown: false, positionChangedThisTurn: false, summonedThisTurn: false });
  game.players[22].field.monsters[0] = monster(71002, 'Alvo para destruir', { ownerId: 22, instanceId: 'dream-target' });
  const changed = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'defense' });
  assert.equal(changed.ok, true, changed.reason);
  assert.equal(game.pendingChoice?.effectKey, 'dream_clown');
  assert.equal(choosePendingTarget(game, 11, 'dream-target').ok, true);
  assert.equal(game.players[22].field.monsters[0], null);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'dream-target'));
});

test('MRD: Tainted Wisdom embaralha o Deck quando muda de Ataque para Defesa', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(28725004, 'Tainted Wisdom', { ownerId: 11, instanceId: 'tainted-wisdom', position: 'attack', faceDown: false, positionChangedThisTurn: false, summonedThisTurn: false });
  const deckBefore = game.players[11].deck.map(card => card.instanceId);
  const originalRandom = Math.random;
  Math.random = () => 0;
  try {
    const changed = applyAction(game, 11, { type: 'SET_POSITION', slot: 0, position: 'defense' });
    assert.equal(changed.ok, true, changed.reason);
    assert.deepEqual(game.pendingChoice, null);
    assert.notDeepEqual(game.players[11].deck.map(card => card.instanceId), deckBefore);
    assert.ok(game.log.some(item => /Tainted Wisdom: embaralhou o Deck/.test(item.message || '')));
  } finally {
    Math.random = originalRandom;
  }
});

test('MRD: The Little Swordsman of Aile tributa outro monstro e ganha 700 ATK', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(25109950, 'The Little Swordsman of Aile', { ownerId: 11, instanceId: 'little-swordsman', atk: 800, def: 1300, position: 'attack' });
  game.players[11].field.monsters[1] = monster(71003, 'Tributo do espadachim', { ownerId: 11, instanceId: 'swordsman-tribute', atk: 1400, def: 1000 });
  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'monster', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  assert.equal(game.pendingChoice?.effectKey, 'the_little_swordsman_of_aile');
  assert.equal(choosePendingTarget(game, 11, 'swordsman-tribute').ok, true);
  const current = viewFor(game, 11).players[11].field.monsters[0];
  assert.equal(current.atk, 1500);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'swordsman-tribute'));
});


test('MRD: Big Eye permite reorganizar cinco cartas do topo em ordem de compra escolhida', () => {
  const game = fixture();
  const topCards = [
    monster(88001, 'Topo A', { ownerId: 11, instanceId: 'big-eye-a' }),
    monster(88002, 'Topo B', { ownerId: 11, instanceId: 'big-eye-b' }),
    monster(88003, 'Topo C', { ownerId: 11, instanceId: 'big-eye-c' }),
    monster(88004, 'Topo D', { ownerId: 11, instanceId: 'big-eye-d' }),
    monster(88005, 'Topo E', { ownerId: 11, instanceId: 'big-eye-e' })
  ];
  game.players[11].deck = [...topCards];
  game.players[11].field.monsters[0] = monster(897819, 'Big Eye', { ownerId: 11, instanceId: 'big-eye-source', faceDown: true, position: 'defense', type: 'Flip Effect Monster' });
  const flipped = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(flipped.ok, true, flipped.reason);
  assert.equal(game.pendingChoice?.filterKey, 'big_eye_order');
  assert.deepEqual(game.pendingChoice.candidates.map(item => item.card.instanceId), ['big-eye-e', 'big-eye-d', 'big-eye-c', 'big-eye-b', 'big-eye-a']);
  const order = ['big-eye-b', 'big-eye-d', 'big-eye-a', 'big-eye-e', 'big-eye-c'];
  const candidateIds = order.map(instanceId => game.pendingChoice.candidates.find(item => item.card.instanceId === instanceId).choiceId);
  const result = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: candidateIds });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.reordered, 5);
  for (const instanceId of order) assert.equal(game.players[11].deck.pop().instanceId, instanceId);
});

test('MRD: Yado Karu devolve a mão ao Deck, embaralha e compra a mesma quantidade após abrir janela de escolha', () => {
  const game = fixture();
  const oldHand = [monster(88101, 'Carta antiga 1', { ownerId: 11, instanceId: 'yado-old-1' }),
    spell(88102, 'Magia antiga 2', { ownerId: 11, instanceId: 'yado-old-2' })];
  game.players[11].hand = [...oldHand];
  game.players[11].deck = Array.from({ length: 8 }, (_, index) => monster(88200 + index, `Compra ${index}`, { ownerId: 11, instanceId: `yado-draw-${index}` }));
  game.players[11].field.monsters[0] = monster(571160, 'Yado Karu', { ownerId: 11, instanceId: 'yado-karu', faceDown: true, position: 'defense', type: 'Flip Effect Monster' });
  const originalRandom = Math.random;
  Math.random = () => 0.42;
  try {
    const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
    assert.equal(result.ok, true, result.reason);
    assert.equal(game.pendingChoice?.type, 'effect_multi_choice');
    assert.equal(game.pendingChoice?.effectKey, 'yado_karu');
    assert.equal(game.pendingChoice?.filterKey, 'yado_karu_return');
    assert.equal(game.pendingChoice?.candidates.length, 2);
    assert.equal(game.players[11].hand.length, 2, 'a mão só deve ser devolvida depois da confirmação no painel');
    const partial = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [game.pendingChoice.candidates[0].choiceId] });
    assert.equal(partial.ok, false, 'não deve ser possível devolver apenas parte da mão');
    assert.ok(game.pendingChoice, 'a janela deve continuar aberta até selecionar todas as cartas');
    const view = viewFor(game, 11);
    assert.equal(view.pendingChoice.filterKey, 'yado_karu_return', 'a interface precisa receber o tipo da escolha');
    const confirm = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: game.pendingChoice.candidates.map(candidate => candidate.choiceId) });
    assert.equal(confirm.ok, true, confirm.reason);
    assert.equal(confirm.returnedCount, 2);
    assert.equal(confirm.drawnCount, 2);
    assert.equal(game.players[11].hand.length, 2);
    assert.equal(game.players[11].deck.length, 8);
    const retained = [...game.players[11].hand, ...game.players[11].deck];
    for (const oldCard of oldHand) assert.ok(retained.some(card => card.instanceId === oldCard.instanceId), `${oldCard.name} deve permanecer no conjunto de cartas`);
    assert.match(game.log.map(entry => entry.message || '').join('\n'), /devolveu 2 carta\(s\).*comprou 2 carta\(s\)/);
  } finally {
    Math.random = originalRandom;
  }
});

test('MRD: Yado Karu sem cartas na mão não abre uma escolha impossível', () => {
  const game = fixture();
  game.players[11].hand = [];
  game.players[11].field.monsters[0] = monster(571160, 'Yado Karu', { ownerId: 11, instanceId: 'yado-karu-empty-hand', faceDown: true, position: 'defense', type: 'Flip Effect Monster' });
  const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.pendingChoice, null);
  assert.match(game.log.map(entry => entry.message || '').join('\n'), /não havia cartas na mão para devolver/);
});


test('MRD: Dragon Piper destrói Dragon Capture Jar face-up e muda Dragões face-up para Ataque', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(57000, 'Dragon Piper', { ownerId: 11, instanceId: 'dragon-piper-source', faceDown: true, position: 'defense', type: 'Flip Effect Monster', atk: 200, def: 1800, race: 'Pyro' });
  game.players[11].field.spells[0] = { id: 57001, name: 'Dragon Capture Jar', type: 'Trap Card', race: 'Continuous', instanceId: 'dragon-jar-1', ownerId: 11, faceDown: false, activated: true };
  game.players[22].field.spells[0] = { id: 57002, name: 'Dragon Capture Jar', type: 'Trap Card', race: 'Continuous', instanceId: 'dragon-jar-2', ownerId: 22, faceDown: false, activated: true };
  game.players[11].field.monsters[1] = monster(57003, 'Dragão aliado', { ownerId: 11, instanceId: 'dragon-own', race: 'Dragon', position: 'defense' });
  game.players[22].field.monsters[1] = monster(57004, 'Dragão rival', { ownerId: 22, instanceId: 'dragon-rival', race: 'Dragon', position: 'defense' });
  game.players[22].field.monsters[2] = monster(57005, 'Monstro não Dragão', { ownerId: 22, instanceId: 'not-dragon', race: 'Warrior', position: 'defense' });
  const result = applyAction(game, 11, { type: 'FLIP_SUMMON', slot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.players[11].field.spells[0], null);
  assert.equal(game.players[22].field.spells[0], null);
  assert.equal(game.players[11].field.monsters[1].position, 'attack');
  assert.equal(game.players[22].field.monsters[1].position, 'attack');
  assert.equal(game.players[22].field.monsters[2].position, 'defense');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'dragon-jar-2'));
});

test('MRD: The Unhappy Maiden encerra a Fase de Batalha quando destruída em batalha', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = monster(57010, 'Atacante de teste', { ownerId: 11, instanceId: 'unhappy-attacker', atk: 1800, def: 1000, position: 'attack' });
  game.players[22].field.monsters[0] = monster(57011, 'The Unhappy Maiden', { ownerId: 22, instanceId: 'unhappy-maiden', atk: 0, def: 100, position: 'attack' });
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(result.ok, true, result.reason);
  assert.equal(game.phase, 'MAIN2');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'unhappy-maiden'));
  assert.match(game.log.map(item => item.message || '').join('\n'), /Fase de Batalha terminou imediatamente/);
});

test('MRD: Germ Infection reduz 300 ATK durante a Fase de Apoio do monstro equipado, exceto se for Máquina', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(73001, 'Alvo não-Máquina', { ownerId: 11, instanceId: 'germ-warrior', atk: 1800, def: 1200, race: 'Warrior' });
  game.players[11].field.monsters[1] = monster(73002, 'Alvo Máquina', { ownerId: 11, instanceId: 'germ-machine', atk: 1800, def: 1200, race: 'Machine' });
  game.players[22].field.monsters[0] = monster(73005, 'Alvo rival não-Máquina', { ownerId: 22, instanceId: 'germ-rival-warrior', atk: 1800, def: 1200, race: 'Warrior' });
  game.players[11].hand = [
    spell(73003, 'Germ Infection', { ownerId: 11, instanceId: 'germ-equip-warrior' }),
    spell(73004, 'Germ Infection', { ownerId: 11, instanceId: 'germ-equip-machine' }),
    spell(73006, 'Germ Infection', { ownerId: 11, instanceId: 'germ-equip-rival' })
  ];

  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'germ_infection');
  assert.equal(choosePendingTarget(game, 11, 'germ-warrior').ok, true);
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'germ_infection');
  assert.equal(choosePendingTarget(game, 11, 'germ-machine').ok, true);
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'germ_infection');
  assert.equal(choosePendingTarget(game, 11, 'germ-rival-warrior').ok, true, 'Germ Infection também pode equipar um monstro rival');

  assert.equal(viewFor(game, 11).players[11].field.monsters[0].atk, 1800);
  assert.equal(viewFor(game, 11).players[11].field.monsters[1].atk, 1800);
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 1800);
  game.phase = 'END';
  assert.equal(applyAction(game, 11, { type: 'END_TURN' }).ok, true);
  assert.equal(viewFor(game, 22).players[22].field.monsters[0].atk, 1500, 'reduz na Fase de Apoio do controlador do monstro, mesmo que outro jogador controle o Equipamento');
  assert.equal(viewFor(game, 22).players[11].field.monsters[0].atk, 1800, 'não reduz na Fase de Apoio adversária');
  game.phase = 'END';
  assert.equal(applyAction(game, 22, { type: 'END_TURN' }).ok, true);
  assert.equal(game.activePlayerId, 11);
  assert.equal(viewFor(game, 11).players[11].field.monsters[0].atk, 1500, 'reduz 300 ATK no Standby do controlador do monstro');
  assert.equal(viewFor(game, 11).players[11].field.monsters[1].atk, 1800, 'monstros Máquina ignoram a redução');
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 1500, 'o monstro rival não sofre uma segunda redução no Standby de outro duelista');
});

test('MRD: Paralyzing Potion impede monstros não-Máquina equipados de atacar', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(73011, 'Guerreiro paralisado', { ownerId: 11, instanceId: 'potion-warrior', atk: 1800, def: 1200, race: 'Warrior' });
  game.players[11].hand = [spell(73012, 'Paralyzing Potion', { ownerId: 11, instanceId: 'potion-equip' })];
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'paralyzing_potion');
  assert.equal(choosePendingTarget(game, 11, 'potion-warrior').ok, true);
  game.phase = 'BATTLE';
  const blocked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /Paralyzing Potion/);

  const machineGame = fixture();
  machineGame.players[11].field.monsters[0] = monster(73013, 'Máquina equipada', { ownerId: 11, instanceId: 'potion-machine', atk: 1800, def: 1200, race: 'Machine' });
  machineGame.players[11].field.spells[0] = spell(73014, 'Paralyzing Potion', { ownerId: 11, instanceId: 'potion-machine-equip', faceDown: false, activated: true, continuous: true, equippedToInstanceId: 'potion-machine' });
  machineGame.phase = 'BATTLE';
  const allowed = applyAction(machineGame, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(allowed.ok, true, allowed.reason);
});

test('MRD: Ring of Magnetism restringe ataques ao monstro aliado equipado e reduz seus atributos', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(73021, 'Monstro magnético', { ownerId: 11, instanceId: 'ring-own-target', atk: 1800, def: 1400, race: 'Warrior' });
  game.players[11].field.monsters[1] = monster(73025, 'Outro monstro do defensor', { ownerId: 11, instanceId: 'ring-own-alternative', atk: 900, def: 900 });
  game.players[22].field.monsters[0] = monster(73022, 'Atacante rival', { ownerId: 22, instanceId: 'ring-attacker', atk: 1000, def: 1000 });
  game.players[11].hand = [spell(73024, 'Ring of Magnetism', { ownerId: 11, instanceId: 'ring-equip' })];

  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'ring_of_magnetism');
  assert.deepEqual(new Set(game.pendingChoice.candidates.map(candidate => candidate.card.instanceId)), new Set(['ring-own-target', 'ring-own-alternative']), 'Ring deve oferecer todos os monstros próprios e nenhum monstro rival');
  assert.equal(choosePendingTarget(game, 11, 'ring-own-target').ok, true);
  assert.deepEqual([viewFor(game, 11).players[11].field.monsters[0].atk, viewFor(game, 11).players[11].field.monsters[0].def], [1300, 900]);

  game.activePlayerId = 22;
  game.phase = 'BATTLE';
  const directAttack = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(directAttack.ok, false, 'Ring também impede ataques diretos enquanto o monstro equipado estiver no campo');
  assert.match(directAttack.reason, /Ring of Magnetism/);
  const wrongTarget = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 1 });
  assert.equal(wrongTarget.ok, false, 'não permite escolher outro monstro rival como alvo');
  assert.match(wrongTarget.reason, /Ring of Magnetism/);
  const requiredTarget = applyAction(game, 22, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(requiredTarget.ok, true, requiredTarget.reason);
});

test('MRD: Stim-Pack dá 700 ATK e reduz 200 ATK a cada Fase de Apoio do controlador da Magia', () => {
  const game = fixture();
  game.players[22].field.monsters[0] = monster(73031, 'Monstro estimulado', { ownerId: 22, instanceId: 'stim-target', atk: 1800, def: 1200 });
  game.players[11].hand = [spell(73032, 'Stim-Pack', { ownerId: 11, instanceId: 'stim-equip' })];
  assert.equal(applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }).ok, true);
  assert.equal(game.pendingChoice?.effectKey, 'stim_pack');
  assert.equal(choosePendingTarget(game, 11, 'stim-target').ok, true);
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 2500);

  const endTestTurn = playerId => {
    game.phase = 'END';
    const ended = applyAction(game, playerId, { type: 'END_TURN' });
    if (ended.handLimitDiscardRequired) {
      const candidate = game.pendingChoice.candidates[0];
      return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] });
    }
    return ended;
  };
  assert.equal(endTestTurn(11).ok, true);
  assert.equal(viewFor(game, 22).players[22].field.monsters[0].atk, 2500, 'não perde ATK na Fase de Apoio do controlador do monstro, pois a Magia pertence ao outro duelista');
  assert.equal(endTestTurn(22).ok, true);
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 2300, 'perde 200 ATK na Fase de Apoio do controlador da Magia');
  assert.equal(endTestTurn(11).ok, true);
  assert.equal(endTestTurn(22).ok, true);
  assert.equal(viewFor(game, 11).players[22].field.monsters[0].atk, 2100, 'a perda de ATK acumula nas Fases de Apoio do controlador da Magia');
});

test('MRD: Solemn Judgment fica liberada no manifesto após a validação comportamental de sua família', () => {
  const card = { id: 41420027, name: 'Solemn Judgment', card_type: 'Trap Card', first_tcg_date: '2002-06-26' };
  assert.equal(hasValidatedEffect(card), true);
  assert.equal(isApprovedGameCard(card), true);
});
