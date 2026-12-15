'use strict';

// Impressões de Monstros Normais verificadas nos sets clássicos. A YGOPRODeck
// pode omitir alguns desses passcodes em pt e en, sobretudo TP1/TP2/SRL.
// Este fallback deliberadamente NÃO inclui efeitos, Fusões ou Rituais.
// ATK/DEF, datas e passcodes conferidos em listas TCG e fichas das cartas.
const RECORDS = Object.freeze([
  { id: 7892180, name: 'Psychic Kappa', set: 'Spell Ruler', date: '2002-09-16', level: 2, atk: 400, def: 1000, race: 'Aqua', attribute: 'WATER' },
  { id: 29692206, name: 'Twin Long Rods #2', set: 'Spell Ruler', date: '2002-09-16', level: 3, atk: 850, def: 700, race: 'Aqua', attribute: 'WATER' },
  { id: 56789759, name: 'Tyhone #2', set: 'Spell Ruler', date: '2002-09-16', level: 6, atk: 1700, def: 1900, race: 'Dragon', attribute: 'FIRE' },
  { id: 49791927, name: 'Tiger Axe', set: 'Tournament Pack: 1st Season', date: '2002-09-01', level: 4, atk: 1300, def: 1100, race: 'Beast-Warrior', attribute: 'EARTH' },
  { id: 10262698, name: 'The Statue of Easter Island', set: 'Tournament Pack: 1st Season', date: '2002-09-01', level: 4, atk: 1100, def: 1400, race: 'Rock', attribute: 'EARTH' },
  { id: 57405307, name: 'Winged Dragon, Guardian of the Fortress #2', set: 'Tournament Pack: 1st Season', date: '2002-09-01', level: 4, atk: 1200, def: 1000, race: 'Winged Beast', attribute: 'WIND' },
  { id: 82065276, name: 'Oscillo Hero', set: 'Tournament Pack: 1st Season', date: '2002-09-01', level: 3, atk: 1250, def: 700, race: 'Warrior', attribute: 'EARTH' },
  { id: 96967123, name: 'Dharma Cannon', set: 'Tournament Pack: 2nd Season', date: '2002-10-01', level: 2, atk: 900, def: 500, race: 'Machine', attribute: 'DARK' },
  { id: 71068263, name: 'Stuffed Animal', set: 'Tournament Pack: 2nd Season', date: '2002-10-01', level: 3, atk: 1200, def: 900, race: 'Warrior', attribute: 'EARTH' }
].map(record => Object.freeze(record)));

const VERIFIED_CLASSIC_NORMAL_IDS = Object.freeze(RECORDS.map(record => record.id));

// Importação idempotente: nunca sobrescreve uma carta já existente, uma conta
// de jogador, inventário, composição de booster ou preço configurado pelo admin.
async function ensureVerifiedClassicNormalMonsters(executor) {
  let inserted = 0;
  for (const card of RECORDS) {
    const [result] = await executor.execute(`INSERT IGNORE INTO cards
      (id, name, card_type, frame_type, description, atk, def, level_value,
       race, attribute_value, first_tcg_date, image_url, source_url, is_in_game)
      VALUES (?, ?, 'Normal Monster', 'normal', '', ?, ?, ?, ?, ?, ?, ?, NULL, FALSE)`,
      [card.id, card.name, card.atk, card.def, card.level, card.race, card.attribute, card.date,
        `https://images.ygoprodeck.com/images/cards/${card.id}.jpg`]);
    if (Number(result.affectedRows) === 1) inserted++;
  }
  return inserted;
}

module.exports = { VERIFIED_CLASSIC_NORMALS: RECORDS, VERIFIED_CLASSIC_NORMAL_IDS, ensureVerifiedClassicNormalMonsters };
