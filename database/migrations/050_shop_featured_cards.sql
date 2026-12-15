-- MetaDuel v0.16.08: seleção administrativa de cartas em destaque da loja.
CREATE TABLE IF NOT EXISTS shop_featured_cards (
  card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  sort_order INT NOT NULL DEFAULT 0,
  changed_by BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_shop_featured_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE,
  INDEX idx_shop_featured_order (sort_order, card_id)
) ENGINE=InnoDB;
