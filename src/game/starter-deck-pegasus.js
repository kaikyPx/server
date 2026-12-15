'use strict';
// Starter Deck: Pegasus — TCG SDP 30/03/2003, 50 cartas sem duplicatas.
const PEGASUS_SET_NAME = 'Starter Deck: Pegasus';
const PEGASUS_DECK_SLUG = 'starter-deck-pegasus';
const PEGASUS_DECK_CARD_NAMES = Object.freeze([
  'Relinquished','Red Archery Girl','Ryu-Ran','Illusionist Faceless Mage','Rogue Doll',
  'Uraby','Giant Soldier of Stone','Aqua Madoor','Toon Alligator','Hane-Hane',
  'Sonic Bird','Jigen Bakudan','Mask of Darkness','Witch of the Black Forest',
  'Man-Eater Bug','Muka Muka','Dream Clown','Armed Ninja',"Hiro's Shadow Scout",
  'Blue-Eyes Toon Dragon','Toon Summoned Skull','Manga Ryu-Ran','Toon Mermaid',
  'Toon World','Black Pendant','Dark Hole','Dian Keto the Cure Master','Fissure',
  'De-Spell','Change of Heart','Stop Defense','Mystical Space Typhoon',
  'Rush Recklessly','Remove Trap','Monster Reborn','Soul Release','Yami',
  'Black Illusion Ritual','Ring of Magnetism','Graceful Charity','Trap Hole',
  'Reinforcements','Castle Walls','Waboku','Seven Tools of the Bandit',
  'Ultimate Offering',"Robbin' Goblin",'Magic Jammer','Enchanted Javelin','Gryphon Wing'
]);
const PEGASUS_RARITIES = Object.freeze({
 'relinquished':'ultra rare', 'graceful charity':'super rare', 'gryphon wing':'super rare'
});
const normalizePegasusName = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
module.exports = { PEGASUS_SET_NAME, PEGASUS_DECK_SLUG, PEGASUS_DECK_CARD_NAMES, PEGASUS_RARITIES, normalizePegasusName };
