-- MetaDuel v0.16.31 · rode uma vez no banco selecionado (não tem USE).
-- Reaplicável: nenhuma operação apaga registros anteriores.
CREATE TABLE IF NOT EXISTS game_global_chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  message VARCHAR(400) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_global_chat_id (id),
  INDEX idx_global_chat_user_recent (user_id,id),
  CONSTRAINT fk_global_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_cosmetic_inventory (
  user_id BIGINT UNSIGNED NOT NULL,
  item_key VARCHAR(64) NOT NULL,
  bought_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,item_key),
  CONSTRAINT fk_cosmetic_inventory_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_cosmetic_equipment (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  deckbox_key VARCHAR(64) DEFAULT NULL,
  sleeve_key VARCHAR(64) DEFAULT NULL,
  playmat_key VARCHAR(64) DEFAULT NULL,
  frame_key VARCHAR(64) DEFAULT NULL,
  nickname_color VARCHAR(64) DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cosmetic_equipment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS game_nickname_change_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  old_name VARCHAR(32) NOT NULL,
  new_name VARCHAR(32) NOT NULL,
  cost_coins INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_nick_log_user (user_id,id),
  CONSTRAINT fk_nick_log_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
