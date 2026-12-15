-- Duel Online v0.8.0: data de lançamento TCG usada pelo importador clássico.
-- Migração idempotente: pode ser executada em instalações novas ou existentes.
SET @has_release_date = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cards' AND COLUMN_NAME = 'first_tcg_date');
SET @ddl = IF(@has_release_date = 0,
  'ALTER TABLE cards ADD COLUMN first_tcg_date DATE NULL AFTER archetype', 'SELECT 1');
PREPARE classic_stmt FROM @ddl;
EXECUTE classic_stmt;
DEALLOCATE PREPARE classic_stmt;

SET @has_release_index = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cards' AND INDEX_NAME = 'idx_cards_first_tcg_date');
SET @ddl = IF(@has_release_index = 0,
  'CREATE INDEX idx_cards_first_tcg_date ON cards (first_tcg_date)', 'SELECT 1');
PREPARE classic_stmt FROM @ddl;
EXECUTE classic_stmt;
DEALLOCATE PREPARE classic_stmt;
