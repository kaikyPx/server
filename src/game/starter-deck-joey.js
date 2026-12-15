'use strict';
// Starter Deck: Joey — edição TCG SDJ, 30 de março de 2003.
// Cada entrada representa uma carta (50 ao todo); as duas Fusões ficam no Extra Deck.
const JOEY_SET_NAME = 'Starter Deck: Joey';
const JOEY_DECK_SLUG = 'starter-deck-joey';
const JOEY_DECK_CARD_NAMES = Object.freeze([
  'Red-Eyes Black Dragon','Swordsman of Landstar','Baby Dragon','Spirit of the Harp',
  'Island Turtle','Flame Manipulator','Masaki the Legendary Swordsman','7 Colored Fish',
  'Armored Lizard','Darkfire Soldier #1','Sky Scout','Gearfried the Iron Knight',
  'Karate Man','Milus Radiant','Time Wizard','Maha Vailo','Magician of Faith',
  'Big Eye','Sangan','Princess of Tsurugi','White Magical Hat','Penguin Soldier',
  'Thousand Dragon','Flame Swordsman','Malevolent Nuzzler','Dark Hole',
  'Dian Keto the Cure Master','Fissure','De-Spell','Change of Heart','Block Attack',
  'Giant Trunade','The Reliable Guardian','Remove Trap','Monster Reborn','Polymerization',
  'Mountain','Dragon Treasure','Eternal Rest','Shield & Sword','Scapegoat',
  'Just Desserts','Trap Hole','Reinforcements','Castle Walls','Waboku',
  'Ultimate Offering','Seven Tools of the Bandit','Fake Trap','Reverse Trap'
]);
const JOEY_FUSION_NAMES = Object.freeze(['Thousand Dragon','Flame Swordsman']);
const JOEY_CARD_RARITIES = Object.freeze({
  'red eyes black dragon':'ultra rare',
  'penguin soldier':'super rare',
  'scapegoat':'super rare'
});
const normalizeJoeyCardName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
module.exports = { JOEY_SET_NAME, JOEY_DECK_SLUG, JOEY_DECK_CARD_NAMES, JOEY_FUSION_NAMES, JOEY_CARD_RARITIES, normalizeJoeyCardName };
