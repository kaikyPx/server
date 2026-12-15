'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');

function card(id, name, type = 'Effect Monster', opts = {}) {
  return { id, name, type, atk: opts.atk ?? 1200, def: opts.def ?? 900, level: opts.level ?? 4,
    race: opts.race ?? 'Warrior', description: '', imageUrl: null, ...opts };
}
function spell(id, name, type = 'Spell Card', instanceId = `${id}-spell`) {
  return { ...card(id, name, type, { atk: 0, def: 0, level: 0 }), instanceId, ownerId: 11 };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => card(1000 + i, `Deck A ${i}`));
  const deckB = Array.from({ length: 40 }, (_, i) => card(2000 + i, `Deck B ${i}`));
  const game = createGame({ duelId: 1240, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  return game;
}
function choiceFor(game, playerId, type) {
  const choice = viewFor(game, playerId).pendingChoice;
  assert.ok(choice, 'o motor deve abrir o painel de escolha');
  assert.equal(choice.type, type);
  return choice;
}
function resolveSingle(game, playerId, choice, candidate) {
  assert.ok(candidate, 'a carta elegível deve aparecer no painel');
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}

test('Monster Reborn abre a escolha de Cemitério e só invoca após a seleção', () => {
  const game = fixture();
  const p = game.players[11], rival = game.players[22];
  p.hand = [spell(83764718, 'Monster Reborn')];
  rival.graveyard = [{ ...card(3010, 'Dragão do Cemitério'), ownerId: 22, instanceId: 'reborn-dragon' }];

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  const choice = choiceFor(game, 11, 'effect_target');
  assert.equal(choice.sourceCard.name, 'Monster Reborn');
  assert.equal(choice.candidates.find(item => item.card.name === 'Dragão do Cemitério')?.ownerLabel, 'CEMITÉRIO DE BRUNO', 'o painel identifica o dono/local do monstro escolhido');
  assert.ok(p.hand.some(item => item.id === 83764718), 'a Magia não é consumida antes da escolha');
  assert.ok(rival.graveyard.some(item => item.instanceId === 'reborn-dragon'), 'o alvo ainda está no Cemitério');

  const selected = choice.candidates.find(item => item.card.name === 'Dragão do Cemitério');
  assert.equal(resolveSingle(game, 11, choice, selected).ok, true);
  resolveSpecialSummonPositions(game, applyAction);
  assert.ok(p.field.monsters.some(item => item?.instanceId === 'reborn-dragon'));
  assert.ok(!rival.graveyard.some(item => item.instanceId === 'reborn-dragon'));
  assert.ok(p.graveyard.some(item => item.id === 83764718));
});

test('Chamado dos Assombrados só oferece monstros do próprio Cemitério', () => {
  const game = fixture();
  const p = game.players[11], rival = game.players[22];
  p.graveyard = [{ ...card(3011, 'Meu alvo'), ownerId: 11, instanceId: 'my-call-target' }];
  rival.graveyard = [{ ...card(3012, 'Alvo rival'), ownerId: 22, instanceId: 'rival-call-target' }];
  p.field.spells[0] = { ...spell(97077563, 'Call of the Haunted', 'Trap Card', 'call-choice'), faceDown: true, setTurn: 1 };

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(activated.ok, true, activated.reason);
  const choice = choiceFor(game, 11, 'effect_target');
  assert.ok(choice.candidates.some(item => item.card.name === 'Meu alvo'));
  assert.ok(!choice.candidates.some(item => item.card.name === 'Alvo rival'));
  assert.equal(resolveSingle(game, 11, choice, choice.candidates.find(item => item.card.name === 'Meu alvo')).ok, true);
  assert.ok(p.field.monsters.some(item => item?.instanceId === 'my-call-target'));
});

test('MST abre seleção para Magia/Armadilha e não revela a identidade de uma carta rival colocada', () => {
  const game = fixture();
  const p = game.players[11], rival = game.players[22];
  p.hand = [spell(5318639, 'Mystical Space Typhoon')];
  rival.field.spells[1] = { ...spell(3301, 'Armadilha secreta', 'Trap Card', 'hidden-target'), ownerId: 22, faceDown: true, setTurn: 1 };

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  const choice = choiceFor(game, 11, 'effect_target');
  const hidden = choice.candidates.find(item => item.ref.zone === 'spell' && item.ref.slot === 1);
  assert.ok(hidden);
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.ownerLabel, 'ZONA DE MAGIAS/ARMADILHAS DE BRUNO', 'a janela identifica quem controla a carta colocada sem revelar sua identidade');
  assert.equal(hidden.card.name, undefined, 'o nome oculto não deve vazar na resposta do servidor');
  assert.equal(resolveSingle(game, 11, choice, hidden).ok, true);
  assert.equal(rival.field.spells[1], null);
  assert.ok(rival.graveyard.some(item => item.instanceId === 'hidden-target'));
});

test('Tributo aos Condenados pede para escolher o descarte e depois o monstro-alvo', () => {
  const game = fixture();
  const p = game.players[11], rival = game.players[22];
  const discard = { ...card(3401, 'Carta escolhida para descartar'), ownerId: 11, instanceId: 'selected-discard' };
  const doomed = spell(79759861, 'Tribute to the Doomed', 'Spell Card', 'tribute-doomed');
  p.hand = [discard, doomed];
  rival.field.monsters[0] = { ...card(3402, 'Monstro-alvo'), ownerId: 22, instanceId: 'doomed-target' };

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 1 });
  assert.equal(activated.ok, true, activated.reason);
  let choice = choiceFor(game, 11, 'effect_cost_choice');
  const opponentView = viewFor(game, 22);
  assert.equal(opponentView.pendingChoice.waiting, true, 'o adversário recebe somente o estado de espera');
  assert.equal(opponentView.pendingChoice.playerId, 11);
  assert.equal(opponentView.pendingChoice.playerName, 'Alice');
  assert.equal(opponentView.pendingChoice.candidates, undefined, 'as opções de custo permanecem privadas');
  assert.ok(choice.candidates.some(item => item.card.name === 'Carta escolhida para descartar'));
  assert.ok(!choice.candidates.some(item => item.card.name === 'Tribute to the Doomed'));
  assert.equal(resolveSingle(game, 11, choice, choice.candidates.find(item => item.card.name === 'Carta escolhida para descartar')).ok, true);

  choice = choiceFor(game, 11, 'effect_target');
  assert.ok(p.hand.some(item => item.id === 79759861), 'a Magia aguarda a seleção do alvo');
  assert.equal(resolveSingle(game, 11, choice, choice.candidates.find(item => item.card.name === 'Monstro-alvo')).ok, true);
  assert.equal(rival.field.monsters[0], null);
  assert.ok(p.graveyard.some(item => item.instanceId === 'selected-discard'));
  assert.ok(p.graveyard.some(item => item.instanceId === 'tribute-doomed'));
});

test('Fissura pede para escolher entre monstros empatados no menor ATK', () => {
  const game = fixture();
  const p = game.players[11], rival = game.players[22];
  p.hand = [spell(66788016, 'Fissure')];
  rival.field.monsters[0] = { ...card(3501, 'Empate A', 'Effect Monster', { atk: 1000, def: 1100 }), ownerId: 22, instanceId: 'fissure-a' };
  rival.field.monsters[3] = { ...card(3502, 'Empate B', 'Effect Monster', { atk: 1000, def: 800 }), ownerId: 22, instanceId: 'fissure-b' };

  const activated = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activated.ok, true, activated.reason);
  const choice = choiceFor(game, 11, 'effect_multi_choice');
  assert.equal(choice.effectKey, 'fissure');
  const candidate = choice.candidates.find(item => item.card.name === 'Empate B');
  assert.equal(applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] }).ok, true);
  assert.ok(rival.field.monsters[0], 'o monstro empatado que não foi escolhido permanece');
  assert.equal(rival.field.monsters[3], null, 'o monstro escolhido é destruído');
});
