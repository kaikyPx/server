'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('migração desativa as cartas e boosters, mas preserva a coleção e os decks do usuário', () => {
  const sql = fs.readFileSync(path.join(root, 'database/migrations/007_reset_catalog_for_incremental_validation.sql'), 'utf8');
  assert.match(sql, /SET SQL_SAFE_UPDATES = 0/);
  assert.match(sql, /UPDATE cards SET is_in_game = FALSE WHERE id > 0/);
  assert.match(sql, /DELETE FROM card_pack_cards WHERE pack_id > 0/);
  assert.match(sql, /UPDATE card_packs SET is_active = FALSE WHERE id > 0/);
  assert.match(sql, /SET SQL_SAFE_UPDATES = @duel_previous_sql_safe_updates/);
  assert.doesNotMatch(sql, /DELETE FROM (cards|user_cards|deck_cards)\b/i);
});

test('reparo de deck inicial legado aguarda 40 cartas aprovadas durante a fase incremental', () => {
  const routes = fs.readFileSync(path.join(root, 'src/routes/decks.routes.js'), 'utf8');
  assert.match(routes, /SELECT COUNT\(\*\) AS amount FROM cards WHERE is_in_game=TRUE/);
  assert.match(routes, /if \(Number\(catalogCount\.amount \|\| 0\) < 40\) return/);
});
