-- MetaDuel 0.15.40 — dados novos para a Central dos Clãs.
-- Execute no banco utilizado pelo jogo (DB_NAME). É seguro repetir após aplicação.
USE duel_online;
DELIMITER //
CREATE PROCEDURE upgrade_clan_hub_if_missing()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clans' AND COLUMN_NAME='diamonds_vault') THEN
    ALTER TABLE clans ADD COLUMN diamonds_vault BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER coins_vault;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clan_members' AND COLUMN_NAME='earned_points') THEN
    ALTER TABLE clan_members ADD COLUMN earned_points BIGINT NOT NULL DEFAULT 0 AFTER role;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clan_vault_transactions' AND COLUMN_NAME='currency') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='A migration 011_clans_guilds.sql deve ser executada primeiro.';
  END IF;
  ALTER TABLE clan_vault_transactions MODIFY COLUMN currency ENUM('coins','diamonds','tournament_chips') NOT NULL;
  ALTER TABLE clan_vault_transactions MODIFY COLUMN transaction_type ENUM('ranked_contribution','tournament_contribution','distribution','admin_adjustment','member_donation') NOT NULL;
END//
CALL upgrade_clan_hub_if_missing()//
DROP PROCEDURE upgrade_clan_hub_if_missing//
DELIMITER ;

CREATE TABLE IF NOT EXISTS clan_chat_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  message VARCHAR(400) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clan_chat_clan FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_chat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_clan_chat_recent (clan_id,id),
  INDEX idx_clan_chat_user (clan_id,user_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- earned_points começa em zero para membros legados: pontos antigos não podem ser
-- atribuídos retroativamente a pessoas sem histórico de mudança de associação.
-- diamonds_vault só é abastecido por doação explícita de Diamantes já possuídos.
