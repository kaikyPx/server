'use strict';

// LON (2003-03-01): 118 print entries, 105 unique cards (13 short-print reprints).
// The manifest maps print rarity to the digital booster. It does NOT approve effects.
const SET_NAME = 'Labyrinth of Nightmare';
const SET_SLUG = 'labyrinth-of-nightmare';
const ROWS = String.raw`Gemini Elf|secret rare
Magic Cylinder|secret rare
Card of Safe Return|ultra rare
Destiny Board|ultra rare
Mask of Restrict|ultra rare
Royal Command|ultra rare
Dark Necrofear|ultra rare
Mage Power|ultra rare
United We Stand|ultra rare
The Last Warrior from Another Planet|ultra rare
Torrential Tribute|ultra rare
The Masked Beast|ultra rare
Mask of Dispel|super rare
Riryoku Field|super rare
Bazoo the Soul-Eater|super rare
Fire Princess|super rare
Kycoo the Ghost Destroyer|super rare
Revival Jam|super rare
Mask of the Accursed|super rare
Dark Spirit of the Silent|super rare
Jar of Greed|super rare
De-Fusion|super rare
Infinite Cards|rare
Jam Breeding Machine|rare
Spirit Message "A"|rare
Spirit Message "I"|rare
Spirit Message "L"|rare
Spirit Message "N"|rare
Darklord Marie|rare
Gilasaurus|rare
Jowgen the Spiritualist|rare
Nuvia the Wicked|rare
Spirit of the Breeze|rare
Mask of Brutality|rare
Tornado Bird|rare
Amphibian Beast|rare
Return of the Doomed|rare
Spiritualism|rare
Destruction Punch|rare
Vengeful Bog Spirit|rare
Fairy Box|rare
Jam Defender|rare
Tornado Wall|rare
Fusion Gate|rare
Supply|rare
Humanoid Worm Drake|rare
Earthbound Spirit|rare
Humanoid Slime|rare
Chosen One|rare
Collected Power|rare
Mask of Weakness|rare
Curse of the Masked Beast|rare
The Dark Door|common
Blind Destruction|common
Graverobber's Retribution|common
Skull Lair|common
The Emperor's Holiday|common
Amazoness Archer|common
Aqua Spirit|common
Crimson Sentry|common
Cure Mermaid|common
Dancing Fairy|common
Dreamsprite|common
Fairy Guardian|common
Garuda the Wind Spirit|common
Hysteric Fairy|common
Lady Panther|common
Maryokutai|common
Soul of Purity and Light|common
Spirit of Flames|common
The Forgiving Maiden|common
The Rock Spirit|common
The Unfriendly Amazon|common
Zombyra the Dark|common
Cyclon Laser|common
Dragonic Attack|common
Ekibyo Drakmord|common
Lightning Blade|common
Scroll of Bewitchment|common
Fire Sorcerer|common
Lady Assailant of Flames|common
Summoner of Illusions|common
St. Joan|common
Bio-Mage|common
Boneheimer|common
Empress Mantis|common
Flame Dancer|common
Flying Fish|common
Gadget Soldier|common
Grand Tiki Elder|common
Headless Knight|common
Lightning Conger|common
Melchid the Four-Face Beast|common
Shining Abyss|common
Spherous Lady|common
Swordsman of Landstar|common
The Earl of Demise|common
The Gross Ghost of Fled Dreams|common
The Portrait's Secret|common
Worm Drake|common
Bait Doll|common
Miracle Dig|common
Spirit Elimination|common
Deal of Phantom|common
Offerings to the Doomed|common`.trim().split('\n').map((line, index) => {
  const [name, rarity] = line.split('|');
  return Object.freeze({ name, rarity, index });
});
const CARD_NAMES = Object.freeze(ROWS.map(row => row.name));
const NORMALIZE = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9]+/g,' ').trim();
const BY_NAME = new Map(ROWS.map(row => [NORMALIZE(row.name), row]));
// Synonyms for canonical card names changed since the 2003 print run.
const ALIASES = Object.freeze({
  'bio mage': 'Bio-Mage',
  'lady assailant of flames': 'Lady Assailant of Flames',
  'the masked beast': 'The Masked Beast'
});
const RARITY_WEIGHTS = Object.freeze({ common:875, rare:567, 'super rare':80, 'ultra rare':70, 'secret rare':35 });
// Passcodes confirmados por testes comportamentais. A consulta por ID só complementa
// nomes históricos/localizados; nunca aprova uma carta ou efeito por si só.
const VERIFIED_EFFECT_IDS = Object.freeze({
  'Dark Necrofear':31829185, 'Spirit Elimination':69832741, // LON 01691
  'Supply':44072894, 'Bait Doll':7165085, // LON 01690
  'Destiny Board':94212438, 'Spirit Message "I"':31893528, 'Spirit Message "N"':67287533, 'Spirit Message "A"':94772232, 'Spirit Message "L"':30170981,
  'Card of Safe Return':57953380, 'Summoner of Illusions':14644902,
  'Fusion Gate':33550694, 'De-Fusion':95286165,
  'Ekibyo Drakmord':69954399, 'Collected Power':7565547,
  'Fairy Box':21598948, 'Chosen One':21888494,
  'The Masked Beast':49064413, 'Curse of the Masked Beast':94377247, 'Blind Destruction':32015116,
  'Jam Breeding Machine':21770260, 'Humanoid Slime':46821314, 'Worm Drake':73216412, 'Humanoid Worm Drake':5600127,
  'Dreamsprite':8687195, 'Jam Defender':21558682, 'Revival Jam':31709826,
  'Riryoku Field':70344351, 'Dark Spirit of the Silent':93599951,
  'Mask of Restrict':29549364, 'The Last Warrior from Another Planet':86099788, 'Maryokutai':71466592,
  'Gilasaurus':45894482, 'Jowgen the Spiritualist':41855169,
  'Skull Lair':6733059, 'Fairy Guardian':22419772,
  'Bazoo the Soul-Eater':40133511, 'Kycoo the Ghost Destroyer':88240808,
  'Lady Panther':38480590, 'Crimson Sentry':28358902,
  'The Forgiving Maiden':84080938, 'Return of the Doomed':19827717,
  'The Unfriendly Amazon':65475294, 'Scroll of Bewitchment':10352095,
  'Tornado Bird':71283180, 'Miracle Dig':6343408,
  'Aqua Spirit':40916023, 'Garuda the Wind Spirit':12800777,
  'Spirit of Flames':13522325, 'The Rock Spirit':76305638, 'Soul of Purity and Light':77527210,
  'Deal of Phantom':69122763,
  'Destruction Punch':5616412,
  'The Emperor\'s Holiday':68400115,
  'Lady Assailant of Flames':90147755,
  'Fire Sorcerer':27132350,
  'Nuvia the Wicked':12953226,
  'Zombyra the Dark':88472456,
  'Mask of Dispel':20765952,
  'Hysteric Fairy':21297224, 'Amazoness Archer':91869203,
  'Royal Command':33950246, 'Tornado Wall':18605135, 'Spiritualism':15866454,
  'Mask of Brutality':82432018, 'Mask of the Accursed':56948373, 'Dragonic Attack':32437102,
  'Cyclon Laser':5494820, "Graverobber's Retribution":33737664,
  'Magic Cylinder':62279055, 'Torrential Tribute':53582587,
  'Jar of Greed':83968380, 'Infinite Cards':94163677, 'The Dark Door':30606547,
  'Vengeful Bog Spirit':95220856, 'Mask of Weakness':57882509,
  'Mage Power':83746708, 'United We Stand':56747793,
  'Cure Mermaid':85802526, 'Spirit of the Breeze':53530069,
  'Dancing Fairy':90925163, 'Darklord Marie':57579381,
  'Fire Princess':64752646, 'Lightning Blade':55226821,
  'Offerings to the Doomed':19230407
});
// 0.16.92: 19 Monstros Normais e St. Joan, passcodes oficiais por nome.
// Nao sao efeitos nem novas habilidades. Um ID com nome falso nao e aprovado.
const VERIFIED_NORMAL_IDS = Object.freeze({
  'Gemini Elf': 69140098,
  'Amphibian Beast': 67371383,
  'Earthbound Spirit': 67105242,
  'Bio-Mage': 58696829,
  'Boneheimer': 98456117,
  'Empress Mantis': 58818411,
  'Flame Dancer': 12883044,
  'Flying Fish': 31987274,
  'Gadget Soldier': 86281779,
  'Grand Tiki Elder': 13676474,
  'Headless Knight': 5434080,
  'Lightning Conger': 27671321,
  'Melchid the Four-Face Beast': 86569121,
  'Shining Abyss': 87303357,
  'Spherous Lady': 52121290,
  'Swordsman of Landstar': 3573512,
  'The Earl of Demise': 66989694,
  'The Gross Ghost of Fled Dreams': 68049471,
  "The Portrait's Secret": 32541773,
});
const VERIFIED_FUSION_IDS = Object.freeze({ 'St. Joan':21175632 });
const VERIFIED_NON_EFFECT_IDS = Object.freeze({ ...VERIFIED_NORMAL_IDS, ...VERIFIED_FUSION_IDS });

function findLonCard(name) {
  const key = NORMALIZE(name);
  return BY_NAME.get(key) || BY_NAME.get(NORMALIZE(ALIASES[key])) || null;
}
function buildLonCandidates(apiCards = [], enabledRows = []) {
  const enabledById = new Map();
  const enabledByName = new Map();
  for (const row of enabledRows) {
    const id = Number(row.id ?? row.card_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    enabledById.set(id, row);
    const known = findLonCard(row.name);
    if (known) {
      const existing = enabledByName.get(known.name) || [];
      existing.push(row);
      enabledByName.set(known.name, existing);
    }
  }
  const remoteById = new Map();
  for (const row of apiCards) {
    const id = Number(row.id);
    if (!Number.isSafeInteger(id) || id <= 0 || !findLonCard(row.name)) continue;
    if (!Array.isArray(row.sets) || !row.sets.some(s => NORMALIZE(s.setName) === NORMALIZE(SET_NAME))) continue;
    remoteById.set(id, row);
  }
  const matches = [];
  const used = new Set();
  for (const name of CARD_NAMES) {
    const manifest = findLonCard(name);
    let row = [...remoteById.values()].find(card => findLonCard(card.name)?.name === name && enabledById.has(Number(card.id)));
    // API may be temporarily unavailable. Local fallback never enables a card by itself:
    // only previously approved rows (is_in_game=true) are passed by the caller.
    if (!row) row = (enabledByName.get(name) || []).find(card => !used.has(Number(card.id)));
    // A API pode ficar indisponível e registros antigos podem ter nome traduzido.
    // Usamos somente IDs canônicos conhecidos e já habilitados em cards.is_in_game.
    if (!row && (VERIFIED_EFFECT_IDS[name] || VERIFIED_NON_EFFECT_IDS[name])) row = enabledById.get(VERIFIED_EFFECT_IDS[name] || VERIFIED_NON_EFFECT_IDS[name]);
    if (!row || used.has(Number(row.id))) continue;
    const id = Number(row.id);
    used.add(id);
    matches.push({ id, name, rarity:manifest.rarity, weight:RARITY_WEIGHTS[manifest.rarity] });
  }
  return matches;
}
module.exports = { SET_NAME, SET_SLUG, ROWS, CARD_NAMES, RARITY_WEIGHTS, findLonCard, buildLonCandidates, VERIFIED_EFFECT_IDS, VERIFIED_NORMAL_IDS, VERIFIED_FUSION_IDS, VERIFIED_NON_EFFECT_IDS };
