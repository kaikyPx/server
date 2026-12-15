'use strict';

// Covers belong to the product, not to a random card in its pool. Keep these
// first-party paths stable across shop syncs and existing MySQL installations.
const BOOSTER_COVER_ART = Object.freeze({
  'legend-of-blue-eyes': '/assets/packs/metaduel-lob-blue-eyes-pack.jpg',
  'metal-raiders': '/assets/packs/metaduel-mrd-pack.jpg',
  'spell-ruler': '/assets/packs/metaduel-spell-ruler-pack.jpg',
  'tournament-pack-1st-season': '/assets/packs/metaduel-tournament-pack.jpg',
  'tournament-pack-2nd-season': '/assets/packs/metaduel-tournament-pack-2.svg',
  'tournament-pack-3rd-season': '/assets/packs/metaduel-tournament-pack-3.svg',
  'pharaohs-servant': '/assets/packs/metaduel-pharaohs-servant.svg',
  'labyrinth-of-nightmare': '/assets/packs/metaduel-labyrinth-of-nightmare.svg'
});

function getBoosterCover(slug, fallback = null) {
  return BOOSTER_COVER_ART[String(slug || '').trim().toLowerCase()] || fallback;
}

module.exports = { BOOSTER_COVER_ART, getBoosterCover };
