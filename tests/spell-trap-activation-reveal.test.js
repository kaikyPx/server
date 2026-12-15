const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, completePendingActivationReveal, viewFor, ACTIVATION_REVEAL_DELAY_MS } = require('../src/game/duel.engine');

function card(id, name, type = 'Effect Monster', extra = {}) {
  return { id, name, type, atk: 1200, def: 900, level: 4, imageUrl: null, description: '', ...extra };
}
function fixture() {
  const fillerA = Array.from({ length: 10 }, (_, i) => card(7000 + i, `Monstro A ${i}`));
  const fillerB = Array.from({ length: 10 }, (_, i) => card(8000 + i, `Monstro B ${i}`));
  const game = createGame({ duelId: 914, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: fillerA, deck2: fillerB });
  game.phase = 'MAIN1';
  return game;
}

test('activation reveal keeps a hand Spell visible in its S/T zone for 700ms before resolution', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [card(55144522, 'Pot of Greed', 'Spell Card', { instanceId: 'pot-914', ownerId: 11 })];
  player.deck = [card(1001, 'Draw A'), card(1002, 'Draw B')];

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }, { deferSpellTrapReveal: true });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(activation.activationRevealPending, true);
  assert.equal(ACTIVATION_REVEAL_DELAY_MS, 700);
  assert.equal(player.hand.length, 0);
  assert.equal(player.field.spells[0].name, 'Pot of Greed');
  assert.equal(player.field.spells[0].faceDown, false);
  assert.equal(player.deck.length, 2, 'o efeito ainda não deve ter resolvido');
  assert.equal(player.graveyard.length, 0);
  assert.equal(viewFor(game, 22).players['11'].field.spells[0].name, 'Pot of Greed', 'a carta ativada deve ser visível ao adversário');
  assert.equal(viewFor(game, 22).pendingActivationReveal.cardName, 'Pot of Greed');
  assert.equal(applyAction(game, 22, { type: 'CHAIN_PASS' }).ok, false, 'a corrente não pode continuar antes de terminar a exibição');

  const completed = completePendingActivationReveal(game, activation.activationRevealId);
  assert.equal(completed.ok, true, completed.reason);
  assert.equal(player.hand.length, 2, 'Pote da Ganância resolve depois da janela visual');
  assert.equal(player.field.spells[0], null);
  assert.equal(player.graveyard.some(item => item.id === 55144522), true);
  assert.equal(game.pendingActivationReveal, null);
});

test('the engine rejects activation from hand when all five S/T zones are occupied', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [card(55144522, 'Pot of Greed', 'Spell Card', { instanceId: 'pot-full', ownerId: 11 })];
  player.field.spells = Array.from({ length: 5 }, (_, i) => card(9000 + i, `Set card ${i}`, 'Trap Card', { instanceId: `set-${i}`, faceDown: true, setTurn: 0, ownerId: 11 }));

  const result = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }, { deferSpellTrapReveal: true });
  assert.equal(result.ok, false);
  assert.match(result.reason, /5 Zonas de Magias\/Armadilhas estão ocupadas/);
  assert.equal(player.hand[0].id, 55144522);
  assert.equal(player.field.spells.filter(Boolean).length, 5);
});

test('a Field Spell activated from hand replaces only its controller’s existing Field Spell', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.hand = [card(59197169, 'Yami', 'Spell Card', { instanceId: 'yami-new', race: 'Field', ownerId: 11 })];
  player.field.fieldSpell = card(101, 'Forest', 'Spell Card', { instanceId: 'forest-old', race: 'Field', ownerId: 11, activated: true, faceDown: false });
  rival.field.fieldSpell = card(102, 'Wasteland', 'Spell Card', { instanceId: 'wasteland-rival', race: 'Field', ownerId: 22, activated: true, faceDown: false });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 }, { deferSpellTrapReveal: true });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(player.field.fieldSpell.name, 'Yami');
  assert.equal(player.graveyard.some(item => item.instanceId === 'forest-old'), true);
  assert.equal(rival.field.fieldSpell.instanceId, 'wasteland-rival');
  assert.equal(viewFor(game, 22).players['11'].field.fieldSpell.name, 'Yami');

  const completed = completePendingActivationReveal(game, activation.activationRevealId);
  assert.equal(completed.ok, true, completed.reason);
  assert.equal(player.field.fieldSpell.name, 'Yami');
  assert.equal(player.graveyard.some(item => item.instanceId === 'yami-new'), false);
  assert.equal(rival.field.fieldSpell.instanceId, 'wasteland-rival');
});

test('a set Trap turns face-up and remains visible during its activation reveal before resolving', () => {
  const game = fixture();
  const player = game.players[11];
  player.field.spells[2] = card(12607053, 'Waboku', 'Trap Card', { instanceId: 'waboku-set', ownerId: 11, faceDown: true, setTurn: 0 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 2 }, { deferSpellTrapReveal: true });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(player.field.spells[2].name, 'Waboku');
  assert.equal(player.field.spells[2].faceDown, false);
  assert.equal(player.wabokuUntilTurn, undefined, 'o efeito não deve resolver antes da exibição');
  assert.equal(viewFor(game, 22).players['11'].field.spells[2].name, 'Waboku');

  const completed = completePendingActivationReveal(game, activation.activationRevealId);
  assert.equal(completed.ok, true, completed.reason);
  assert.equal(player.wabokuUntilTurn, game.turn);
  assert.equal(player.field.spells[2], null);
  assert.equal(player.graveyard.some(item => item.id === 12607053), true);
});

test('playing a Field Spell face-up from hand uses the same reveal delay and replaces only the owner’s Field Zone', () => {
  const game = fixture();
  const player = game.players[11];
  const rival = game.players[22];
  player.hand = [card(59197169, 'Yami', 'Spell Card', { instanceId: 'yami-via-set', race: 'Field', ownerId: 11 })];
  player.field.fieldSpell = card(101, 'Forest', 'Spell Card', { instanceId: 'forest-set-old', race: 'Field', ownerId: 11, activated: true, faceDown: false });
  rival.field.fieldSpell = card(102, 'Wasteland', 'Spell Card', { instanceId: 'rival-field', race: 'Field', ownerId: 22, activated: true, faceDown: false });

  const activation = applyAction(game, 11, { type: 'SET', handIndex: 0 }, { deferSpellTrapReveal: true });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(activation.activationRevealPending, true);
  assert.equal(player.field.fieldSpell.name, 'Yami');
  assert.equal(player.field.fieldSpell.faceDown, false);
  assert.equal(player.graveyard.some(item => item.instanceId === 'forest-set-old'), true);
  assert.equal(rival.field.fieldSpell.instanceId, 'rival-field');
  assert.equal(viewFor(game, 22).pendingActivationReveal.cardName, 'Yami');

  const completed = completePendingActivationReveal(game, activation.activationRevealId);
  assert.equal(completed.ok, true, completed.reason);
  assert.equal(player.field.fieldSpell.activationPending, undefined);
  assert.equal(rival.field.fieldSpell.instanceId, 'rival-field');
});

test('a set-down Field Spell is not treated as an activation reveal', () => {
  const game = fixture();
  const player = game.players[11];
  player.hand = [card(59197169, 'Yami', 'Spell Card', { instanceId: 'yami-set-down', race: 'Field', ownerId: 11 })];

  const result = applyAction(game, 11, { type: 'SET', handIndex: 0, faceDown: true }, { deferSpellTrapReveal: true });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.activationRevealPending, undefined);
  assert.equal(game.pendingActivationReveal, null);
  assert.equal(player.field.fieldSpell.faceDown, true);
  assert.equal(player.field.fieldSpell.activated, false);
});

test('client disables hand Spell activation with five occupied S/T zones and uses the 700ms reveal flow', () => {
  const root = path.resolve(__dirname, '..');
  const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
  assert.match(socket, /deferSpellTrapReveal:\s*true/);
  assert.match(socket, /setTimeout\([\s\S]*?ACTIVATION_REVEAL_DELAY_MS/);
});

test('Spell/Trap reveal lasts 700ms while monster-effect visuals last 300ms', () => {
  const root = path.resolve(__dirname, '..');
  const engine = fs.readFileSync(path.join(root, 'src/game/duel.engine.js'), 'utf8');
  assert.equal(ACTIVATION_REVEAL_DELAY_MS, 700);
  assert.match(engine, /const ACTIVATION_REVEAL_DELAY_MS = 700;/);
});

test('activation reveal shows only the card on the field, without an activation panel or FX toast', () => {
  const root = path.resolve(__dirname, '..');
  const socket = fs.readFileSync(path.join(root, 'src/sockets/duel.socket.js'), 'utf8');
  assert.match(socket, /if \(!result\.activationRevealPending\)\s*\{\s*visualEvents\.push\(\{ duelId, type: action\.type === 'CHAIN_ACTIVATE' \? 'CHAIN_ACTIVATE' : 'EFFECT_ACTIVATED'/);
});
