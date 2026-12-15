-- MetaDuel v0.16.09: gerenciador de decks estruturais.
-- As duas listas históricas são importadas uma única vez pela aplicação ao iniciar a loja;
-- exclusões posteriores NÃO são recriadas automaticamente.
CREATE TABLE IF NOT EXISTS shop_structure_decks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  subtitle VARCHAR(130) NOT NULL DEFAULT '',
  description VARCHAR(800) NOT NULL DEFAULT '',
  price_coins INT UNSIGNED NOT NULL DEFAULT 750,
  cover_card_id BIGINT UNSIGNED NULL,
  accent VARCHAR(20) NOT NULL DEFAULT 'gold',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_shop_structure_order (is_active, sort_order, id),
  CONSTRAINT fk_shop_structure_cover FOREIGN KEY (cover_card_id) REFERENCES cards(id) ON DELETE SET NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS shop_structure_deck_cards (
  structure_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  quantity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  deck_section ENUM('main','extra') NOT NULL DEFAULT 'main',
  rarity VARCHAR(24) NOT NULL DEFAULT 'common',
  PRIMARY KEY (structure_id, card_id),
  CONSTRAINT fk_shop_structure_cards_structure FOREIGN KEY (structure_id) REFERENCES shop_structure_decks(id) ON DELETE CASCADE,
  CONSTRAINT fk_shop_structure_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS shop_structure_bootstrap (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  seeded BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;
