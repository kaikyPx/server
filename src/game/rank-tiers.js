/* Fonte compartilhada das patentes do MetaDuel: navegador e servidor.
 * Os pontos de ranking são atribuídos pelo servidor. As imagens são apenas apresentação. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MetaDuelRanks = api;
})(typeof window === 'object' ? window : null, function () {
  'use strict';
  const RANK_TIERS = Object.freeze([
    Object.freeze({ name: 'Aprendiz', min: 0, image: '/assets/ranks/aprendiz.webp', color: 'novice' }),
    Object.freeze({ name: 'Duelista', min: 801, image: '/assets/ranks/duelista.webp', color: 'silver' }),
    Object.freeze({ name: 'Campeão', min: 2001, image: '/assets/ranks/campeao.webp', color: 'gold' }),
    Object.freeze({ name: 'Mestre', min: 3501, image: '/assets/ranks/mestre.webp', color: 'diamond' }),
    Object.freeze({ name: 'Lenda', min: 5001, image: '/assets/ranks/lenda.webp', color: 'legendary' }),
    Object.freeze({ name: 'Faraó', min: 8001, image: '/assets/ranks/farao.webp', color: 'king' })
  ]);
  function tierForRating(points) {
    const n = Number(points);
    const value = Number.isFinite(n) ? n : 0;
    const index = Math.max(0, RANK_TIERS.findLastIndex(tier => value >= tier.min));
    const tier = RANK_TIERS[index];
    const nextTier = RANK_TIERS[index + 1] || null;
    const progress = nextTier ? Math.max(0, Math.min(100, ((value - tier.min) / (nextTier.min - tier.min)) * 100)) : 100;
    return { ...tier, points: value, next: nextTier?.min ?? null, nextName: nextTier?.name ?? null, progress,
      remaining: nextTier ? Math.max(0, nextTier.min - value) : 0 };
  }
  function patentForRating(points) { return tierForRating(points).name; }
  return Object.freeze({ RANK_TIERS, tierForRating, patentForRating });
});
