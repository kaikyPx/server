-- MetaDuel 0.16.153 — Circuito de Torneios. Execute no banco configurado em DB_NAME.
-- Compatível com reexecução: mantém eventos, inscrições, partidas e recibos já existentes.
SET @db=DATABASE();
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournaments' AND COLUMN_NAME='category')=0,
 'ALTER TABLE tournaments ADD COLUMN category ENUM(''weekly'',''monthly'',''flash'',''special'') NOT NULL DEFAULT ''weekly'' AFTER description','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournaments' AND COLUMN_NAME='rules_text')=0,
 'ALTER TABLE tournaments ADD COLUMN rules_text TEXT NULL AFTER category','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournament_prizes' AND COLUMN_NAME='diamonds')=0,
 'ALTER TABLE tournament_prizes ADD COLUMN diamonds INT UNSIGNED NOT NULL DEFAULT 0 AFTER chips','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournament_prize_receipts' AND COLUMN_NAME='diamonds')=0,
 'ALTER TABLE tournament_prize_receipts ADD COLUMN diamonds INT UNSIGNED NOT NULL DEFAULT 0 AFTER chips','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
CREATE TABLE IF NOT EXISTS tournament_admin_actions (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tournament_id BIGINT UNSIGNED NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 action_type VARCHAR(32) NOT NULL,
 reason VARCHAR(250) NOT NULL DEFAULT '',
 details_json JSON NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_tournament_admin_action (tournament_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournament_prizes' AND COLUMN_NAME='cosmetic_key')=0,
 'ALTER TABLE tournament_prizes ADD COLUMN cosmetic_key VARCHAR(64) NULL AFTER diamonds','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
SET @ddl=IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournament_prize_receipts' AND COLUMN_NAME='cosmetic_key')=0,
 'ALTER TABLE tournament_prize_receipts ADD COLUMN cosmetic_key VARCHAR(64) NULL AFTER diamonds','SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
