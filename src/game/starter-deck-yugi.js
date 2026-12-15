'use strict';

// Lista fixa do Starter Deck: Yugi (SDY), TCG, lançado em 29/03/2002.
// Cada nome representa uma cópia da lista original de 50 cartas.
const YUGI_SET_NAME = 'Starter Deck: Yugi';
const YUGI_DECK_SLUG = 'starter-deck-yugi';
const YUGI_DECK_CARD_NAMES = Object.freeze([
  'Dark Magician',
  'Card Destruction',
  'Soul Exchange',
  'Dragon Capture Jar',
  'Ultimate Offering',
  'Wall of Illusion',
  'Book of Secret Arts',
  'Sword of Dark Destruction',
  'Yami',
  'Man-Eater Bug',
  'The Stern Mystic',
  'Trap Master',
  'Ancient Elf',
  'Ansatsu',
  'Baron of the Fiend Sword',
  'Beaver Warrior',
  'Celtic Guardian',
  'Claw Reacher',
  'Curse of Dragon',
  'Doma The Angel of Silence',
  'Dragon Zombie',
  'Feral Imp',
  'Gaia The Fierce Knight',
  'Giant Soldier of Stone',
  'Great White',
  'Magical Ghost',
  'Mammoth Graveyard',
  'Man-Eating Treasure Chest',
  'Mystic Clown',
  'Mystical Elf',
  'Neo the Magic Swordsman',
  'Silver Fang',
  'Sorcerer of the Doomed',
  'Summoned Skull',
  'Winged Dragon, Guardian of the Fortress #1',
  'Witty Phantom',
  'Change of Heart',
  'Dark Hole',
  'De-Spell',
  'Dian Keto the Cure Master',
  'Fissure',
  'Last Will',
  'Monster Reborn',
  'Remove Trap',
  'Castle Walls',
  'Reinforcements',
  'Reverse Trap',
  'Trap Hole',
  'Two-Pronged Attack',
  'Waboku'
]);

const YUGI_CARD_RARITIES = Object.freeze({
  'dark magician': 'ultra rare',
  'card destruction': 'super rare',
  'soul exchange': 'super rare'
});

function normalizeYugiCardName(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
}

module.exports = {
  YUGI_SET_NAME,
  YUGI_DECK_SLUG,
  YUGI_DECK_CARD_NAMES,
  YUGI_CARD_RARITIES,
  normalizeYugiCardName
};
