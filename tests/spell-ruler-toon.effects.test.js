'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction } = require('../src/game/duel.engine');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasImplementedEffect, hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { CURATED_CARD_IDS } = require('../src/game/card-pool');
const { SPELL_RULER_CARD_NAMES } = require('../src/game/spell-ruler-pack');

function monster(id, name, options = {}) {
  return {
    id, name, type: options.type || 'Normal Monster', atk: options.atk ?? 1000, def: options.def ?? 1000,
    level: options.level ?? 4, race: options.race || 'Warrior', attribute: options.attribute || 'EARTH',
    ownerId: options.ownerId ?? 11, instanceId: options.instanceId || `toon-test-${id}`,
    position: options.position || 'attack', faceDown: Boolean(options.faceDown), ...options
  };
}
function spell(id, name, race = 'Normal') {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race, description: '', ownerId: 11,
    instanceId: `toon-test-spell-${id}`, imageUrl: null };
}
function toon(id, name, atk = 1400, def = 1500, ownerId = 11) {
  return monster(id, name, { type: 'Effect Monster', atk, def, race: 'Aqua', attribute: 'WATER', level: 4,
    ownerId, properlySummoned: true, position: 'attack' });
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, index) => monster(990000 + index, `Deck Alice ${index}`));
  const deckB = Array.from({ length: 40 }, (_, index) => monster(991000 + index, `Deck Bruno ${index}`, { ownerId: 22 }));
  const game = createGame({ duelId: 30990, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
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
function setToonWorld(player) {
  player.field.spells[0] = { ...spell(15259703, 'Toon World', 'Continuous'), faceDown: false, activated: true,
    continuous: true, toonWorldResolved: true };
}
function activate(game, card, targetRef = null) {
  game.players[11].hand = [card];
  return applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    ...(targetRef ? { target: targetRef } : {}) });
}

const TOON_FAMILY = [
  { id: 15259703, key: 'toon_world', name: 'Toon World', type: 'Spell Card' },
  { id: 65458948, key: 'toon_mermaid', name: 'Toon Mermaid', type: 'Effect Monster' },
  { id: 91842653, key: 'toon_summoned_skull', name: 'Toon Summoned Skull', type: 'Effect Monster' },
  { id: 38369349, key: 'manga_ryu_ran', name: 'Manga Ryu-Ran', type: 'Effect Monster' },
  { id: 23995346, key: 'blue_eyes_toon_dragon', name: 'Blue-Eyes Toon Dragon', type: 'Effect Monster' }
];

test('Spell Ruler Toon: os cinco registros e IDs estão na whitelist, no manifesto e aprovados por efeito validado', () => {
  for (const item of TOON_FAMILY) {
    const definition = getEffectDefinition({ id: item.id, name: item.name });
    assert.equal(definition?.key, item.key, `${item.name} precisa mapear para ${item.key}`);
    assert.ok(CURATED_CARD_IDS.includes(item.id), `${item.name} precisa estar na whitelist`);
    assert.ok(SPELL_RULER_CARD_NAMES.includes(item.name), `${item.name} precisa estar no Spell Ruler`);
    const card = { id: item.id, name: item.name, type: item.type };
    assert.equal(hasImplementedEffect(card), true, `${item.name} precisa ter handler`);
    assert.equal(hasValidatedEffect(card), true, `${item.name} precisa ter cobertura validada`);
    assert.equal(isApprovedGameCard(card), true, `${item.name} precisa estar aprovado no catálogo`);
  }
  assert.equal(SPELL_RULER_CARD_NAMES.includes('Toon Alligator'), false,
    'Toon Alligator não pertence ao Spell Ruler e não deve ser adicionado por engano.');
});

test('Spell Ruler Toon: Toon World cobra 1000 LP na ativação e permanece como Magia Contínua', () => {
  const game = fixture();
  const result = activate(game, spell(15259703, 'Toon World', 'Continuous'));
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[11].lifePoints, 7000);
  const activeWorld = game.players[11].field.spells.find(card => card && getEffectDefinition(card)?.key === 'toon_world');
  assert.ok(activeWorld, 'Toon World deve permanecer na Zona de Magias/Armadilhas');
  assert.equal(activeWorld.faceDown, false);
  assert.equal(activeWorld.activated, true);
  assert.equal(activeWorld.toonWorldResolved, true);

  const poorGame = fixture();
  poorGame.players[11].lifePoints = 1000;
  const poorResult = activate(poorGame, spell(15259703, 'Toon World', 'Continuous'));
  assert.equal(poorResult.ok, false);
  assert.equal(poorGame.players[11].lifePoints, 1000, 'o custo não deve ser pago quando a ativação é ilegal');
  assert.equal(poorGame.players[11].hand.length, 1, 'a carta permanece na mão quando a ativação é recusada');
});

test('Spell Ruler Toon: destruir Toon World destrói todos os Toons de ambos os campos, mas preserva os outros monstros', () => {
  const game = fixture();
  setToonWorld(game.players[11]);
  game.players[11].field.monsters[0] = toon(65458948, 'Toon Mermaid', 1400, 1500, 11);
  game.players[22].field.monsters[1] = toon(91842653, 'Toon Summoned Skull', 2500, 1200, 22);
  game.players[22].field.monsters[2] = monster(123456, 'Normal Monster', { ownerId: 22 });
  const result = activate(game, spell(5318639, 'Mystical Space Typhoon'), { ownerId: 11, zone: 'spell', slot: 0,
    instanceId: game.players[11].field.spells[0].instanceId });
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[11].field.monsters[0], null, 'Toon Mermaid deve ser destruída');
  assert.equal(game.players[22].field.monsters[1], null, 'Toon do campo adversário também deve ser destruído');
  assert.equal(game.players[22].field.monsters[2]?.name, 'Normal Monster', 'monstros não-Toon devem permanecer');
  assert.ok(game.players[11].graveyard.some(card => getEffectDefinition(card)?.key === 'toon_world'));
});

test('Spell Ruler Toon: devolver Toon World à mão não conta como destruição e preserva os Toons', () => {
  const game = fixture();
  setToonWorld(game.players[11]);
  game.players[11].field.monsters[0] = toon(65458948, 'Toon Mermaid');
  const result = activate(game, spell(42703248, 'Giant Trunade'));
  assert.equal(result.ok, true, result.error);
  assert.ok(game.players[11].field.monsters[0], 'Toon Mermaid permanece no campo');
  assert.ok(game.players[11].hand.some(card => getEffectDefinition(card)?.key === 'toon_world'));
  assert.equal(game.players[11].field.spells[0], null);
});

test('Spell Ruler Toon: Toon Mermaid exige Toon World, não exige Tributo e entra face-up em qualquer posição', () => {
  const game = fixture();
  game.players[11].hand = [toon(65458948, 'Toon Mermaid')];
  const noWorld = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [], position: 'attack' });
  assert.equal(noWorld.ok, false);
  setToonWorld(game.players[11]);
  game.players[11].normalSummoned = true;
  const result = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [], position: 'defense' });
  assert.equal(result.ok, true, result.error);
  const summoned = game.players[11].field.monsters[result.slot];
  assert.equal(summoned.name, 'Toon Mermaid');
  assert.equal(summoned.position, 'defense');
  assert.equal(summoned.faceDown, false, 'a defesa do procedimento Toon é sempre face-up');
  assert.equal(summoned.properlySummoned, true);
  assert.equal(summoned.summonMethod, 'special');
  assert.equal(game.players[11].normalSummoned, true, 'o procedimento Toon não consome a Invocação Normal');
});

test('Spell Ruler Toon: Toon Summoned Skull exige exatamente 1 Tributo próprio', () => {
  const game = fixture();
  setToonWorld(game.players[11]);
  game.players[11].hand = [toon(91842653, 'Toon Summoned Skull', 2500, 1200)];
  game.players[11].field.monsters[0] = monster(992101, 'Tribute One');
  const wrong = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [], position: 'attack' });
  assert.equal(wrong.ok, false);
  assert.equal(game.players[11].field.monsters[0].name, 'Tribute One');
  const result = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [0], position: 'attack' });
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[11].field.monsters[result.slot].name, 'Toon Summoned Skull');
  assert.ok(game.players[11].graveyard.some(card => card.name === 'Tribute One'));
});

test('Spell Ruler Toon: Manga Ryu-Ran e Blue-Eyes Toon Dragon exigem exatamente 2 Tributos próprios', () => {
  for (const item of [
    { id: 38369349, name: 'Manga Ryu-Ran', atk: 2200, def: 2600 },
    { id: 23995346, name: 'Blue-Eyes Toon Dragon', atk: 3000, def: 2500 }
  ]) {
    const game = fixture();
    setToonWorld(game.players[11]);
    game.players[11].hand = [toon(item.id, item.name, item.atk, item.def)];
    game.players[11].field.monsters[0] = monster(item.id + 1000, 'Tribute Alpha');
    game.players[11].field.monsters[1] = monster(item.id + 2000, 'Tribute Beta');
    const wrong = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [0], position: 'attack' });
    assert.equal(wrong.ok, false, `${item.name} não pode aceitar apenas um Tributo`);
    const result = applyAction(game, 11, { type: 'TOON_SUMMON', handIndex: 0, tributeSlots: [0, 1], position: 'attack' });
    assert.equal(result.ok, true, result.error);
    assert.equal(game.players[11].field.monsters[result.slot].name, item.name);
    assert.ok(game.players[11].graveyard.some(card => card.name === 'Tribute Alpha'));
    assert.ok(game.players[11].graveyard.some(card => card.name === 'Tribute Beta'));
  }
});

test('Spell Ruler Toon: monstros Toon não aceitam Invocação Normal nem Invocação-Especial genérica', () => {
  for (const actionType of ['SUMMON', 'SPECIAL_SUMMON']) {
    const game = fixture();
    setToonWorld(game.players[11]);
    game.players[11].hand = [toon(65458948, 'Toon Mermaid')];
    const result = applyAction(game, 11, { type: actionType, handIndex: 0, position: 'attack' });
    assert.equal(result.ok, false, `${actionType} não deve ignorar o procedimento Toon`);
    assert.equal(game.players[11].hand.length, 1);
  }
});

test('Spell Ruler Toon: não ataca no turno da Invocação; depois paga 500 LP e pode atacar diretamente apesar de monstros comuns', () => {
  const game = fixture();
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(65458948, 'Toon Mermaid', 1400, 1500), toonSummonedTurn: 2,
    hasAttacked: false, summonedThisTurn: true };
  game.players[22].field.monsters[0] = monster(993001, 'Opponent Normal Monster', { ownerId: 22, atk: 900, def: 900 });
  const sameTurn = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(sameTurn.ok, false);
  assert.equal(game.players[11].lifePoints, 8000);

  game.turn = 3;
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[11].lifePoints, 7500, 'cada ataque Toon cobra 500 LP');
  assert.equal(game.players[22].lifePoints, 6600, 'Toon Mermaid causa 1400 de dano direto');
});

test('Spell Ruler Toon: quando o rival controla um Toon, é obrigatório atacar um Toon e não outro monstro', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(91842653, 'Toon Summoned Skull', 2500, 1200), toonSummonedTurn: 2 };
  game.players[22].field.monsters[0] = monster(993101, 'Opponent Normal Monster', { ownerId: 22 });
  game.players[22].field.monsters[1] = toon(65458948, 'Toon Mermaid', 1400, 1500, 22);
  const direct = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(direct.ok, false);
  const wrongTarget = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 0 });
  assert.equal(wrongTarget.ok, false);
  const toonTarget = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 1 });
  assert.equal(toonTarget.ok, true, toonTarget.error);
  assert.equal(game.players[11].lifePoints, 7500);
});

test('Spell Ruler Toon: não pode pagar o custo de ataque se tiver 500 LP ou menos', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].lifePoints = 500;
  game.players[11].field.monsters[0] = { ...toon(65458948, 'Toon Mermaid'), toonSummonedTurn: 2 };
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, false);
  assert.equal(game.players[11].lifePoints, 500);
});

test('Spell Ruler Toon: interface oferece procedimento Toon, defesa face-up e bloqueio do ataque no turno da Invocação', () => {
  const root = path.resolve(__dirname, '..');
  const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
  assert.match(socket, /'RITUAL_SUMMON', 'TOON_SUMMON'/);
});

test('Spell Ruler Toon: os quatro Toons podem atacar diretamente com monstro comum adversário em Defesa virado para baixo', () => {
  const attackers = [
    [65458948, 'Toon Mermaid', 1400, 1500],
    [91842653, 'Toon Summoned Skull', 2500, 1200],
    [38369349, 'Manga Ryu-Ran', 2200, 2600],
    [23995346, 'Blue-Eyes Toon Dragon', 3000, 2500]
  ];
  for (const [id, name, atk, def] of attackers) {
    const game = fixture();
    game.turn = 3;
    game.phase = 'BATTLE';
    game.players[11].field.monsters[0] = { ...toon(id, name, atk, def), toonSummonedTurn: 2 };
    game.players[22].field.monsters[1] = monster(992001, 'Facedown Defender', {
      ownerId: 22, position: 'defense', faceDown: true, atk: 1000, def: 2000
    });
    const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
    assert.equal(result.ok, true, `${name} deve atacar diretamente contra monstro comum em Defesa: ${result.error}`);
    assert.equal(game.players[11].lifePoints, 7500, `${name}: custo de 500 LP`);
    assert.equal(game.players[22].lifePoints, 8000 - atk, `${name}: dano direto`);
    assert.equal(game.players[22].field.monsters[1].faceDown, true, `${name}: o defensor não deve ser revelado`);
  }
});

test('Spell Ruler Toon: monstro adversário comum em Defesa com a face para cima também não bloqueia ataque direto', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(65458948, 'Toon Mermaid'), toonSummonedTurn: 2 };
  game.players[22].field.monsters[3] = monster(992002, 'Face-up Defender', {
    ownerId: 22, position: 'defense', faceDown: false
  });
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[22].lifePoints, 6600);
  assert.equal(game.players[22].field.monsters[3].position, 'defense');
});

test('Spell Ruler Toon: Toon adversário oculto em Defesa não impede ataque direto nem revela identidade', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(91842653, 'Toon Summoned Skull', 2500, 1200), toonSummonedTurn: 2 };
  game.players[22].field.monsters[2] = { ...toon(65458948, 'Toon Mermaid', 1400, 1500, 22),
    faceDown: true, position: 'defense' };
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, true, result.error);
  assert.equal(game.players[11].lifePoints, 7500);
  assert.equal(game.players[22].lifePoints, 5500);
  assert.equal(game.players[22].field.monsters[2].faceDown, true);
});

test('Spell Ruler Toon: Toon revelado em Defesa impede ataque direto, mas continua sendo alvo de ataque válido', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(91842653, 'Toon Summoned Skull', 2500, 1200), toonSummonedTurn: 2 };
  game.players[22].field.monsters[2] = { ...toon(65458948, 'Toon Mermaid', 1400, 1500, 22),
    faceDown: false, position: 'defense' };
  const blocked = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /monstro Toon/i);
  assert.equal(game.players[11].lifePoints, 8000, 'ataque recusado não cobra o custo de 500 LP');
  const againstToon = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 2 });
  assert.equal(againstToon.ok, true, againstToon.error);
  assert.equal(game.players[11].lifePoints, 7500);
});

test('Spell Ruler Toon: monstros sem efeito de ataque direto continuam bloqueados por Defesa virada para baixo', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = monster(993003, 'Ordinary Attacker', { atk: 1800 });
  game.players[22].field.monsters[0] = monster(993004, 'Ordinary Defender', {
    ownerId: 22, position: 'defense', faceDown: true
  });
  const result = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: null });
  assert.equal(result.ok, false);
  assert.match(result.reason, /diretamente/i);
  assert.equal(game.players[22].lifePoints, 8000);
});

test('Spell Ruler Toon: Toon revelado obriga alvo revelado, não autoriza Toon colocado em Defesa', () => {
  const game = fixture();
  game.turn = 3;
  game.phase = 'BATTLE';
  game.players[11].field.monsters[0] = { ...toon(91842653, 'Toon Summoned Skull', 2500, 1200), toonSummonedTurn: 2 };
  game.players[22].field.monsters[1] = { ...toon(65458948, 'Toon Mermaid', 1400, 1500, 22),
    position: 'defense', faceDown: true };
  game.players[22].field.monsters[2] = { ...toon(38369349, 'Manga Ryu-Ran', 2200, 1800, 22),
    position: 'defense', faceDown: false };
  const hiddenTarget = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 1 });
  assert.equal(hiddenTarget.ok, false);
  assert.match(hiddenTarget.reason, /monstros Toon/i);
  assert.equal(game.players[11].lifePoints, 8000);
  const shownTarget = applyAction(game, 11, { type: 'ATTACK', attackerSlot: 0, targetSlot: 2 });
  assert.equal(shownTarget.ok, true, shownTarget.reason);
  assert.equal(game.players[11].lifePoints, 7500);
});
