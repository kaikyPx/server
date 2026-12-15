'use strict';

// Correção 0.16.18: passcodes e identidades dos Monstros Normais de Metal Raiders
// (TCG 2002-06-26) e de Tiger Axe (Tournament Pack: 1st Season, 2002-09-01).
// Estes registros foram identificados no MySQL de produção sem first_tcg_date.
// Nunca autorizar uma carta só pelo nome, por passcode isolado, ou por tipo.
// Referências de edição: Konami METAL RAIDERS (144 cartas, 26/06/2002),
// Tournament Pack: 1st Season (TP1-012, 01/09/2002).
const { normalizeYugiCardName } = require('./starter-deck-yugi');
const { METAL_RAIDERS_CARD_NAMES } = require('./metal-raiders-pack');
const { TOURNAMENT_PACK_CARD_NAMES } = require('./tournament-pack');

const METAL_RAIDERS_DATE = '2002-06-26';
const TP1_DATE = '2002-09-01';

// O nome do catálogo permanece inalterado, inclusive a versão PT-BR Tiger Axe.
const RECORDS = Object.freeze([
  [42431843, 'Ancient Brain'],
  [43230671, 'Ancient Lizard Warrior'],
  [20277860, 'Armored Zombie'],
  [18246479, 'Battle Steer'],
  [87564352, 'Blackland Fire Dragon'],
  [41396436, 'Blue-Winged Crown'],
  [81386177, 'Bottom Dweller'],
  [67494157, 'Crawling Dragon'],
  [76446915, 'Disk Magician'],
  [60862676, 'Flame Cerebrus'],
  [49888191, 'Garnecia Elefantis'],
  [5818798, 'Gazelle the King of Mythical Beasts'],
  [8471389, 'Giga-Tech Wolf'],
  [58314394, 'Ground Attacker Bugroth'],
  [89272878, 'Guardian of the Labyrinth'],
  [76812113, 'Harpie Lady'],
  [64501875, 'Hibikime'],
  [80141480, 'Hunter Spider'],
  [2118022, 'Hyosube'],
  [14851496, 'Jellyfish'],
  [88979991, 'Killer Needle'],
  [69455834, 'King of Yamimakai'],
  [17358176, 'Lady of Faith'],
  [87322377, 'Launcher Spider'],
  [10538007, 'Leogun'],
  [21817254, 'Mega Thunderball'],
  [55784832, 'Morinphen'],
  [7805359, 'Niwatori'],
  [86088138, 'Ocubeam'],
  [58192742, 'Petit Moth'],
  [549481, 'Prevent Rat'],
  [10071456, 'Protector of the Throne'],
  [68846917, 'Rock Ogre Grotto #1'],
  [66602787, 'Saggi the Dark Clown'],
  [69572024, 'Tongyo'],
  [78780140, 'Trent'],
  [2483611, 'Water Omotics']
].map(([id, name]) => Object.freeze({ id, name, set: 'Metal Raiders', date: METAL_RAIDERS_DATE, aliases: Object.freeze([name]) })).concat([
  Object.freeze({ id: 49791927, name: 'Tiger Axe', set: 'Tournament Pack: 1st Season', date: TP1_DATE, aliases: Object.freeze(['Tiger Axe', 'Tigre do Machado']) })
]));

const CLASSIC_NORMAL_DATE_REPAIRS = Object.freeze(RECORDS);
const CLASSIC_NORMAL_DATE_REPAIR_IDS = Object.freeze(RECORDS.map(card => card.id));
const byId = new Map(RECORDS.map(record => [record.id, record]));
const knownNameKeys = new Set(RECORDS.flatMap(record => record.aliases.map(normalizeYugiCardName)));

function isCatalogRepairNormalName(name) {
  return knownNameKeys.has(normalizeYugiCardName(name));
}

// Verificação independente das coleções existentes, antes de qualquer alteração.
for (const record of RECORDS) {
  const permittedNames = record.set === 'Metal Raiders' ? METAL_RAIDERS_CARD_NAMES : TOURNAMENT_PACK_CARD_NAMES;
  if (!permittedNames.some(name => normalizeYugiCardName(name) === normalizeYugiCardName(record.name))) {
    throw new Error(`Monstro Normal não pertence ao manifesto da coleção: ${record.name}`);
  }
}

function matchingRecord(card) {
  const id = Number(card?.id ?? card?.card_id);
  const record = Number.isSafeInteger(id) ? byId.get(id) : null;
  if (!record || String(card?.card_type ?? card?.type ?? '').trim().toLowerCase() !== 'normal monster') return null;
  return record.aliases.some(name => normalizeYugiCardName(name) === normalizeYugiCardName(card?.name)) ? record : null;
}

// A API pode omitir first_tcg_date, mas não pode mudar o conjunto de passcodes aprovados.
// Rejeitamos datas explícitas posteriores ao cutoff em card-eligibility.js.
function verifiedClassicNormalFallback(card) {
  return Boolean(matchingRecord(card));
}

// Reparação idempotente e transacional. Atualiza APENAS first_tcg_date nula
// em linhas existentes com ID, nome E tipo correspondentes ao manifesto.
// Não modifica is_in_game, nomes, imagens, efeitos, decks, estoque ou configurações.
async function repairMissingClassicNormalDates(pool) {
  const connection = await pool.getConnection();
  let updated = 0;
  try {
    await connection.beginTransaction();
    const placeholders = RECORDS.map(() => '?').join(',');
    const [rows] = await connection.execute(
      `SELECT id, name, card_type, first_tcg_date FROM cards WHERE id IN (${placeholders}) FOR UPDATE`,
      CLASSIC_NORMAL_DATE_REPAIR_IDS
    );
    for (const card of rows) {
      const record = matchingRecord(card);
      if (!record || card.first_tcg_date != null) continue;
      const [result] = await connection.execute(
        `UPDATE cards SET first_tcg_date=? WHERE id=? AND card_type='Normal Monster' AND first_tcg_date IS NULL`,
        [record.date, record.id]
      );
      updated += Number(result.affectedRows || 0);
    }
    await connection.commit();
    return updated;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  CLASSIC_NORMAL_DATE_REPAIRS, CLASSIC_NORMAL_DATE_REPAIR_IDS,
  matchingRecord, isCatalogRepairNormalName, verifiedClassicNormalFallback, repairMissingClassicNormalDates
};
