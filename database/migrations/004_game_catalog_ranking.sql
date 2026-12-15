USE duel_online;

-- Catálogo explicitamente habilitado pelo jogo. Cartas sincronizadas da API
-- permanecem ocultas até serem incluídas no pool ativo.
DELIMITER //
CREATE PROCEDURE add_is_in_game_if_missing()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cards' AND COLUMN_NAME = 'is_in_game'
  ) THEN
    ALTER TABLE cards ADD COLUMN is_in_game BOOLEAN NOT NULL DEFAULT FALSE AFTER source_url;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cards' AND INDEX_NAME = 'idx_cards_game_name'
  ) THEN
    CREATE INDEX idx_cards_game_name ON cards (is_in_game, name);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'duels' AND INDEX_NAME = 'idx_duels_ranked_results'
  ) THEN
    CREATE INDEX idx_duels_ranked_results ON duels (ranked, status, result_applied, winner_id);
  END IF;
END//
CALL add_is_in_game_if_missing()//
DROP PROCEDURE add_is_in_game_if_missing//
DELIMITER ;
