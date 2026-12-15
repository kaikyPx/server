'use strict';
const { pool } = require('../config/database');
const { replaceAdminBanlistOverrides } = require('../game/banlist');
let initialized = false, initializing;
async function ensureAdminBanlist() {
  if (initialized) return;
  if (!initializing) initializing = (async () => {
    await pool.execute(`CREATE TABLE IF NOT EXISTS admin_banlist_overrides (
      card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
      status VARCHAR(24) NOT NULL,
      changed_by BIGINT UNSIGNED NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
    ) ENGINE=InnoDB`);
    const [rows] = await pool.execute('SELECT o.card_id,o.status,c.name FROM admin_banlist_overrides o JOIN cards c ON c.id=o.card_id');
    replaceAdminBanlistOverrides(rows);
    initialized = true;
  })().finally(() => { initializing = null; });
  return initializing;
}
async function refreshAdminBanlist() {
  const [rows] = await pool.execute('SELECT o.card_id,o.status,c.name FROM admin_banlist_overrides o JOIN cards c ON c.id=o.card_id');
  replaceAdminBanlistOverrides(rows);
  initialized = true;
}
module.exports = { ensureAdminBanlist, refreshAdminBanlist };
