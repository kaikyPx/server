'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const { createGame, viewFor } = require('../src/game/duel.engine');

const base = () => ({ duelId: 77, status: 'active', viewerId: 11, turn: 3, phase: 'BATTLE', chain: null,
  pendingChoice: null, finalPhaseWindow: null, pendingOfferingSummon: null, pendingActivationReveal: null });

test('descrições do Cemitério são públicas, porém Magias de Campo viradas não revelam identidade ao oponente', () => {
  const card = (id, name) => ({ id, name, type: 'Effect Monster', level: 4, atk: 1200, def: 1000, description: `Efeito público de ${name}`, imageUrl: null });
  const g = createGame({ duelId: 702, user1: { id: 11, username: 'Alice' }, user2: { id: 22, username: 'Bruno' }, deck1: [card(101, 'A')], deck2: [card(202, 'B')] });
  g.players[22].graveyard.push({ ...card(999, 'Visível'), instanceId: 'grav-public' });
  g.players[22].field.fieldSpell = { ...card(888, 'Segredo'), type: 'Spell Card', race: 'Field', faceDown: true, ownerId: 22, instanceId: 'hidden-field' };
  const opponentView = viewFor(g, 11);
  const ownView = viewFor(g, 22);
  assert.equal(opponentView.players['22'].graveyard.at(-1).description, 'Efeito público de Visível');
  assert.equal(opponentView.players['22'].field.fieldSpell.hidden, true);
  assert.equal(opponentView.players['22'].field.fieldSpell.name, undefined);
  assert.equal(ownView.players['22'].field.fieldSpell.name, 'Segredo');
});
