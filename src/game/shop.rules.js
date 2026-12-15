const PACK_PRICE = 2500;
const CARDS_PER_PACK = 5;
const CARD_RARITY_PRICES = Object.freeze({
  common: 3000,
  rare: 8000,
  'super rare': 15000,
  'ultra rare': 25000,
  'secret rare': 35000
});
const CARD_RARITY_ORDER = Object.freeze(Object.keys(CARD_RARITY_PRICES));
// Referência histórica de conversão. Preços avulsos em Diamantes são independentes.
// Diamantes podem vir de pacotes confirmados ou da recompensa diária.
const GOLD_PER_DIAMOND = 100;
const CARD_RARITY_DIAMOND_PRICES = Object.freeze({
  common: 30, rare: 80, 'super rare': 120, 'ultra rare': 180, 'secret rare': 250
});
const CARD_RARITY_SELL_PRICES = Object.freeze(Object.fromEntries(
  Object.entries(CARD_RARITY_PRICES).map(([rarity, price]) => [rarity, Math.floor(price * 0.1)])
));
const SINGLE_CARD_PRICE = CARD_RARITY_PRICES.common;
const SINGLE_CARD_SELL_PRICE = CARD_RARITY_SELL_PRICES.common;

function normalizeCardRarity(rarity = 'common') {
  const normalized = String(rarity || 'common').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!Object.prototype.hasOwnProperty.call(CARD_RARITY_PRICES, normalized)) {
    throw new TypeError('Raridade inválida para compra ou venda.');
  }
  return normalized;
}

function getSingleCardPrice(rarity = 'common') {
  return CARD_RARITY_PRICES[normalizeCardRarity(rarity)];
}

function getSingleCardDiamondPrice(rarity = 'common') {
  return CARD_RARITY_DIAMOND_PRICES[normalizeCardRarity(rarity)];
}

function getSingleCardSellPrice(originalPrice = SINGLE_CARD_PRICE) {
  const price = Number(originalPrice);
  if (!Number.isFinite(price) || price < 0) throw new TypeError('Preço original inválido.');
  return Math.floor(price * 0.1);
}

// Catálogo demonstrativo inspirado em uma coleção clássica. Pesos/probabilidades
// são regras próprias deste protótipo, não odds oficiais de boosters físicos.
const PACK_CARDS = [
  { id: 32274490, rarity: 'common', weight: 875 }, // Skull Servant
  { id: 32452818, rarity: 'common', weight: 875 }, // Beaver Warrior
  { id: 13069066, rarity: 'common', weight: 875 }, // Giant Soldier of Stone
  { id: 89091579, rarity: 'common', weight: 875 }, // Basic Insect
  { id: 40374923, rarity: 'common', weight: 875 }, // Mammoth Graveyard
  { id: 17881964, rarity: 'common', weight: 875 }, // Darkfire Dragon
  { id: 85639257, rarity: 'common', weight: 875 }, // Aqua Madoor
  { id: 70681994, rarity: 'common', weight: 875 }, // Dragoness the Wicked Knight
  { id: 45231177, rarity: 'super rare', weight: 80 }, // Flame Swordsman
  { id: 91152256, rarity: 'super rare', weight: 80 }, // Celtic Guardian
  { id: 15025844, rarity: 'super rare', weight: 80 }, // Mystical Elf
  { id: 6368038, rarity: 'super rare', weight: 80 }, // Gaia The Fierce Knight
  { id: 28279543, rarity: 'super rare', weight: 80 }, // Curse of Dragon
  { id: 24094653, rarity: 'super rare', weight: 80 }, // Polymerization
  { id: 53129443, rarity: 'super rare', weight: 80 }, // Dark Hole
  { id: 12580477, rarity: 'super rare', weight: 80 }, // Raigeki
  { id: 72302403, rarity: 'super rare', weight: 80 }, // Swords of Revealing Light
  { id: 4206964, rarity: 'super rare', weight: 80 }, // Trap Hole
  { id: 66788016, rarity: 'rare', weight: 567 }, // Fissure
  { id: 55144522, rarity: 'rare', weight: 567 }, // Pot of Greed
  { id: 54652250, rarity: 'rare', weight: 567 }, // Man-Eater Bug
  { id: 39111158, rarity: 'secret rare', weight: 100 }, // Tri-Horned Dragon
  { id: 89631139, rarity: 'ultra rare', weight: 80 }, // Blue-Eyes White Dragon
  { id: 46986414, rarity: 'ultra rare', weight: 80 }, // Dark Magician
  { id: 74677422, rarity: 'ultra rare', weight: 80 }, // Red-Eyes Black Dragon
  { id: 83764718, rarity: 'ultra rare', weight: 80 }, // Monster Reborn
  { id: 33396948, rarity: 'ultra rare', weight: 80 } // Exodia the Forbidden One
];

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  if (!total) throw new Error('Este pack ainda não possui cartas válidas no catálogo.');
  let cursor = Math.random() * total;
  for (const item of items) {
    cursor -= Number(item.weight || 0);
    if (cursor < 0) return item;
  }
  return items[items.length - 1];
}

module.exports = { PACK_PRICE, CARDS_PER_PACK, SINGLE_CARD_PRICE, SINGLE_CARD_SELL_PRICE, CARD_RARITY_PRICES, CARD_RARITY_DIAMOND_PRICES, CARD_RARITY_SELL_PRICES, CARD_RARITY_ORDER, GOLD_PER_DIAMOND, normalizeCardRarity, getSingleCardPrice, getSingleCardDiamondPrice, getSingleCardSellPrice, PACK_CARDS, weightedPick };
