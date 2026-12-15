'use strict';
// Regras do tabuleiro para decisões do OCGCore resolvidas no campo (sem motor nativo).
const test = require('node:test');
const assert = require('node:assert/strict');
const { stripTypeScriptTypes } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');

const modelSource = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../frontend/src/features/duel/ocgcore/model.ts'), 'utf8'));
const model = () => import('data:text/javascript;base64,' + Buffer.from(modelSource).toString('base64'));
const refs = () => [0, 1].flatMap(controller => [4, 8].flatMap(location => Array.from({ length: location === 4 ? 5 : 6 }, (_, sequence) => ({ controller, location, sequence }))));
const mon = (controller, sequence) => ({ controller, location: 4, sequence });

test('alvo único de efeito no campo vira clique direto na zona', async () => {
  const m = await model();
  const p = { kind: 'selectCard', player: 0, min: 1, max: 1, cancelable: true, cards: [{ code: 1, card: mon(1, 2) }, { code: 2, card: { controller: 1, location: 8, sequence: 0 } }] };
  assert.equal(m.fieldDecision(p, refs()), true);
  assert.deepEqual(m.tileChoices(p, { controller: 1, location: 8, sequence: 0 })[0].action, { kind: 'selectCard', indices: [1] });
  // Uma opção no Cemitério obriga a janela (lista), não o campo.
  assert.equal(m.fieldDecision({ ...p, cards: [...p.cards, { code: 3, card: { controller: 0, location: 16, sequence: 0 } }] }, refs()), false);
});

test('tributo no campo: seleção múltipla com progresso pelo valor de tributo', async () => {
  const m = await model();
  const p = { kind: 'selectTribute', player: 0, min: 2, max: 2, cancelable: true, cards: [{ ...mon(0, 0), code: 1, release: 1 }, { ...mon(0, 3), code: 2, release: 1 }, { ...mon(0, 4), code: 3, release: 2 }] };
  assert.equal(m.boardPick(p, refs()), true);
  assert.equal(m.fieldDecision(p, refs()), false);
  assert.equal(m.pickIndexAt(p, mon(0, 3)), 1);
  assert.equal(m.pickIndexAt(p, mon(0, 1)), -1);
  assert.equal(m.pickIndexAt(p, mon(1, 3)), -1);
  assert.deepEqual(m.pickProgress(p, [0]), { done: 1, min: 2, max: 2, ready: false });
  assert.deepEqual(m.pickProgress(p, [0, 1]), { done: 2, min: 2, max: 2, ready: true });
  // Um monstro que vale dois tributos sozinho já completa.
  assert.equal(m.pickProgress(p, [2]).ready, true);
});

test('seleção múltipla só vai para o campo quando todas as opções estão nas zonas desenhadas', async () => {
  const m = await model();
  const p = { kind: 'selectCard', player: 0, min: 1, max: 2, cards: [{ code: 1, card: mon(1, 0) }, { code: 2, card: mon(1, 1) }] };
  assert.equal(m.boardPick(p, refs()), true);
  assert.equal(m.pickProgress(p, [0]).ready, true);
  assert.equal(m.pickProgress(p, [0, 1]).ready, true);
  assert.equal(m.boardPick({ ...p, cards: [...p.cards, { code: 9, card: { controller: 0, location: 2, sequence: 0 } }] }, refs()), false);
  assert.equal(m.boardPick({ ...p, min: 1, max: 1 }, refs()), false, 'escolha única usa o clique direto');
  assert.equal(m.boardPick({ ...p, cards: [] }, refs()), false);
  assert.equal(m.boardPick(null, refs()), false);
});
