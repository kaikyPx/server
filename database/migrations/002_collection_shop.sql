USE duel_online;

-- Migration idempotente: pode ser executada tanto em um banco antigo quanto
-- após o schema.sql novo. Recomenda-se fazer backup antes de migrar.
DELIMITER //
CREATE PROCEDURE add_coins_column_if_missing()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'coins'
  ) THEN
    ALTER TABLE users ADD COLUMN coins BIGINT UNSIGNED NOT NULL DEFAULT 1000;
  END IF;
END//
CALL add_coins_column_if_missing()//
DROP PROCEDURE add_coins_column_if_missing//
DELIMITER ;

CREATE TABLE IF NOT EXISTS user_cards (
  user_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  rarity VARCHAR(24) NOT NULL DEFAULT 'common',
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  first_acquired_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, card_id, rarity),
  CONSTRAINT fk_user_cards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT,
  INDEX idx_user_cards_card (card_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS card_packs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  price_coins INT UNSIGNED NOT NULL,
  cards_per_pack TINYINT UNSIGNED NOT NULL DEFAULT 5,
  cover_image_url VARCHAR(500),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS card_pack_cards (
  pack_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  rarity VARCHAR(24) NOT NULL DEFAULT 'common',
  weight INT UNSIGNED NOT NULL DEFAULT 100,
  PRIMARY KEY (pack_id, card_id, rarity),
  CONSTRAINT fk_pack_cards_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE CASCADE,
  CONSTRAINT fk_pack_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT,
  INDEX idx_pack_cards_rarity (pack_id, rarity)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_economy_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  action_type VARCHAR(40) NOT NULL,
  coin_delta BIGINT NOT NULL DEFAULT 0,
  card_id BIGINT UNSIGNED NULL,
  pack_id BIGINT UNSIGNED NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 0,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_economy_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_economy_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE SET NULL,
  CONSTRAINT fk_economy_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE SET NULL,
  INDEX idx_economy_user_created (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_reward_claims (
  user_id BIGINT UNSIGNED NOT NULL,
  reward_key VARCHAR(60) NOT NULL,
  claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, reward_key),
  CONSTRAINT fk_reward_claims_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Migra cartas que já estavam nos decks antigos para a coleção do usuário.
-- Usa a maior quantidade de um deck individual, para não duplicar cartas só
-- porque a mesma lista foi salva em mais de um deck.
INSERT INTO user_cards (user_id, card_id, rarity, quantity)
SELECT d.user_id, dc.card_id, 'common', MAX(dc.quantity)
FROM decks d JOIN deck_cards dc ON dc.deck_id = d.id
GROUP BY d.user_id, dc.card_id
ON DUPLICATE KEY UPDATE quantity = GREATEST(user_cards.quantity, VALUES(quantity));
