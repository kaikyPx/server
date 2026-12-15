'use strict';

/**
 * Acrescenta cartas recém-aprovadas ao LON previamente editado no Pegasus.
 *
 * O estado "gerenciado" protege nome/capa/preço/raridades/pesos e exclusões
 * intencionais. A tabela de histórico registra quais IDs já foram oferecidos
 * ao booster: se o administrador os excluir posteriormente, não reaparecem
 * ao reiniciar. A sincronização é aditiva e só ocorre para cartas do LON já
 * habilitadas em cards.is_in_game e permitidas pela banlist.
 */
async function appendNewApprovedLonCards(pool, approvedCandidates, slug = 'labyrinth-of-nightmare') {
  const approved = [];
  const candidatesSeen = new Set();
  for (const item of Array.isArray(approvedCandidates) ? approvedCandidates : []) {
    const id = Number(item.id);
    const weight = Number(item.weight);
    if (!Number.isSafeInteger(id) || id <= 0 || candidatesSeen.has(id)) continue;
    if (!Number.isInteger(weight) || weight <= 0 || weight > 1_000_000) continue;
    if (!['common', 'rare', 'super rare', 'ultra rare', 'secret rare'].includes(item.rarity)) continue;
    candidatesSeen.add(id);
    approved.push({ id, rarity: item.rarity, weight });
  }
  if (!approved.length) return { packFound: false, added: 0, alreadyTracked: 0 };

  // Permite também partidas antigas que não possuíam coluna de sincronização.
  // Criada uma vez com IF NOT EXISTS; não modifica outras tabelas, nem cartas.
  await pool.execute(`CREATE TABLE IF NOT EXISTS shop_official_pack_card_history (
    pack_id BIGINT UNSIGNED NOT NULL,
    card_id BIGINT UNSIGNED NOT NULL,
    first_synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (pack_id, card_id),
    CONSTRAINT fk_shop_official_pack_history_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // A mesma linha FOR UPDATE é usada pelo editor Pegasus. Não corrompemos
    // uma edição simultânea nem removemos qualquer associação já existente.
    const [packs] = await connection.execute('SELECT id FROM card_packs WHERE slug=? LIMIT 1 FOR UPDATE', [slug]);
    if (!packs.length) {
      await connection.commit();
      return { packFound: false, added: 0, alreadyTracked: 0 };
    }
    const packId = Number(packs[0].id);
    const [cardRows] = await connection.execute('SELECT DISTINCT card_id FROM card_pack_cards WHERE pack_id=?', [packId]);
    const currentIds = new Set(cardRows.map(row => Number(row.card_id)));
    const [historyRows] = await connection.execute('SELECT card_id FROM shop_official_pack_card_history WHERE pack_id=?', [packId]);
    const trackedIds = new Set(historyRows.map(row => Number(row.card_id)));

    // Semeia o histórico com cartas existentes; editar/remover depois permanece possível.
    for (const id of currentIds) {
      if (!trackedIds.has(id)) {
        await connection.execute('INSERT IGNORE INTO shop_official_pack_card_history (pack_id,card_id) VALUES (?,?)', [packId, id]);
        trackedIds.add(id);
      }
    }
    let added = 0;
    for (const card of approved) {
      if (currentIds.has(card.id) || trackedIds.has(card.id)) continue;
      await connection.execute('INSERT INTO card_pack_cards (pack_id,card_id,rarity,weight) VALUES (?,?,?,?)',
        [packId, card.id, card.rarity, card.weight]);
      await connection.execute('INSERT IGNORE INTO shop_official_pack_card_history (pack_id,card_id) VALUES (?,?)',
        [packId, card.id]);
      currentIds.add(card.id);
      trackedIds.add(card.id);
      added += 1;
    }
    await connection.commit();
    return { packFound: true, added, alreadyTracked: currentIds.size - added };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { appendNewApprovedLonCards };
