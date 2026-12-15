function countRequiredCopies(cards = []) {
  const counts = new Map();
  for (const card of cards) {
    counts.set(Number(card.cardId), (counts.get(Number(card.cardId)) || 0) + Number(card.quantity || 0));
  }
  return counts;
}

function findInsufficientOwnership(requiredByCard, ownedByCard, names = new Map()) {
  for (const [cardId, required] of requiredByCard.entries()) {
    const owned = Number(ownedByCard.get(Number(cardId)) || 0);
    if (Number(required) > owned) {
      return { cardId: Number(cardId), required: Number(required), owned, name: names.get(Number(cardId)) || 'carta' };
    }
  }
  return null;
}

module.exports = { countRequiredCopies, findInsufficientOwnership };
