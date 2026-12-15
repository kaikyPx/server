const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildMonsterSubtypePredicate } = require('../src/game/shop-monster-filter');

const root = path.resolve(__dirname, '..');
const route = fs.readFileSync(path.join(root, 'src/routes/shop.routes.js'), 'utf8');

test('filtros de subtipo produzem condições SQL distintas e excluem Normais do filtro de Efeito', () => {
  const normal = buildMonsterSubtypePredicate('normal_monster');
  const effect = buildMonsterSubtypePredicate('effect_monster');
  assert.ok(normal);
  assert.ok(effect);
  assert.notEqual(normal, effect);
  assert.match(normal, /LIKE '%normal%monster%'/);
  assert.ok(normal.includes("LOWER(COALESCE(c.frame_type,'')) IN ('normal','normal_pendulum')"));
  assert.match(normal, /NOT LIKE '%effect%'/);
  assert.match(effect, /LIKE '%monster%'/);
  assert.match(effect, /NOT LIKE '%normal%monster%'/);
  assert.ok(effect.includes("LOWER(COALESCE(c.frame_type,'')) IN ('effect','effect_pendulum','ritual_pendulum')"));
  for (const subtype of ['gemini monster', 'spirit monster', 'toon monster', 'union monster']) {
    assert.ok(effect.includes(`LIKE '%${subtype}%'`), `Categoria de efeito ausente: ${subtype}`);
  }
});

test('rota aplica o filtro no servidor e o cliente recarrega o catálogo ao alterar o tipo', () => {
  assert.match(route, /buildMonsterSubtypePredicate\(type\)/);
  assert.match(route, /if \(monsterSubtypePredicate\) clauses\.push\(monsterSubtypePredicate\)/);
});

test('aliases SQL inválidos não podem ser interpolados no filtro', () => {
  const predicate = buildMonsterSubtypePredicate('normal_monster', 'c; DROP TABLE cards');
  assert.ok(predicate);
  assert.ok(predicate.includes('COALESCE(c.card_type'));
  assert.ok(!predicate.includes('DROP TABLE'));
  assert.equal(buildMonsterSubtypePredicate('all'), null);
});
