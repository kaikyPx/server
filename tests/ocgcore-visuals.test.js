'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { publicVisualEvents, chainView, revealView } = require('../src/game/ocgcore-visuals');

const uid = seat => [11, 22][seat];
const cards = {
  100: { name: 'Raigeki', type: 0x2 },
  200: { name: 'Mirror Force', type: 0x4 },
  300: { name: 'Thousand-Eyes Restrict', type: 0x1 | 0x40 },
  400: { name: 'Black Luster Soldier', type: 0x1 | 0x80 },
  500: { name: 'Man-Eater Bug', type: 0x1 },
  600: { name: 'Umi', type: 0x2 | 0x80000 },
};
const info = code => cards[code] || null;
const mon = (controller, sequence) => ({ controller, location: 4, sequence });
const types = list => list.map(e => e.type);

test('primeira ativação de magia gera banner e som de magia', () => {
  const out = publicVisualEvents({ uid, info, actorId: 11, events: [
    { kind: 'chain', index: 1, status: 'activating', controller: 0, from: 8, source: { controller: 0, location: 8, sequence: 2 }, code: 100 },
  ] });
  assert.deepEqual(types(out), ['CARD_AUDIO', 'EFFECT_ACTIVATED']);
  assert.equal(out[0].audioKind, 'spell');
  assert.equal(out[1].cardName, 'Raigeki');
  assert.equal(out[1].playerId, 11);
  assert.equal(out[1].sourceZone, 'spell');
  assert.equal(out[1].sourceSlot, 2);
});

test('magia de campo usa som próprio; elo 2 vira efeito encadeado', () => {
  const out = publicVisualEvents({ uid, info, actorId: 11, events: [
    { kind: 'chain', index: 1, status: 'activating', controller: 0, from: 8, source: { controller: 0, location: 8, sequence: 5 }, code: 600 },
    { kind: 'chain', index: 2, status: 'activating', controller: 1, from: 8, source: { controller: 1, location: 8, sequence: 0 }, code: 200 },
  ] });
  assert.equal(out[0].audioKind, 'fieldSpell');
  assert.equal(out[1].sourceZone, 'fieldSpell');
  assert.equal(out[2].type, 'CHAIN_ACTIVATE');
  assert.equal(out[2].playerId, 22);
});

test('efeito de monstro e ativação sem código público', () => {
  const out = publicVisualEvents({ uid, info, actorId: 22, events: [
    { kind: 'chain', index: 1, status: 'activating', controller: 1, from: 4, source: mon(1, 3), code: 500 },
  ] });
  assert.deepEqual(types(out), ['TRIGGER_EFFECT_ACTIVATED']);
  const hidden = publicVisualEvents({ uid, info, actorId: 22, events: [
    { kind: 'chain', index: 1, status: 'activating', controller: 1, from: 8, source: null },
  ] });
  assert.equal(hidden.at(-1).cardName, null);
  assert.equal(hidden.at(-1).cardId, null);
});

test('invocações especiais distinguem Fusão, Ritual e especial comum', () => {
  const out = publicVisualEvents({ uid, info, actorId: 11, events: [
    { kind: 'summon', method: 'special', card: mon(0, 1), code: 300 },
    { kind: 'summon', method: 'special', card: mon(0, 2), code: 400 },
    { kind: 'summon', method: 'special', card: mon(0, 3) },
    { kind: 'summon', method: 'normal', card: mon(0, 4), code: 500 },
  ] });
  assert.deepEqual(types(out).filter(t => t !== 'CARD_AUDIO'), ['FUSION_SUMMON', 'RITUAL_SUMMON', 'SPECIAL_SUMMON']);
  assert.equal(out[0].audioKind, 'fusion');
  assert.equal(out.find(e => e.type === 'FUSION_SUMMON').targetSlot, 1);
  assert.equal(out.at(-1).audioKind, 'summon');
});

test('tributo toca uma vez por jogador; revelação por virar não duplica', () => {
  const out = publicVisualEvents({ uid, info, actorId: 11, events: [
    { kind: 'release', controller: 0 }, { kind: 'release', controller: 0 },
    { kind: 'summon', method: 'flip', card: mon(0, 1), code: 500 },
    { kind: 'reveal', card: mon(0, 1), code: 500 },
    { kind: 'reveal', card: mon(1, 2), code: 500 },
  ] });
  assert.equal(out.filter(e => e.audioKind === 'tribute').length, 1);
  assert.equal(out.filter(e => e.type === 'MONSTER_REVEALED').length, 2);
  assert.deepEqual(out.filter(e => e.type === 'MONSTER_REVEALED').map(e => e.playerId), [11, 22]);
});

test('ataque e alvos mantêm o contrato antigo', () => {
  const out = publicVisualEvents({ uid, info, actorId: 22, events: [
    { kind: 'attack', attacker: mon(0, 1), target: null, direct: true, defender: 1 },
    { kind: 'target', cards: [mon(1, 0), { controller: 1, location: 8, sequence: 5 }] },
  ] });
  assert.deepEqual(out[0], { type: 'ATTACK', playerId: 11, attackerSlot: 1, targetPlayerId: 22, targetSlot: null });
  assert.deepEqual(out[1].targets, [{ ownerId: 22, zone: 'monster', slot: 0 }, { ownerId: 22, zone: 'fieldSpell', slot: 5 }]);
  assert.equal(out[1].playerId, 22);
});

test('corrente: só elos abertos, contexto de ataque e alvo no último elo', () => {
  const card = code => ({ id: code, name: cards[code].name });
  assert.equal(chainView({ visual: { chains: [], attack: null, targets: [] }, uid, card, waitingPlayerId: 11, revision: 3 }), null);
  const chain = chainView({ uid, card, waitingPlayerId: 22, revision: 4, visual: {
    attack: { attacker: mon(0, 2), target: mon(1, 4), direct: false, defender: 1 },
    targets: [mon(0, 2)],
    chains: [
      { index: 2, status: 'activating', controller: 1, from: 8, source: { controller: 1, location: 8, sequence: 1 }, code: 200 },
      { index: 1, status: 'solved', controller: 0, from: 8, source: null, code: 100 },
    ],
  } });
  assert.deepEqual(chain.context, { kind: 'attack', playerId: 11, attackerSlot: 2, targetSlot: 4 });
  assert.equal(chain.priorityPlayerId, 22);
  assert.equal(chain.links.length, 1);
  assert.equal(chain.links[0].card.name, 'Mirror Force');
  assert.deepEqual(chain.links[0].target, { ownerId: 11, zone: 'monster', slot: 2 });
});

test('revelação privada lista cartas com dono e zona', () => {
  const card = code => ({ id: code, name: cards[code].name, imageUrl: `/x/${code}` });
  const players = { 11: { username: 'Yugi' }, 22: { username: 'Kaiba' } };
  assert.equal(revealView({ reveals: [], uid, card, players, idPrefix: '1-2' }), null);
  const r = revealView({ uid, card, players, idPrefix: '1-2', reveals: [{ cards: [{ code: 200, controller: 1, location: 8, sequence: 0 }, { code: 0, controller: 1, location: 2 }] }] });
  assert.equal(r.cards.length, 1);
  assert.equal(r.cards[0].ownerName, 'Kaiba');
  assert.equal(r.cards[0].zoneLabel, 'Zona de Magias/Armadilhas 1');
  assert.equal(r.cardName, 'Mirror Force');
});

test('ataque a monstro mantém o alvo mesmo com o alvo destruído na mesma jogada', () => {
  const { consumeVisual, newVisualState } = require('../engine/ocgcore/dist/visual-events');
  const s = newVisualState();
  const attacker = { controller: 0, location: 4, sequence: 2, position: 1 };
  const target = { controller: 1, location: 4, sequence: 3, position: 1 };
  consumeVisual(s, { kind: 'attack', attacker, target });
  consumeVisual(s, { kind: 'move', code: 5, from: target, to: { controller: 1, location: 16, sequence: 0, position: 1 }, reason: 0x21 });
  consumeVisual(s, { kind: 'move', code: 6, from: attacker, to: { controller: 0, location: 16, sequence: 0, position: 1 }, reason: 0x21 });
  const out = publicVisualEvents({ uid, info, actorId: 11, events: s.events });
  assert.deepEqual(out.find(e => e.type === 'ATTACK'), { type: 'ATTACK', playerId: 11, attackerSlot: 2, targetPlayerId: 22, targetSlot: 3 });
});
