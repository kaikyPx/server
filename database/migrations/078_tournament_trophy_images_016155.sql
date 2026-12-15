-- MetaDuel 0.16.155 — arte personalizada dos troféus por torneio e colocação.
-- Aplicar uma vez no MySQL do jogo antes de instalar o hotfix 0.16.155.
-- Idempotente: não altera imagens já salvas, inscrições, resultados ou recibos.
SET @db = DATABASE();
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='tournament_prizes' AND COLUMN_NAME='trophy_image_url')=0,
 'ALTER TABLE tournament_prizes ADD COLUMN trophy_image_url VARCHAR(255) NULL AFTER cosmetic_key',
 'SELECT 1');
PREPARE md_trophy_migration FROM @ddl;
EXECUTE md_trophy_migration;
DEALLOCATE PREPARE md_trophy_migration;
