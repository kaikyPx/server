// Configuração global de raridade para cartas de boosters comprados com Ouro.
// Inventários existentes e packs de torneio não são alterados retroativamente.
'use strict';
const RARITIES = Object.freeze(['common', 'rare', 'super rare', 'ultra rare', 'secret rare']);
const RARITY_WEIGHTS = Object.freeze({ common: 875, rare: 567, 'super rare': 80, 'ultra rare': 70, 'secret rare': 35 });
const RARITY_NAMES = Object.freeze({ common: 'Comum', rare: 'Rara', 'super rare': 'Super Rara', 'ultra rare': 'Ultra Rara', 'secret rare': 'Secreta' });
function isValidRarity(value) { return typeof value === 'string' && RARITIES.includes(value); }
function resolvePackItem(item, currency, options = {}) {
  if (currency !== 'coins' || !isValidRarity(item.override_rarity)) return { ...item, rarity: item.rarity, weight: Number(item.weight) };
  return { ...item, rarity: item.override_rarity, weight: options.preserveWeight ? Number(item.weight) : RARITY_WEIGHTS[item.override_rarity] };
}
function isRarityAdmin(userId) {
  const id = Number(userId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return false;
  }

  const admins = String(
    process.env.ADMIN_USER_IDS ||
    process.env.RARITY_ADMIN_USER_ID ||
    ''
  ).split(',');

  return admins.some(value => {
    const entry = value.trim();

    if (!/^[1-9]\d*$/.test(entry)) {
      return false;
    }

    const adminId = Number(entry);

    return Number.isSafeInteger(adminId) && adminId === id;
  });
}
// Mantém a lógica de preço existente, sobrescrevendo somente o grau da carta.
const STORE_RARITY_SQL = `COALESCE((SELECT o.rarity FROM card_rarity_overrides o WHERE o.card_id=c.id), (
  SELECT pc.rarity FROM card_pack_cards pc JOIN card_packs p ON p.id=pc.pack_id
  WHERE pc.card_id=c.id AND pc.weight>0 AND p.price_currency='coins'
    AND pc.rarity IN ('common','rare','super rare','ultra rare','secret rare')
  ORDER BY FIELD(pc.rarity, 'secret rare','ultra rare','super rare','rare','common'), pc.weight DESC, pc.pack_id ASC LIMIT 1
), CASE WHEN c.id IN (10000000,10000010,10000020,23995346) THEN 'secret rare' ELSE 'common' END)`;
module.exports = { RARITIES, RARITY_WEIGHTS, RARITY_NAMES, isValidRarity, resolvePackItem, STORE_RARITY_SQL, isRarityAdmin };
