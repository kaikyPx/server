'use strict';

/** Elo update. score1 is 1 for a player-one win, 0.5 for a draw, or 0 for a loss. */
function calculateElo(rating1, rating2, score1, kFactor = 32) {
  const n1 = Number(rating1), n2 = Number(rating2), rawScore = Number(score1);
  const r1 = rating1 != null && Number.isFinite(n1) ? n1 : 1000;
  const r2 = rating2 != null && Number.isFinite(n2) ? n2 : 1000;
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(1, rawScore)) : 0.5;
  const k = Math.max(1, Number(kFactor) || 32);
  const expected1 = 1 / (1 + Math.pow(10, (r2 - r1) / 400));
  const change1 = Math.round(k * (score - expected1));
  return { change1, change2: -change1, expected1 };
}

module.exports = { calculateElo };
