'use strict';
const { searchLocalizedCardIds } = require('./card-name-localization.service');
// All consumers retain their existing is_in_game, sale, banlist and pagination clauses.
// Column names are constants chosen by callers, never user input.
async function cardSearchPredicate(query, { alias = 'c', exact = false, archetype = false } = {}) {
  if (alias !== '' && alias !== 'c') throw new Error('Invalid card alias');
  const prefix = alias ? `${alias}.` : '';
  const q = String(query ?? '').trim();
  if (!q) return { sql: '1=1', params: [] };
  const parts = exact ? [`LOWER(${prefix}name)=LOWER(?)`] : [`${prefix}name LIKE ?`, ...(archetype ? [`${prefix}archetype LIKE ?`] : []), `CAST(${prefix}id AS CHAR)=?`];
  const params = exact ? [q] : [`%${q}%`, ...(archetype ? [`%${q}%`] : []), q];
  const ids = await searchLocalizedCardIds(q, exact);
  if (ids.length) {
    parts.push(`${prefix}id IN (${ids.map(() => '?').join(',')})`);
    params.push(...ids);
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}
module.exports = { cardSearchPredicate };
