'use strict';
const { normalizeYugiCardName } = require('./starter-deck-yugi');

function mergeApprovedOfficialNormals(candidates, officialNames, rows, defaultWeight = 875) {
  const existing = new Set(candidates.map(item => Number(item.id)));
  const canonical = new Set(officialNames.map(normalizeYugiCardName));
  for (const row of rows) {
    const id = Number(row.id);
    if (!Number.isSafeInteger(id) || id <= 0 || existing.has(id) || !canonical.has(normalizeYugiCardName(row.name))) continue;
    candidates.push({ id, rarity: 'common', weight: defaultWeight });
    existing.add(id);
  }
  return candidates;
}

module.exports = { mergeApprovedOfficialNormals };
