-- MetaDuel 0.16.135: check-in opcional por torneio e recibos de premiação.
-- Segura para executar novamente; não modifica os torneios antigos para check-in obrigatório.
USE duel_online;
SET @schema_name=DATABASE();
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='tournaments' AND COLUMN_NAME='checkin_required')=0,
 'ALTER TABLE tournaments ADD COLUMN checkin_required TINYINT(1) NOT NULL DEFAULT 0 AFTER min_players','SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='tournament_participants' AND COLUMN_NAME='checked_in_at')=0,
 'ALTER TABLE tournament_participants ADD COLUMN checked_in_at DATETIME NULL AFTER joined_at','SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
CREATE TABLE IF NOT EXISTS tournament_prize_receipts (
 tournament_id BIGINT UNSIGNED NOT NULL,
 placement TINYINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 card_id BIGINT UNSIGNED NOT NULL,
 coins BIGINT UNSIGNED NOT NULL,
 chips BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(tournament_id,placement),
 CONSTRAINT fk_tournament_receipt_tournament FOREIGN KEY(tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
 CONSTRAINT fk_tournament_receipt_user FOREIGN KEY(user_id) REFERENCES users(id),
 CONSTRAINT fk_tournament_receipt_card FOREIGN KEY(card_id) REFERENCES cards(id)
) ENGINE=InnoDB;
