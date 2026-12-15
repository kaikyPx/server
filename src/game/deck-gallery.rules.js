'use strict';

// Seleção determinística dos monstros de destaque de cada deck.
// Usa apenas cartas efetivamente cadastradas no deck do jogador e aprovadas no catálogo.
function featuredMonstersForDeck(rows, deckId, limit = 3) {
  const matches = (Array.isArray(rows) ? rows : []).filter(row =>
    Number(row.deck_id) === Number(deckId)
    && Number.isSafeInteger(Number(row.id)) && Number(row.id) > 0
    && /monster/i.test(String(row.card_type || '')));
  const unique = new Map();
  for (const row of matches) {
    const id = Number(row.id);
    if (!unique.has(id) || Number(row.atk || 0) > Number(unique.get(id).atk || 0)) unique.set(id, row);
  }
  return [...unique.values()].sort((a, b) =>
    Number(b.atk || 0) - Number(a.atk || 0)
    || Number(b.level_value || 0) - Number(a.level_value || 0)
    || Number(b.quantity || 0) - Number(a.quantity || 0)
    || Number(a.id) - Number(b.id))
    .slice(0, limit)
    .map(row => ({ id: Number(row.id), name: String(row.name || ''), imageUrl: row.image_url || null }));
}
module.exports = { featuredMonstersForDeck };
