-- MetaDuel 0.16.21: imagens de clãs e banners de torneios.
-- Execute no banco do MetaDuel (o mesmo DB_NAME do .env). Reexecutável.
SET @db_name = DATABASE();
SET @clan_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db_name AND TABLE_NAME='clans' AND COLUMN_NAME='logo_url');
SET @sql_clan = IF(@clan_col_exists=0, 'ALTER TABLE clans ADD COLUMN logo_url VARCHAR(255) NULL AFTER emblem', 'SELECT 1');
PREPARE stmt FROM @sql_clan; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @tournament_col_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@db_name AND TABLE_NAME='tournaments' AND COLUMN_NAME='banner_url');
SET @sql_tournament = IF(@tournament_col_exists=0, 'ALTER TABLE tournaments ADD COLUMN banner_url VARCHAR(255) NULL AFTER description', 'SELECT 1');
PREPARE stmt FROM @sql_tournament; EXECUTE stmt; DEALLOCATE PREPARE stmt;
