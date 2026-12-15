USE duel_online;

-- Migração idempotente para bancos já existentes. Pode ser executada mais de uma vez.
SET @schema_name = DATABASE();
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='ranked')=0,
  'ALTER TABLE duels ADD COLUMN ranked BOOLEAN NOT NULL DEFAULT FALSE AFTER status', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='result_applied')=0,
  'ALTER TABLE duels ADD COLUMN result_applied BOOLEAN NOT NULL DEFAULT FALSE AFTER ranked', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='rating_before_p1')=0,
  'ALTER TABLE duels ADD COLUMN rating_before_p1 INT NULL AFTER result_applied', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='rating_before_p2')=0,
  'ALTER TABLE duels ADD COLUMN rating_before_p2 INT NULL AFTER rating_before_p1', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='rating_change_p1')=0,
  'ALTER TABLE duels ADD COLUMN rating_change_p1 INT NULL AFTER rating_before_p2', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='rating_change_p2')=0,
  'ALTER TABLE duels ADD COLUMN rating_change_p2 INT NULL AFTER rating_change_p1', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
