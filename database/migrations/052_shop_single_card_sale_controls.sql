-- MetaDuel v0.16.14: disponibilidade de cartas avulsas administrada individualmente.
-- Ausência de linha: venda habilitada (padrão). As restrições são persistentes.
-- Não altera propriedade das cartas, banlist, boosters ou decks estruturais.
CREATE TABLE IF NOT EXISTS shop_single_card_sale_overrides (
  card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  changed_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_shop_single_sale_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB;
