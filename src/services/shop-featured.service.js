'use strict';
const { pool } = require('../config/database');
let readyPromise;
async function ensureShopFeatured() {
  if (!readyPromise) {
    readyPromise = pool.execute(`CREATE TABLE IF NOT EXISTS shop_featured_cards (
      card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      sort_order INT NOT NULL DEFAULT 0,
      changed_by BIGINT UNSIGNED NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_shop_featured_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE,
      INDEX idx_shop_featured_order (sort_order, card_id)
    ) ENGINE=InnoDB`).catch(error => { readyPromise = null; throw error; });
  }
  await readyPromise;
}
async function listShopFeatured() {
  await ensureShopFeatured();
  const [rows] = await pool.execute(`SELECT c.id, c.name, c.image_url AS imageUrl, s.sort_order AS sortOrder
    FROM shop_featured_cards s JOIN cards c ON c.id=s.card_id
    WHERE c.is_in_game=TRUE ORDER BY s.sort_order, s.card_id LIMIT 12`);
  return rows.map(row => ({ id: Number(row.id), name: row.name, imageUrl: row.imageUrl, sortOrder: Number(row.sortOrder) }));
}
async function replaceShopFeatured(rawIds, userId) {
  if (!Array.isArray(rawIds) || rawIds.length > 12) {
    const error = new Error('Escolha no máximo 12 cartas.'); error.status = 400; throw error;
  }
  const ids = rawIds.map(Number);
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
    const error = new Error('Lista de cartas inválida ou duplicada.'); error.status = 400; throw error;
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      const [cards] = await connection.execute(`SELECT id FROM cards WHERE id IN (${placeholders}) AND is_in_game=TRUE`, ids);
      if (cards.length !== ids.length) {
        const error = new Error('Uma ou mais cartas não estão habilitadas no catálogo.'); error.status = 400; throw error;
      }
    }
    await connection.execute('DELETE FROM shop_featured_cards');
    for (let i = 0; i < ids.length; i++) {
      await connection.execute('INSERT INTO shop_featured_cards (card_id, sort_order, changed_by) VALUES (?,?,?)', [ids[i], i, userId]);
    }
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
module.exports = { ensureShopFeatured, listShopFeatured, replaceShopFeatured };
