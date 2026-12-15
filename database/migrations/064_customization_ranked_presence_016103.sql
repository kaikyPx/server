-- MetaDuel 0.16.103 · aplicar UMA VEZ antes de reiniciar a nova versão.
-- Não altera cartas, coleções, pontuação ou histórico já existentes.
CREATE TABLE IF NOT EXISTS game_deck_cosmetic_equipment (
  deck_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  deckbox_key VARCHAR(64) DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_md_deck_cosmetic_user (user_id),
  CONSTRAINT fk_md_deck_cosmetic_deck FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE,
  CONSTRAINT fk_md_deck_cosmetic_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_system_settings (
  setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
  int_value INT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO game_system_settings (setting_key,int_value) VALUES ('nickname_change_diamonds',100);
ALTER TABLE game_nickname_change_log ADD COLUMN cost_diamonds INT UNSIGNED NOT NULL DEFAULT 0;
