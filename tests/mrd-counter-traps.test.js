'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGame, applyAction, viewFor } = require('../src/game/duel.engine');
const { resolveSpecialSummonPositions } = require('./helpers/special-summon-position');

function monster(id, name, opts = {}) {
  return { id, name, type: opts.type || 'Effect Monster', atk: opts.atk ?? 1200, def: opts.def ?? 900,
    level: opts.level ?? 4, race: opts.race || 'Warrior', attribute: opts.attribute || 'EARTH',
    ownerId: opts.ownerId ?? null, instanceId: opts.instanceId || `mrd-${id}-${name}`, faceDown: Boolean(opts.faceDown),
    position: opts.position || 'attack', ...opts };
}
function spell(id, name, opts = {}) {
  return { id, name, type: 'Spell Card', atk: 0, def: 0, level: 0, race: '', instanceId: `mrd-spell-${id}`, ...opts };
}
function trap(id, name, opts = {}) {
  return { id, name, type: 'Trap Card', atk: 0, def: 0, level: 0, race: '', instanceId: `mrd-trap-${id}`, ...opts };
}
function fixture() {
  const deckA = Array.from({ length: 40 }, (_, i) => monster(50000 + i, `Deck A ${i}`, { ownerId: 11 }));
  const deckB = Array.from({ length: 40 }, (_, i) => monster(60000 + i, `Deck B ${i}`, { ownerId: 22 }));
  const game = createGame({ duelId: 4242, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: deckA, deck2: deckB });
  game.turn = 2;
  game.phase = 'MAIN1';
  game.activePlayerId = 11;
  game.players[11].normalSummoned = false;
  game.players[22].normalSummoned = false;
  game.players[11].hand = [];
  game.players[22].hand = [];
  return game;
}
function resolveChoice(game, playerId, instanceId) {
  const pending = game.pendingChoice;
  assert.ok(pending, 'deveria abrir uma seleção de custo');
  const candidate = pending.candidates.find(item => item.card.instanceId === instanceId);
  assert.ok(candidate, `a carta ${instanceId} deveria aparecer nas opções de custo`);
  return applyAction(game, playerId, { type: 'RESOLVE_PENDING_CHOICE', choiceId: candidate.choiceId });
}

test('MRD: Magic Jammer descarta a carta escolhida, nega e destrói a Magia ativada', () => {
  const game = fixture();
  game.players[11].field.spells[0] = spell(55144522, 'Pot of Greed', { ownerId: 11, instanceId: 'pot-negated', faceDown: true, setTurn: 1, activated: false });
  game.players[22].field.spells[0] = trap(77414722, 'Magic Jammer', { ownerId: 22, instanceId: 'magic-jammer', faceDown: true, setTurn: 1, activated: false });
  game.players[22].hand = [monster(70001, 'Carta escolhida como custo', { ownerId: 22, instanceId: 'jammer-discard' })];
  const activateSpell = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(activateSpell.ok, true, activateSpell.reason);
  assert.equal(game.chain?.priorityPlayerId, 22, 'Magic Jammer deve receber prioridade de resposta');
  const activation = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(activation.costChoicePending, true);
  const cost = resolveChoice(game, 22, 'jammer-discard');
  assert.equal(cost.ok, true, cost.reason);
  assert.equal(game.chain, null, 'a corrente deve resolver quando o ativador da Magia não tem resposta');
  assert.equal(game.players[22].hand.length, 0);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'jammer-discard'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'magic-jammer'));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'pot-negated'));
  assert.equal(game.players[11].hand.length, 0, 'Pot of Greed não compra cartas após a ativação ser negada');
});

test('MRD: Magic Jammer exige uma carta na mão para pagar o custo', () => {
  const game = fixture();
  game.players[11].field.spells[0] = spell(55144522, 'Pot of Greed', { ownerId: 11, instanceId: 'pot-no-response', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[0] = trap(77414722, 'Magic Jammer', { ownerId: 22, instanceId: 'magic-jammer-empty', faceDown: true, setTurn: 1 });
  const activateSpell = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(activateSpell.ok, true, activateSpell.reason);
  assert.equal(game.chain, null, 'sem carta para descartar, Magic Jammer não deve abrir janela de resposta');
  assert.equal(game.players[11].hand.length, 2, 'Pot of Greed resolve normalmente quando não há resposta válida');
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'pot-no-response'));
  assert.equal(game.players[22].field.spells[0]?.instanceId, 'magic-jammer-empty', 'Magic Jammer continua Baixada');
});

test('MRD: Seven Tools of the Bandit paga 1000 LP e nega a ativação de uma Armadilha', () => {
  const game = fixture();
  game.players[11].field.spells[0] = trap(12607053, 'Waboku', { ownerId: 11, instanceId: 'waboku-negated', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[0] = trap(3819470, 'Seven Tools of the Bandit', { ownerId: 22, instanceId: 'seven-tools', faceDown: true, setTurn: 1 });
  const activateTrap = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'spell', slot: 0 });
  assert.equal(activateTrap.ok, true, activateTrap.reason);
  assert.equal(game.chain?.priorityPlayerId, 22);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[22].lifePoints, 7000);
  assert.equal(game.chain, null);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'waboku-negated'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'seven-tools'));
  assert.equal(game.players[11].wabokuUntilTurn, undefined, 'Waboku negada não deve prevenir dano nem destruição');
});

test('MRD: Horn of Heaven tributa um monstro próprio e nega a Invocação Normal rival', () => {
  const game = fixture();
  game.players[11].hand = [monster(70011, 'Monstro a invocar', { ownerId: 11, instanceId: 'summon-target' })];
  game.players[22].field.spells[0] = trap(98069388, 'Horn of Heaven', { ownerId: 22, instanceId: 'horn', faceDown: true, setTurn: 1 });
  game.players[22].field.monsters[0] = monster(70012, 'Monstro tributado', { ownerId: 22, instanceId: 'horn-tribute' });
  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(summon.chainOpened, true, 'a Invocação deve abrir a janela por existir Horn of Heaven');
  assert.equal(game.chain?.priorityPlayerId, 22);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(response.costChoicePending, true);
  const cost = resolveChoice(game, 22, 'horn-tribute');
  assert.equal(cost.ok, true, cost.reason);
  assert.equal(game.chain, null);
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'horn-tribute'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'horn'));
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'summon-target'));
  assert.equal(game.players[11].normalSummoned, false, 'a Invocação negada não consome a Invocação Normal');
});

test('MRD: Elegant Egotist escolhe Harpie Lady Sisters da mão ou do Deck e faz Invocação-Especial', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(76812113, 'Harpie Lady', {
    ownerId: 11, instanceId: 'harpie-lady-faceup', type: 'Normal Monster', race: 'Winged Beast', atk: 1300, def: 1400,
  });
  const egotist = spell(90219263, 'Elegant Egotist', { ownerId: 11, instanceId: 'egotist-hand' });
  const sisters = monster(12206212, 'Harpie Lady Sisters', {
    ownerId: 11, instanceId: 'harpie-sisters-deck', race: 'Winged Beast', atk: 1950, def: 2100,
  });
  game.players[11].hand = [egotist];
  game.players[11].deck = [sisters, ...game.players[11].deck];

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.filterKey, 'elegant_egotist');
  assert.ok(game.pendingChoice.candidates.some(item => item.card.instanceId === 'harpie-sisters-deck'));
  const candidate = game.pendingChoice.candidates.find(item => item.card.instanceId === 'harpie-sisters-deck');
  assert.ok(candidate);
  const chosen = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] });
  assert.equal(chosen.ok, true, chosen.reason);
  resolveSpecialSummonPositions(game, applyAction);
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === 'harpie-sisters-deck'));
  const summoned = game.players[11].field.monsters.find(card => card?.instanceId === 'harpie-sisters-deck');
  assert.equal(summoned.summonMethod, 'special');
  assert.equal(game.players[11].deck.some(card => card.instanceId === 'harpie-sisters-deck'), false);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'egotist-hand'));
});

test('MRD: Horn of Heaven não pode negar a Invocação-Especial resolvida por Elegant Egotist', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(76812113, 'Harpie Lady', {
    ownerId: 11, instanceId: 'harpie-lady-for-horn', type: 'Normal Monster', race: 'Winged Beast', atk: 1300, def: 1400,
  });
  game.players[11].hand = [spell(90219263, 'Elegant Egotist', { ownerId: 11, instanceId: 'egotist-for-horn' })];
  game.players[11].deck = [monster(12206212, 'Harpie Lady Sisters', {
    ownerId: 11, instanceId: 'sisters-not-negated', race: 'Winged Beast', atk: 1950, def: 2100,
  }), ...game.players[11].deck];
  game.players[22].field.spells[0] = trap(98069388, 'Horn of Heaven', {
    ownerId: 22, instanceId: 'horn-after-egotist', faceDown: true, setTurn: 1,
  });
  game.players[22].field.monsters[0] = monster(70014, 'Monstro para tributar', { ownerId: 22, instanceId: 'horn-egotist-cost' });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.pendingChoice?.filterKey, 'elegant_egotist');
  const candidate = game.pendingChoice.candidates.find(item => item.card.instanceId === 'sisters-not-negated');
  assert.ok(candidate);
  const chosen = applyAction(game, 11, { type: 'RESOLVE_PENDING_CHOICE', choiceIds: [candidate.choiceId] });
  assert.equal(chosen.ok, true, chosen.reason);
  resolveSpecialSummonPositions(game, applyAction);
  assert.equal(game.chain, null, 'a corrente termina sem abrir uma janela de negação de Invocação');
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === 'sisters-not-negated'));
  assert.equal(game.players[11].deck.some(card => card.instanceId === 'sisters-not-negated'), false);
  assert.equal(game.players[22].field.spells[0]?.instanceId, 'horn-after-egotist', 'Horn of Heaven permanece Baixada');
  assert.ok(game.players[22].field.monsters.some(card => card?.instanceId === 'horn-egotist-cost'), 'nenhum Tributo é pago');
});

test('MRD: Magic Jammer nega Elegant Egotist antes da Invocação-Especial', () => {
  const game = fixture();
  game.players[11].field.monsters[0] = monster(76812113, 'Harpie Lady', {
    ownerId: 11, instanceId: 'harpie-lady-jammer', type: 'Normal Monster', race: 'Winged Beast', atk: 1300, def: 1400,
  });
  game.players[11].hand = [spell(90219263, 'Elegant Egotist', { ownerId: 11, instanceId: 'egotist-negated' })];
  game.players[11].deck = [monster(12206212, 'Harpie Lady Sisters', {
    ownerId: 11, instanceId: 'sisters-not-summoned', race: 'Winged Beast', atk: 1950, def: 2100,
  }), ...game.players[11].deck];
  game.players[22].field.spells[0] = trap(77414722, 'Magic Jammer', {
    ownerId: 22, instanceId: 'jammer-egotist', faceDown: true, setTurn: 1,
  });
  game.players[22].hand = [monster(70015, 'Carta para descartar', { ownerId: 22, instanceId: 'jammer-egotist-cost' })];

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.chain?.priorityPlayerId, 22, 'Magic Jammer deve poder responder à ativação da Magia');
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(response.costChoicePending, true);
  const paid = resolveChoice(game, 22, 'jammer-egotist-cost');
  assert.equal(paid.ok, true, paid.reason);
  assert.equal(game.chain, null);
  assert.ok(game.players[11].graveyard.some(card => card.instanceId === 'egotist-negated'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'jammer-egotist'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'jammer-egotist-cost'));
  assert.ok(game.players[11].deck.some(card => card.instanceId === 'sisters-not-summoned'));
  assert.equal(game.players[11].field.monsters.some(card => card?.instanceId === 'sisters-not-summoned'), false);
});

test('MRD: Seven Tools pode negar Trap Hole encadeada a uma Invocação', () => {
  const game = fixture();
  game.players[11].hand = [monster(70101, 'Monstro convocado', { ownerId: 11, instanceId: 'summon-for-trap-hole', atk: 1500 })];
  game.players[11].field.spells[0] = trap(3819470, 'Seven Tools of the Bandit', {
    ownerId: 11, instanceId: 'seven-tools-summon-chain', faceDown: true, setTurn: 1,
  });
  game.players[22].field.spells[0] = trap(4206964, 'Trap Hole', {
    ownerId: 22, instanceId: 'trap-hole-summon-chain', faceDown: true, setTurn: 1,
  });

  const summon = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'attack' });
  assert.equal(summon.ok, true, summon.reason);
  assert.equal(game.chain?.context.kind, 'summon');
  assert.equal(game.chain?.priorityPlayerId, 22);

  const trapHole = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(trapHole.ok, true, trapHole.reason);
  assert.equal(game.chain?.context.kind, 'summon', 'a cadeia preserva o evento de Invocação que abriu a janela');
  assert.equal(game.chain?.links.at(-1)?.card.name, 'Trap Hole');
  assert.equal(game.chain?.priorityPlayerId, 11);

  const counter = applyAction(game, 11, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(counter.ok, true, counter.reason);
  assert.equal(game.players[11].lifePoints, 7000, 'Seven Tools cobra 1000 LP mesmo nesta cadeia de resposta');
  assert.equal(game.chain, null, 'sem resposta adicional, a cadeia resolve automaticamente');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'trap-hole-summon-chain'), 'Trap Hole negada deve ir ao Cemitério');
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === 'summon-for-trap-hole'), 'a Invocação permanece no campo pois Trap Hole foi negada');
});

test('MRD: Horn of Heaven não responde a monstro colocado em Defesa com a face para baixo', () => {
  const game = fixture();
  game.players[11].hand = [monster(70102, 'Monstro colocado', { ownerId: 11, instanceId: 'set-monster-vs-horn' })];
  game.players[22].field.spells[0] = trap(98069388, 'Horn of Heaven', {
    ownerId: 22, instanceId: 'horn-no-normal-set', faceDown: true, setTurn: 1,
  });
  game.players[22].field.monsters[0] = monster(70103, 'Tributo preservado', { ownerId: 22, instanceId: 'horn-tribute-preserved' });

  const setMonster = applyAction(game, 11, { type: 'SUMMON', handIndex: 0, position: 'defense' });
  assert.equal(setMonster.ok, true, setMonster.reason);
  assert.equal(setMonster.chainOpened, false, 'uma Colocação Normal em Defesa não deve abrir resposta de Horn of Heaven');
  assert.equal(game.chain, null);
  assert.ok(game.players[11].field.monsters.some(card => card?.instanceId === 'set-monster-vs-horn' && card.faceDown));
  assert.equal(game.players[22].field.spells[0]?.instanceId, 'horn-no-normal-set', 'Horn of Heaven continua Baixada');
  assert.ok(game.players[22].field.monsters.some(card => card?.instanceId === 'horn-tribute-preserved'), 'nenhum Tributo é pago');
});

test('MRD: a interface recebe o estado face-down do evento para filtrar Horn of Heaven', () => {
  const game = fixture();
  game.chain = {
    id: 'horn-view-set-test', priorityPlayerId: 22, consecutivePasses: 0,
    context: { kind: 'summon', playerId: 11, slot: 0, instanceId: 'hidden-summon', summonMethod: 'normal', position: 'defense', faceDown: true,
      card: { id: 70104, name: 'Monstro oculto', atk: 1000, faceDown: true }, chainLinks: 1 },
    links: [{ id: 'another-chain-link', playerId: 11, card: trap(12607053, 'Waboku', { ownerId: 11 }), effectKey: 'waboku', speed: 2 }],
  };
  const view = viewFor(game, 22);
  assert.equal(view.chain.context.summonFaceDown, true);
  assert.equal(view.chain.context.summonPosition, 'defense');
});

test('MRD: Fake Trap substitui a própria destruição e protege Armadilhas contra Tempestade Pesada', () => {
  const game = fixture();
  game.players[11].hand = [spell(19613556, 'Heavy Storm', { ownerId: 11, instanceId: 'fake-trap-heavy-storm' })];
  game.players[22].field.spells[0] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-source', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[1] = trap(12607053, 'Waboku', { ownerId: 22, instanceId: 'fake-trap-protected', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[2] = spell(52097679, 'Magia colocada', { ownerId: 22, instanceId: 'fake-trap-spell-destroyed', faceDown: true, setTurn: 1 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.chain?.priorityPlayerId, 22, 'Fake Trap deve aparecer como resposta válida à destruição de Armadilhas');
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.chain, null, 'a corrente resolve automaticamente quando não há outra resposta');

  assert.equal(game.players[22].field.spells[1]?.instanceId, 'fake-trap-protected', 'Waboku permanece no campo');
  assert.equal(game.players[22].field.spells[1]?.faceDown, true, 'a Armadilha protegida permanece Baixada');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-source'), 'Fake Trap é destruída como substituta');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-spell-destroyed'), 'Magias ainda são destruídas por Heavy Storm');
  assert.match(game.log.map(item => item.message || '').join('\n'), /Fake Trap:.*reveladas para inspeção: Waboku/);
});

test('MRD: Fake Trap protege apenas a Armadilha alvo de Tufão Espacial Místico', () => {
  const game = fixture();
  game.players[11].hand = [spell(5318639, 'Mystical Space Typhoon', { ownerId: 11, instanceId: 'fake-trap-mst' })];
  game.players[22].field.spells[0] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-mst-source', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[1] = spell(52097679, 'Magia colocada antes do alvo', { ownerId: 22, instanceId: 'fake-trap-mst-gap-spell', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[2] = trap(12607053, 'Waboku', { ownerId: 22, instanceId: 'fake-trap-mst-target', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[3] = trap(3819470, 'Seven Tools of the Bandit', { ownerId: 22, instanceId: 'fake-trap-mst-unrelated', faceDown: true, setTurn: 1 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0,
    target: { ownerId: 22, zone: 'spell', slot: 2 } });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.chain?.priorityPlayerId, 22);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[22].field.spells[2]?.instanceId, 'fake-trap-mst-target', 'o alvo específico permanece no campo, mesmo sem instanceId exposto');
  assert.equal(game.players[22].field.spells[3]?.instanceId, 'fake-trap-mst-unrelated', 'MST não afeta uma Armadilha que não foi escolhida como alvo');
  assert.ok(!game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-mst-unrelated'));
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-mst-source'));
});

test('MRD: Fake Trap pode responder a Vassoura de Penas da Harpia e mantém as Armadilhas do alvo', () => {
  const game = fixture();
  game.players[11].hand = [spell(18144506, "Harpie's Feather Duster", { ownerId: 11, instanceId: 'fake-trap-duster' })];
  game.players[22].field.spells[0] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-duster-source', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[1] = trap(12607053, 'Waboku', { ownerId: 22, instanceId: 'fake-trap-duster-protected', faceDown: true, setTurn: 1 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.chain?.priorityPlayerId, 22);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[22].field.spells[1]?.instanceId, 'fake-trap-duster-protected');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-duster-source'));
});

test('MRD: Fake Trap não responde a Grande Trunada, que devolve cartas à mão em vez de destruí-las', () => {
  const game = fixture();
  game.players[11].hand = [spell(42703248, 'Giant Trunade', { ownerId: 11, instanceId: 'fake-trap-trunade' })];
  game.players[22].field.spells[0] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-trunade-source', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[1] = trap(98069388, 'Horn of Heaven', { ownerId: 22, instanceId: 'fake-trap-trunade-horn', faceDown: true, setTurn: 1 });

  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  assert.equal(game.chain, null, 'não deve abrir uma janela de resposta vazia para Fake Trap');
  assert.ok(game.players[22].hand.some(card => card.instanceId === 'fake-trap-trunade-source'));
  assert.ok(game.players[22].hand.some(card => card.instanceId === 'fake-trap-trunade-horn'));
  assert.ok(!game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-trunade-source'));
});

test('MRD: Fake Trap é Armadilha Normal de Velocidade 2 e a UI filtra efeitos que realmente destroem Armadilhas', () => {
  const registry = require('../src/game/effects.registry');
  const def = registry.getEffectDefinitionByKey('fake_trap');
  assert.equal(def?.kind, 'trap');
  assert.equal(def?.speed, 2, 'Fake Trap não é uma Contra-Armadilha');
  assert.equal(def?.timing, 'negate', 'só pode iniciar a ativação em resposta a um efeito compatível');
});

test('MRD: Fake Trap protege outras cópias de Fake Trap e Armadilhas afetadas, mas se destrói como substituta', () => {
  const game = fixture();
  game.players[11].hand = [spell(19613556, 'Heavy Storm', { ownerId: 11, instanceId: 'fake-trap-multiple-storm' })];
  game.players[22].field.spells[0] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-multiple-source', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[1] = trap(3027001, 'Fake Trap', { ownerId: 22, instanceId: 'fake-trap-multiple-other', faceDown: true, setTurn: 1 });
  game.players[22].field.spells[2] = trap(12607053, 'Waboku', { ownerId: 22, instanceId: 'fake-trap-multiple-waboku', faceDown: true, setTurn: 1 });
  const activation = applyAction(game, 11, { type: 'ACTIVATE_EFFECT', source: 'hand', handIndex: 0 });
  assert.equal(activation.ok, true, activation.reason);
  const response = applyAction(game, 22, { type: 'CHAIN_ACTIVATE', source: 'spell', slot: 0 });
  assert.equal(response.ok, true, response.reason);
  assert.equal(game.players[22].field.spells[1]?.instanceId, 'fake-trap-multiple-other');
  assert.equal(game.players[22].field.spells[2]?.instanceId, 'fake-trap-multiple-waboku');
  assert.ok(game.players[22].graveyard.some(card => card.instanceId === 'fake-trap-multiple-source'));
});
