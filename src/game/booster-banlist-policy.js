'use strict';

const { getCardBanlistInfo } = require('./banlist');

// Use the current (including administrator-modified) banlist. Do not delete
// card_pack_cards: removing the prohibition should immediately restore each
// original pool entry, weight and rarity, without changing owned cards.
function isBoosterEligibleCard(card, resolveBanlist = getCardBanlistInfo) {
  if (!card) return false;
  const id = Number(card.card_id ?? card.id);
  const name = String(card.name || '');
  return resolveBanlist(id, name).status !== 'forbidden';
}

function filterBoosterEligibleCards(cards, resolveBanlist = getCardBanlistInfo) {
  return (Array.isArray(cards) ? cards : []).filter(card => isBoosterEligibleCard(card, resolveBanlist));
}

module.exports = { isBoosterEligibleCard, filterBoosterEligibleCards };
