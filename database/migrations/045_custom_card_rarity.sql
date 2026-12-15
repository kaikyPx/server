-- MetaDuel v0.15.80 — preferências comerciais por carta.
-- Não modifica inventários, cartas já abertas ou patentes.
CREATE TABLE IF NOT EXISTS card_rarity_overrides (
  card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  rarity VARCHAR(24) NOT NULL,
  changed_by BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_card_rarity_overrides_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB;
