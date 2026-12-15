'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { toolingFile } = require('./helpers/optional-tooling');
const fs = require('node:fs');
const path = require('node:path');
const { getEffectDefinition } = require('../src/game/effects.registry');
const { hasValidatedEffect, isApprovedGameCard } = require('../src/game/card-eligibility');
const { buildPsvCandidates } = require('../src/game/pharaohs-servant');

const root = path.join(__dirname, '..');
const auditFile = toolingFile('AUDITORIA_PSV_01575.json');
const report = auditFile.exists ? JSON.parse(auditFile.read()) : null;
const rows = report ? report.cards : [];
const verified = [
  { id: 61705417, name: 'Graverobber', type: 'Trap Card', code: 'PSV-008', key: 'graverobber' },
  { id: 79106360, name: 'Morphing Jar #2', type: 'Flip Effect Monster', code: 'PSV-040', key: 'morphing_jar_2' }
];

test('PSV 0.16.14: auditoria conserva 105 cartas, libera exatamente 2 efeitos e mantém 6 pendentes', { skip: auditFile.skip }, () => {
  assert.equal(rows.length, 105);
  const totals = {};
  for (const row of rows) totals[row.status] = (totals[row.status] || 0) + 1;
  assert.deepEqual(totals, report.stats);
  assert.deepEqual(report.stats, {
    efeito_validado: 73,
    monstro_normal_aprovacao_automatica: 25,
    efeito_pendente: 6,
    'colecionável_proibida': 1
  });
  assert.equal(rows.find(row => row.name === 'Imperial Order').status, 'colecionável_proibida');
});

test('PSV 0.16.14: duas novas cartas disponíveis por ID real, nome sozinho não habilita passcode falso', () => {
  for (const item of verified) {
    const card = { id: item.id, name: item.name, type: item.type, first_tcg_date: '2002-10-20' };
    assert.equal(getEffectDefinition(card)?.key, item.key);
    assert.equal(hasValidatedEffect(card), true);
    assert.equal(isApprovedGameCard(card), true);
    assert.equal(isApprovedGameCard({ ...card, id: item.id + 1 }), false);
    if (report) {
      const row = rows.find(entry => entry.psv_number === item.code);
      assert.equal(row.status, 'efeito_validado');
      assert.equal(row.effect_key, item.key);
    }
    assert.equal(buildPsvCandidates([card, card], [card]).filter(entry => Number(entry.id) === item.id).length, 1);
  }
});
