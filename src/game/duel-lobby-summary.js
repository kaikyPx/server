'use strict';

// Only presentation data; the engine still determines and stores duel outcomes.
function serializeRecentDuel(row, userId) {
  const winnerId = row.winnerId == null ? null : Number(row.winnerId);
  const ranked = Boolean(Number(row.ranked));
  const resultApplied = Boolean(Number(row.resultApplied));
  const rawPoints = Number(row.player1Id) === Number(userId) ? row.ratingChangeP1 : row.ratingChangeP2;
  const points = rawPoints == null ? null : Number(rawPoints);
  return {
    id: Number(row.id),
    isBot: Boolean(Number(row.isBot)),
    opponentName: String(row.opponentName || 'Duelista'),
    opponentId: !Number(row.isBot) && Number.isSafeInteger(Number(row.opponentId)) && Number(row.opponentId) > 0 ? Number(row.opponentId) : null,
    opponentAvatarUrl: String(row.opponentAvatarUrl || '') || null,
    ranked,
    result: winnerId === null ? 'draw' : winnerId === Number(userId) ? 'win' : 'loss',
    pointsChange: ranked && resultApplied && Number.isFinite(points) ? points : null,
    finishedAt: row.finishedAt || null
  };
}

module.exports = { serializeRecentDuel };
