'use strict';

const RARITY_ORDER = Object.freeze(['common', 'rare', 'super rare', 'ultra rare', 'secret rare']);
const ODDS_KEYS = Object.freeze({
  common: 'common', rare: 'rare', 'super rare': 'superRare',
  'ultra rare': 'ultraRare', 'secret rare': 'secretRare'
});
const STRUCTURE_TYPE_ORDER = Object.freeze(['monster', 'spell', 'trap', 'other']);

function normalizeRarity(value) {
  const rarity = String(value || 'common').trim().toLowerCase();
  return RARITY_ORDER.includes(rarity) ? rarity : 'common';
}

function mapPreviewCard(card) {
  return {
    id: Number(card.id ?? card.card_id),
    name: String(card.name || 'Carta sem nome'),
    type: String(card.type || card.card_type || 'Carta'),
    frameType: card.frameType || card.frame_type || null,
    description: String(card.description || ''),
    imageUrl: card.imageUrl || card.image_url || null,
    atk: card.atk == null ? null : Number(card.atk),
    def: card.def == null ? null : Number(card.def),
    level: card.level == null && card.level_value == null ? null : Number(card.level ?? card.level_value),
    race: card.race || null,
    attribute: card.attribute || card.attribute_value || null,
    rarity: normalizeRarity(card.rarity),
    quantity: Math.max(1, Number(card.quantity || 1))
  };
}

function groupCardsByRarity(cards) {
  const grouped = new Map();
  for (const rawCard of Array.isArray(cards) ? cards : []) {
    const card = mapPreviewCard(rawCard);
    if (!Number.isSafeInteger(card.id) || card.id <= 0) continue;
    if (!grouped.has(card.rarity)) grouped.set(card.rarity, []);
    grouped.get(card.rarity).push(card);
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b))
    .map(([rarity, groupedCards]) => ({
      rarity,
      count: groupedCards.length,
      cards: groupedCards.sort((a, b) => a.name.localeCompare(b.name, 'en'))
    }));
}

function calculateRarityOdds(cards) {
  const weights = new Map(RARITY_ORDER.map(rarity => [rarity, 0]));
  let totalWeight = 0;
  for (const card of Array.isArray(cards) ? cards : []) {
    const weight = Number(card.weight || 0);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    const rarity = normalizeRarity(card.rarity);
    weights.set(rarity, (weights.get(rarity) || 0) + weight);
    totalWeight += weight;
  }
  const odds = {};
  for (const rarity of RARITY_ORDER) {
    odds[ODDS_KEYS[rarity]] = totalWeight > 0
      ? Math.round((weights.get(rarity) / totalWeight) * 1000) / 10
      : 0;
  }
  return odds;
}

function aggregateStructureCards(cards) {
  const aggregated = new Map();
  for (const rawCard of Array.isArray(cards) ? cards : []) {
    const card = mapPreviewCard(rawCard);
    if (!Number.isSafeInteger(card.id) || card.id <= 0) continue;
    const existing = aggregated.get(card.id);
    if (existing) existing.quantity += card.quantity;
    else aggregated.set(card.id, card);
  }
  return [...aggregated.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

function classifyStructureCard(card) {
  const type = String(card?.type || card?.card_type || '').toLowerCase();
  if (type.includes('spell') || type.includes('magia')) return 'spell';
  if (type.includes('trap') || type.includes('armadilha')) return 'trap';
  if (type.includes('monster') || type.includes('monstro') || type.includes('fusion')) return 'monster';
  return 'other';
}

function groupStructureCardsByType(cards) {
  const grouped = new Map();
  for (const card of Array.isArray(cards) ? cards : []) {
    const type = classifyStructureCard(card);
    if (!grouped.has(type)) grouped.set(type, []);
    grouped.get(type).push(mapPreviewCard(card));
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => STRUCTURE_TYPE_ORDER.indexOf(a) - STRUCTURE_TYPE_ORDER.indexOf(b))
    .map(([type, entries]) => ({
      type,
      count: entries.reduce((sum, card) => sum + Number(card.quantity || 1), 0),
      cards: entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))
    }));
}

module.exports = {
  RARITY_ORDER,
  mapPreviewCard,
  groupCardsByRarity,
  calculateRarityOdds,
  aggregateStructureCards,
  classifyStructureCard,
  groupStructureCardsByType
};
