'use strict';

// Lista fixa do Starter Deck: Kaiba (SDK), TCG, lançado em 29/03/2002.
// Cada nome representa uma carta da lista original de 50 cartas.
const KAIBA_SET_NAME = 'Starter Deck: Kaiba';
const KAIBA_DECK_SLUG = 'starter-deck-kaiba';
const KAIBA_DECK_CARD_NAMES = Object.freeze([
  'Blue-Eyes White Dragon',
  'Hitotsu-Me Giant',
  'Ryu-Kishin',
  'The Wicked Worm Beast',
  'Battle Ox',
  'Koumori Dragon',
  'Judge Man',
  'Rogue Doll',
  'Kojikocy',
  'Uraby',
  'Gyakutenno Megami',
  'Mystic Horseman',
  'Terra the Terrible',
  'Dark Titan of Terror',
  'Dark Assailant',
  'Master & Expert',
  'Unknown Warrior of Fiend',
  'Mystic Clown',
  'Ogre of the Black Shadow',
  'Dark Energy',
  'Invigoration',
  'Dark Hole',
  'Ookazi',
  'Ryu-Kishin Powered',
  'Swordstalker',
  'La Jinn the Mystical Genie of the Lamp',
  'Rude Kaiser',
  'Destroyer Golem',
  'Skull Red Bird',
  'D. Human',
  'Pale Beast',
  'Fissure',
  'Trap Hole',
  'Two-Pronged Attack',
  'De-Spell',
  'Monster Reborn',
  'The Inexperienced Spy',
  'Reinforcements',
  'Ancient Telescope',
  'Just Desserts',
  'Lord of D.',
  'The Flute of Summoning Dragon',
  'Mysterious Puppeteer',
  'Trap Master',
  'Sogen',
  'Hane-Hane',
  'Reverse Trap',
  'Remove Trap',
  'Castle Walls',
  'Ultimate Offering'
]);

const KAIBA_CARD_RARITIES = Object.freeze({
  'blue eyes white dragon': 'ultra rare',
  'lord of d': 'super rare',
  'the flute of summoning dragon': 'super rare'
});

function normalizeKaibaCardName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

module.exports = {
  KAIBA_SET_NAME,
  KAIBA_DECK_SLUG,
  KAIBA_DECK_CARD_NAMES,
  KAIBA_CARD_RARITIES,
  normalizeKaibaCardName
};
