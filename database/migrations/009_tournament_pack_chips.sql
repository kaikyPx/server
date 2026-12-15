USE duel_online;

-- Nova moeda independente. Nenhum saldo comum é convertido ou removido.
DELIMITER //
CREATE PROCEDURE add_tournament_chips_columns_if_missing()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='tournament_chips') THEN
    ALTER TABLE users ADD COLUMN tournament_chips BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER coins;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='card_packs' AND COLUMN_NAME='price_currency') THEN
    ALTER TABLE card_packs ADD COLUMN price_currency ENUM('coins','tournament_chips') NOT NULL DEFAULT 'coins' AFTER price_coins;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='card_packs' AND COLUMN_NAME='price_tournament_chips') THEN
    ALTER TABLE card_packs ADD COLUMN price_tournament_chips INT UNSIGNED NOT NULL DEFAULT 0 AFTER price_currency;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='user_economy_log' AND COLUMN_NAME='tournament_chip_delta') THEN
    ALTER TABLE user_economy_log ADD COLUMN tournament_chip_delta BIGINT NOT NULL DEFAULT 0 AFTER coin_delta;
  END IF;
END//
CALL add_tournament_chips_columns_if_missing()//
DROP PROCEDURE add_tournament_chips_columns_if_missing//
DELIMITER ;

-- A migration não credita chips gratuitamente. Eles são recebidos ao concluir duelos ranqueados.
