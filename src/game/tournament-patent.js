'use strict';
const { RANK_TIERS, tierForRating } = require('./rank-tiers');
function normalizeRequiredPatent(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !RANK_TIERS.some(tier => tier.color === value)) {
    throw Object.assign(new Error('Patente exigida inválida.'), { status: 400 });
  }
  return value;
}
function patentEligibility(required, rating) {
  const requiredPatent = normalizeRequiredPatent(required);
  const viewer = rating == null || !Number.isFinite(Number(rating)) ? null : tierForRating(rating);
  return { requiredPatent, viewerPatent: viewer?.name ?? null, patentEligible: requiredPatent === null || viewer?.color === requiredPatent };
}
function assertTournamentPatent(required, rating) {
  const result = patentEligibility(required, rating);
  if (!result.patentEligible) {
    const name = RANK_TIERS.find(tier => tier.color === result.requiredPatent).name;
    throw Object.assign(new Error(`Este torneio é exclusivo da patente ${name}. Sua patente: ${result.viewerPatent || 'indisponível'}.`), { status: 403 });
  }
}
module.exports = { normalizeRequiredPatent, patentEligibility, assertTournamentPatent };
