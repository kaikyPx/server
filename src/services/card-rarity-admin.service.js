// A tabela guarda preferências permanentes; o bootstrap dos packs não a sobrescreve.
'use strict';
const { pool } = require('../config/database');
let prepared = false;
let preparing = null;
async function ensureRarityOverrides() {
  if (prepared) return;
  if (!preparing) preparing = pool.execute(`CREATE TABLE IF NOT EXISTS card_rarity_overrides (
    card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    rarity VARCHAR(24) NOT NULL,
    changed_by BIGINT UNSIGNED NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_card_rarity_overrides_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`).then(() => { prepared = true; }).finally(() => { preparing = null; });
  return preparing;
}
const { isRarityAdmin } = require('../game/card-rarity-editor');
module.exports = { ensureRarityOverrides, isRarityAdmin };
