'use strict';

const SET_NAME = 'Spell Ruler';
const SET_SLUG = 'spell-ruler';

// O set TCG possui 105 impressões e 104 nomes distintos: Jigen Bakudan aparece
// em duas raridades/numerações. O catálogo do jogo usa uma única cópia por ID.
const SPELL_RULER_RARITY_GROUPS = Object.freeze({
  'short print': Object.freeze([
    "Gravekeeper's Servant", 'Gaia Power', 'Luminous Spark', 'Molten Destruction',
    'Rising Air Current', 'Umiiruka', 'Jigen Bakudan', 'Curse of Fiend',
    "Fairy's Hand Mirror", 'Tailor of the Fickle'
  ]),
  'super rare': Object.freeze([
    'Messenger of Peace', 'Toon World', 'Banisher of the Light', 'Maha Vailo',
    'Black Pendant', 'Invader of the Throne', 'Confiscation', 'Giant Trunade',
    'Painful Choice', 'Black Illusion Ritual'
  ]),
  'super short print': Object.freeze([
    'Toll', 'Jigen Bakudan', 'Slot Machine', 'Darkness Approaches', 'Eternal Rest'
  ]),
  'ultra rare': Object.freeze([
    'Spellbinding Circle', 'Axe of Despair', 'Megamorph', 'Snatch Steal',
    'Delinquent Duo', 'The Forceful Sentry', 'Mystical Space Typhoon',
    'Relinquished', 'Toon Mermaid', 'Toon Summoned Skull'
  ]),
  rare: Object.freeze([
    'Ameba', 'Flying Kamakiri #1', 'Giant Germ', 'Giant Rat', 'Karate Man',
    'Mother Grizzly', 'Mystic Tomato', 'Nimble Momonga', 'Senju of the Thousand Hands',
    'Shining Angel', 'UFO Turtle', 'Horn of the Unicorn', 'Cyber Jar',
    "Hiro's Shadow Scout", 'Hyozanryu', 'Rush Recklessly', 'Manga Ryu-Ran'
  ]),
  'secret rare': Object.freeze(['Serpent Night Dragon', 'Blue-Eyes Toon Dragon']),
  common: Object.freeze([
    'Chain Energy', 'Boar Soldier', 'Ceremonial Bell', 'Dark Zebra', 'Electric Snake',
    'Flash Assailant', 'Griggle', 'Kotodama', 'Minar', 'Penguin Knight', 'Sonic Bird',
    'Wall Shadow', 'Horn of Light', 'Magical Labyrinth', 'Malevolent Nuzzler',
    'Chorus of Sanctuary', 'Mystic Plasma Zone', 'Spear Cretin', 'Weather Report',
    'Ancient One of the Deep Forest', 'Dark Witch', 'Fire Kraken',
    'Giant Turtle Who Feeds on Flames', 'Guardian of the Throne Room', 'High Tide Gyojin',
    'Labyrinth Wall', 'Liquid Beast', 'Mechanical Snail', 'Metal Fish', 'Octoberser',
    'Peacock', 'Psychic Kappa', 'Queen Bird', 'Red Archery Girl', 'Ryu-Ran',
    'Stone Ogre Grotto', 'Twin Long Rods #2', 'Tyhone #2', 'Whiptail Crow',
    'Final Destiny', 'Upstart Goblin', 'Eatgaboon', 'House of Adhesive Tape',
    'Snake Fang', 'The Reliable Guardian', 'Crab Turtle', 'Hungry Burger',
    'Performance of Sword', 'Commencement Dance', 'Hamburger Recipe', 'Turtle Oath'
  ])
});

const SPELL_RULER_CARD_NAMES = Object.freeze([...new Set(
  Object.values(SPELL_RULER_RARITY_GROUPS).flat()
)]);

// Passcodes can be used as a deterministic import fallback when a localized or
// partial card-set response omits Spell Ruler records. All six IDs below are
// printed in MRL/SRL and must remain eligible for this project's classic pool.
const SPELL_RULER_CATALOG_CARD_IDS = Object.freeze([
  45778932, // Rising Air Current — Field Spell, WIND +500 ATK / -400 DEF
  84834865, // Flying Kamakiri #1 — battle recruiter for WIND monsters
  19406822, // Kotodama — destroys face-up monsters sharing a name
  7892180,  // Psychic Kappa — Normal Monster, WATER / Aqua
  29692206, // Twin Long Rods #2 — Normal Monster, WATER / Aqua
  56789759  // Tyhone #2 — Normal Monster, FIRE / Dragon
]);

// Pesos digitais internos. Short Prints continuam agrupadas como 
// raridade de sorteio do jogo + peso da carta dentro da raridade. As raridades
// Short Print/Super Short Print são exibidas no grupo Rare, mas recebem pesos próprios.
const SPELL_RULER_RARITY_BY_NAME = Object.freeze(Object.fromEntries(
  Object.entries(SPELL_RULER_RARITY_GROUPS).flatMap(([rarity, names]) => names.map(name => [name, rarity]))
));
const SPELL_RULER_RARITY_WEIGHTS = Object.freeze({
  common: 875, rare: 567, 'short print': 350, 'super short print': 180,
  'super rare': 80, 'ultra rare': 80, 'secret rare': 100
});

function spellRulerRarity(name) {
  const rarity = SPELL_RULER_RARITY_BY_NAME[String(name || '').trim()] || 'common';
  return {
    sourceRarity: rarity,
    rarity: rarity.includes('short print') ? 'rare' : rarity,
    weight: SPELL_RULER_RARITY_WEIGHTS[rarity] || SPELL_RULER_RARITY_WEIGHTS.common
  };
}

module.exports = {
  SET_NAME, SET_SLUG, SPELL_RULER_CARD_NAMES, SPELL_RULER_CATALOG_CARD_IDS, SPELL_RULER_RARITY_GROUPS,
  SPELL_RULER_RARITY_BY_NAME, SPELL_RULER_RARITY_WEIGHTS, spellRulerRarity
};
