'use strict';

const SET_NAME = 'Metal Raiders';
const SET_SLUG = 'metal-raiders';
// A lista completa é sincronizada pelo endpoint cardset da YGOPRODeck.
// Estes nomes cobrem os Fusion Monsters do MRD que precisam da mecânica de Fusão validada.
const FUSION_MONSTER_NAMES = Object.freeze([
  'Black Skull Dragon', 'Roaring Ocean Snake', 'Deepsea Shark', 'Kaminari Attack', 'Cyber Saurus',
  'Empress Judge', 'Rabid Horseman', 'Labyrinth Tank', 'Bickuribox', 'Giltia the D. Knight',
  'Musician King', 'Punished Eagle', 'Twin-Headed Thunder Dragon', 'Thousand Dragon', 'Skull Knight'
]);


// Manifesto de nomes únicos do set TCG. IDs repetidos por reimpressões/variantes são
// resolvidos pelo set ID obtido na sincronização; o manifesto serve como fallback local.
const METAL_RAIDERS_CARD_NAMES = Object.freeze([
  "Robbin' Goblin", 'Bladefly', 'Cannon Soldier', 'Dark Elf', 'Great Moth', 'Hoshiningen',
  'Little Chimera', 'Masked Sorcerer', 'Milus Radiant', 'Muka Muka', 'Sangan', 'Shadow Ghoul',
  'Star Boy', 'White Magical Hat', 'Witch of the Black Forest', "Witch's Apprentice",
  'Magician of Faith', 'Mask of Darkness', 'Princess of Tsurugi', 'Elegant Egotist', 'Shield & Sword',
  'Fake Trap', 'Horn of Heaven', 'Magic Jammer', 'Seven Tools of the Bandit', 'Solemn Judgment',
  'Barrel Dragon', 'Time Wizard', 'Black Skull Dragon', 'Summoned Skull', 'Change of Heart',
  'Mirror Force', 'Catapult Turtle', 'Harpie Lady Sisters', 'Kazejin', 'Kuriboh', 'Sanga of the Thunder',
  'Suijin', 'Twin-Headed Thunder Dragon', 'Garnecia Elefantis', 'Heavy Storm', 'Tribute to the Doomed',
  'Cocoon of Evolution', 'Gazelle the King of Mythical Beasts', 'Crass Clown', 'Dream Clown', 'Jinzo #7',
  'Leghul', 'Mystic Lamp', 'Ooguchi', "Queen's Double", 'Rainbow Flower', 'The Unhappy Maiden',
  'Thunder Dragon', 'Stim-Pack', 'Baby Dragon', 'Gate Guardian', 'Thousand Dragon', 'Blast Juggler',
  'Electric Lizard', 'Insect Soldiers of the Sky', 'Jirai Gumo', 'Larvae Moth', 'Lava Battleguard',
  'Mushroom Man #2', 'Pumpking the King of Ghosts', 'Steel Scorpion', 'Swamp Battleguard', 'Tainted Wisdom',
  'The Bistro Butcher', 'The Little Swordsman of Aile', 'Yado Karu', 'Germ Infection', 'Paralyzing Potion',
  'Ring of Magnetism', 'Sword of Deep-Seated', 'Big Eye', 'Castle of Dark Illusions', 'Dragon Piper',
  'The Immortal of Thunder', 'Bickuribox', 'Cyber Saurus', 'Deepsea Shark', 'Empress Judge',
  'Giltia the D. Knight', 'Kaminari Attack', 'Labyrinth Tank', 'Musician King', 'Punished Eagle',
  'Rabid Horseman', 'Roaring Ocean Snake', 'Skull Knight', '7 Colored Fish', 'Ancient Brain', 'Ancient Elf',
  'Ancient Lizard Warrior', 'Armored Lizard', 'Armored Zombie', 'Battle Steer', 'Blackland Fire Dragon',
  'Blue-Winged Crown', 'Bottom Dweller', 'Crawling Dragon', 'Destroyer Golem', 'Disk Magician',
  'Doma The Angel of Silence', 'Feral Imp', 'Flame Cerebrus', 'Giga-Tech Wolf', 'Ground Attacker Bugroth',
  'Guardian of the Labyrinth', 'Harpie Lady', 'Hibikime', 'Hunter Spider', 'Hyosube', 'Illusionist Faceless Mage',
  'Jellyfish', 'Killer Needle', 'King of Yamimakai', 'Kojikocy', 'Lady of Faith', 'Launcher Spider', 'Leogun',
  'Mega Thunderball', 'Morinphen', 'Mystic Horseman', 'Niwatori', 'Ocubeam', 'Pale Beast', 'Petit Moth',
  'Prevent Rat', 'Protector of the Throne', 'Rock Ogre Grotto #1', 'Ryu-Kishin Powered', 'Saggi the Dark Clown',
  'Tongyo', 'Trent', 'Water Omotics', 'Winged Dragon, Guardian of the Fortress #1', 'Block Attack',
  'Share the Pain', 'Soul Release', 'The Cheerful Coffin', 'Tremendous Fire'
]);

// Efeitos próprios do MRD que têm implementação validada. Esses nomes são exceções
// explícitas de lançamento para modo offline; não liberam Monstros Normais sem data.
const METAL_RAIDERS_VALIDATED_EFFECT_NAMES = Object.freeze([
  "Robbin' Goblin", 'Bladefly', 'Cannon Soldier', 'Hoshiningen', 'Little Chimera', 'Masked Sorcerer',
  'Milus Radiant', 'Muka Muka', 'Shadow Ghoul', 'Star Boy', 'White Magical Hat', "Witch's Apprentice",
  'Magician of Faith', 'Mask of Darkness', 'Princess of Tsurugi', 'Shield & Sword', 'Barrel Dragon',
  'Time Wizard', 'Catapult Turtle', 'Change of Heart', 'Mirror Force', 'Heavy Storm', 'Tribute to the Doomed',
  'Jinzo #7', 'Leghul', 'Mystic Lamp', 'Ooguchi', 'Rainbow Flower', 'Lava Battleguard',
  'Swamp Battleguard', 'The Bistro Butcher', 'The Immortal of Thunder', 'Sword of Deep-Seated',
  'Magic Jammer', 'Bloqueador de Magia', 'Seven Tools of the Bandit', 'Sete Ferramentas do Bandido',
  'Fake Trap', 'Armadilha Falsa', 'Solemn Judgment', 'Julgamento Solene',
  'Horn of Heaven', 'Corneta Celestial', 'Elegant Egotist', 'Egotista Elegante',
  'Germ Infection', 'Paralyzing Potion', 'Ring of Magnetism', 'Stim-Pack',
  "Queen's Double", 'Dark Elf', 'Elfa Negra', 'Electric Lizard', 'Lagarto Elétrico', 'Kuriboh', 'Thunder Dragon', 'Dragão do Trovão',
  'Sanga of the Thunder', 'Kazejin', 'Suijin', 'Jirai Gumo', 'Blast Juggler', 'Malabarista Explosivo',
  'Cocoon of Evolution', 'Larvae Moth', 'Great Moth', 'Casulo da Evolução', 'Mariposa Larval', 'Grande Mariposa',
  'Castle of Dark Illusions', 'Pumpking the King of Ghosts', 'Castelo das Ilusões Sombrias', 'Pumpking, o Rei dos Fantasmas',
  'Steel Scorpion', 'Escorpião de Aço', 'Escorpiao de Aco',
  'Insect Soldiers of the Sky', 'Soldados Insetos do Céu',
  'Mushroom Man #2', 'Mushroom Man 2', 'Homem Cogumelo 2',
  'Crass Clown', 'Dream Clown', 'Tainted Wisdom', 'The Little Swordsman of Aile', 'Big Eye', 'Yado Karu', 'Dragon Piper', 'The Unhappy Maiden', 'Block Attack', 'Share the Pain', 'Soul Release', 'The Cheerful Coffin', 'Tremendous Fire',
  'Sangan', 'Witch of the Black Forest', 'Bruxa da Floresta Negra'
]);

module.exports = { SET_NAME, SET_SLUG, FUSION_MONSTER_NAMES, METAL_RAIDERS_CARD_NAMES, METAL_RAIDERS_VALIDATED_EFFECT_NAMES };
