'use strict';

const SET_NAME = 'Legend of Blue Eyes White Dragon';
const SET_SLUG = 'legend-of-blue-eyes';

// Names are also a resilient fallback when a previously imported database does not
// retain the set metadata. The TCG set page lists 129 printings and 126 distinct cards.
const PACK_CARD_NAMES = Object.freeze([
  'Dragon Capture Jar', 'Armed Ninja', 'Hane-Hane', 'Reaper of the Cards',
  'Charubin the Fire Knight', 'Darkfire Dragon', 'Dragoness the Wicked Knight',
  'Flame Ghost', 'Flower Wolf', 'Fusionist', 'Karbonala Warrior', 'Metal Dragon',
  'Aqua Madoor', 'Giant Soldier of Stone', 'Spirit of the Harp', 'Final Flame',
  'Fissure', "Goblin's Secret Remedy", 'Gravedigger Ghoul', 'Pot of Greed',
  'Stop Defense', 'Two-Pronged Attack', 'Exodia the Forbidden One',
  'Blue-Eyes White Dragon', 'Dark Magician', 'Gaia the Fierce Knight',
  'Left Arm of the Forbidden One', 'Left Leg of the Forbidden One',
  'Red-Eyes Black Dragon', 'Right Arm of the Forbidden One',
  'Right Leg of the Forbidden One', 'Monster Reborn', 'Beast Fangs',
  'Book of Secret Arts', 'Dark Energy', 'Dragon Treasure', 'Electro-Whip',
  'Follow Wind', 'Laser Cannon Armor', 'Legendary Sword',
  'Machine Conversion Factory', 'Mystical Moon', 'Power of Kaishin',
  'Raise Body Heat', 'Silver Bow and Arrow', 'Vile Germs', 'Violet Crystal',
  'Man-Eater Bug', 'Flame Swordsman', 'Celtic Guardian', 'Curse of Dragon',
  'Mystical Elf', 'Dark Hole', 'Polymerization', 'Raigeki',
  'Swords of Revealing Light', 'Trap Hole', 'Gaia the Dragon Champion',
  'Tri-Horned Dragon', 'Forest', 'Mountain', 'Sogen', 'Umi', 'Wasteland', 'Yami',
  'Armaill', 'Armored Starfish', 'Basic Insect', 'Beaver Warrior', 'Dark Gray',
  'Dark King of the Abyss', 'Darkworld Thorns', 'Dissolverock', 'Drooling Lizard',
  'Enchanting Mermaid', 'Fiend Reflection #2', 'Firegrass', 'Fireyarou',
  'Flame Manipulator', 'Frenzied Panda', 'Green Phantom King', 'Hard Armor',
  'Hinotama Soul', 'Hitotsu-Me Giant', 'Kagemusha of the Blue Flame', 'King Fog',
  'Kumootoko', 'Kurama', 'Larvas', 'Lesser Dragon', 'M-Warrior #1',
  'M-Warrior #2', 'Mammoth Graveyard', 'Man Eater',
  'Masaki the Legendary Swordsman', 'Meda Bat', 'Misairuzame', 'Monster Egg',
  'Mystical Sheep #2', 'Nemuriko', 'One-Eyed Shield Dragon', 'Petit Angel',
  'Petit Dragon', 'Ray & Temperature', 'Root Water', 'Sand Stone', 'Silver Fang',
  'Skull Red Bird', 'Skull Servant', 'Spike Seadra', 'Steel Ogre Grotto #1',
  'Succubus Knight', 'Terra the Terrible', 'The 13th Grave',
  'The Furious Sea King', 'Trial of Nightmare', 'Tripwire Beast', 'Turtle Tiger',
  'Two-Mouth Darkruler', 'Tyhone', 'Uraby', 'Witty Phantom', 'Hinotama',
  'Red Medicine', 'Remove Trap', 'Sparks'
]);

const FUSION_MONSTER_NAMES = Object.freeze([
  'Charubin the Fire Knight', 'Darkfire Dragon', 'Dragoness the Wicked Knight',
  'Flame Ghost', 'Flower Wolf', 'Fusionist', 'Karbonala Warrior', 'Metal Dragon',
  'Flame Swordsman', 'Gaia the Dragon Champion'
]);

const FLIP_EFFECT_NAMES = Object.freeze([
  'Man-Eater Bug', 'Armed Ninja', 'Hane-Hane', 'Reaper of the Cards'
]);

const FIELD_SPELL_EFFECTS = Object.freeze({
  forest: { name: 'Forest', races: ['beast', 'insect', 'plant'], bonus: 200 },
  mountain: { name: 'Mountain', races: ['dragon', 'thunder', 'winged beast'], bonus: 200 },
  sogen: { name: 'Sogen', races: ['warrior', 'beast-warrior'], bonus: 200 },
  umi: { name: 'Umi', races: ['aqua', 'fish', 'sea serpent', 'thunder'], bonus: 200 },
  wasteland: { name: 'Wasteland', races: ['dinosaur', 'zombie', 'rock'], bonus: 200 },
  yami: { name: 'Yami', races: ['fiend', 'spellcaster'], bonus: 200, penaltyRaces: ['fairy'], penalty: 200 },
  gaia_power: { name: 'Gaia Power', attributes: ['earth'], atkBonus: 500, defPenalty: 400 },
  luminous_spark: { name: 'Luminous Spark', attributes: ['light'], atkBonus: 500, defPenalty: 400 },
  molten_destruction: { name: 'Molten Destruction', attributes: ['fire'], atkBonus: 500, defPenalty: 400 },
  rising_air_current: { name: 'Rising Air Current', attributes: ['wind'], atkBonus: 500, defPenalty: 400 },
  umiiruka: { name: 'Umiiruka', attributes: ['water'], atkBonus: 500, defPenalty: 400 },
  mystic_plasma_zone: { name: 'Mystic Plasma Zone', attributes: ['dark'], atkBonus: 500, defPenalty: 400 }
});

const EQUIP_SPELL_EFFECTS = Object.freeze({
  salamandra: { name: 'Salamandra', attribute: 'fire', atkBonus: 700, defBonus: 0 },
  seven_completed: { name: '7 Completed', race: 'machine' },
  beast_fangs: { name: 'Beast Fangs', race: 'beast', bonus: 300 },
  book_of_secret_arts: { name: 'Book of Secret Arts', race: 'spellcaster', bonus: 300 },
  sword_of_dark_destruction: { name: 'Sword of Dark Destruction', attribute: 'dark', atkBonus: 400, defBonus: -200 },
  invigoration: { name: 'Invigoration', attribute: 'earth', atkBonus: 400, defBonus: -200 },
  elfs_light: { name: "Elf's Light", attribute: 'light', atkBonus: 400, defBonus: -200 },
  steel_shell: { name: 'Steel Shell', attribute: 'water', atkBonus: 400, defBonus: -200 },
  burning_spear: { name: 'Burning Spear', attribute: 'fire', atkBonus: 400, defBonus: -200 },
  gust_fan: { name: 'Gust Fan', attribute: 'wind', atkBonus: 400, defBonus: -200 },
  dark_energy: { name: 'Dark Energy', race: 'fiend', bonus: 300 },
  dragon_treasure: { name: 'Dragon Treasure', race: 'dragon', bonus: 300 },
  electro_whip: { name: 'Electro-Whip', race: 'thunder', bonus: 300 },
  follow_wind: { name: 'Follow Wind', race: 'winged beast', bonus: 300 },
  laser_cannon_armor: { name: 'Laser Cannon Armor', race: 'insect', bonus: 300 },
  legendary_sword: { name: 'Legendary Sword', race: 'warrior', bonus: 300 },
  machine_conversion_factory: { name: 'Machine Conversion Factory', race: 'machine', bonus: 300 },
  mystical_moon: { name: 'Mystical Moon', race: 'beast-warrior', bonus: 300 },
  power_of_kaishin: { name: 'Power of Kaishin', race: 'aqua', bonus: 300 },
  raise_body_heat: { name: 'Raise Body Heat', race: 'dinosaur', bonus: 300 },
  silver_bow_and_arrow: { name: 'Silver Bow and Arrow', race: 'fairy', bonus: 300 },
  vile_germs: { name: 'Vile Germs', race: 'plant', bonus: 300 },
  violet_crystal: { name: 'Violet Crystal', race: 'zombie', bonus: 300 },
  sword_of_deep_seated: { name: 'Sword of Deep-Seated', any: true, atkBonus: 500, defBonus: 500 },
  germ_infection: { name: 'Germ Infection', any: true, atkLossPerStandby: 300, standbyPhasePlayer: 'equippedMonster', nonMachineOnly: true },
  paralyzing_potion: { name: 'Paralyzing Potion', any: true, nonMachineCannotAttack: true },
  ring_of_magnetism: { name: 'Ring of Magnetism', any: true, atkBonus: -500, defBonus: -500, ownSideOnly: true, forceAttackTarget: true },
  stim_pack: { name: 'Stim-Pack', any: true, atkBonus: 700, atkLossPerStandby: 200, standbyPhasePlayer: 'equipController' },
  cocoon_of_evolution: { name: 'Cocoon of Evolution', any: true, ownSideOnly: true, originalAtkOverride: 0, originalDefOverride: 2000 },
  axe_of_despair: { name: 'Axe of Despair', any: true, atkBonus: 1000 },
  megamorph: { name: 'Megamorph', any: true, atkMultiplierWhenLpLower: 2, atkMultiplierOtherwise: 0.5 },
  black_pendant: { name: 'Black Pendant', any: true, atkBonus: 500 },
  horn_of_light: { name: 'Horn of Light', any: true, defBonus: 800 },
  horn_of_the_unicorn: { name: 'Horn of the Unicorn', any: true, atkBonus: 700, defBonus: 700 },
  malevolent_nuzzler: { name: 'Malevolent Nuzzler', any: true, atkBonus: 700 },
  magical_labyrinth: { name: 'Magical Labyrinth', any: true, ownSideOnly: true, equipOnlyToName: 'Labyrinth Wall' },
  snatch_steal: { name: 'Snatch Steal', any: true },
  lightning_blade: { name: 'Lightning Blade', race: 'warrior', atkBonus: 800 },
  scroll_of_bewitchment: { name: 'Scroll of Bewitchment', any: true },
  mask_of_brutality: { name: 'Mask of Brutality', any: true, atkBonus: 1000, defBonus: -1000 },
  mask_of_the_accursed: { name: 'Mask of the Accursed', any: true },
  ekibyo_drakmord: { name: 'Ekibyo Drakmord', any: true },
  dragonic_attack: { name: 'Dragonic Attack', race: 'warrior', atkBonus: 500, defBonus: 500 },
  cyclon_laser: { name: 'Cyclon Laser', race: 'machine', equipOnlyToName: 'Gradius', atkBonus: 300 },
  mage_power: { name: 'Mage Power', any: true, perSpellTrapBonus: 500 },
  united_we_stand: { name: 'United We Stand', any: true, perFaceUpMonsterBonus: 800 },
  fairy_meteor_crush: { name: 'Fairy Meteor Crush', any: true }
});

module.exports = {
  SET_NAME, SET_SLUG, PACK_CARD_NAMES, FUSION_MONSTER_NAMES, FLIP_EFFECT_NAMES,
  FIELD_SPELL_EFFECTS, EQUIP_SPELL_EFFECTS
};
