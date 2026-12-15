const test = require('node:test');
const assert = require('node:assert/strict');
const { CLASSIC_CUTOFF, validReleaseDate, isClassicCard } = require('../src/game/classic-release');

test('o corte de catálogo clássico é 31 de dezembro de 2003', () => {
  assert.equal(CLASSIC_CUTOFF, '2003-12-31');
});

test('aceita cartas com data TCG até o corte e rejeita lançamentos posteriores', () => {
  assert.equal(isClassicCard({ type: 'Effect Monster', misc_info: [{ tcg_date: '2003-12-31' }] }), true);
  assert.equal(isClassicCard({ type: 'Spell Card', misc_info: [{ tcg_date: '2004-01-01' }] }), false);
});

test('não inclui cartas sem data válida, Tokens ou Skill Cards', () => {
  assert.equal(isClassicCard({ type: 'Effect Monster', misc_info: [] }), false);
  assert.equal(isClassicCard({ type: 'Token', misc_info: [{ tcg_date: '2002-01-01' }] }), false);
  assert.equal(isClassicCard({ type: 'Skill Card', misc_info: [{ tcg_date: '2002-01-01' }] }), false);
  assert.equal(validReleaseDate('0000-00-00'), null);
  assert.equal(validReleaseDate('2003-02-01'), '2003-02-01');
});
