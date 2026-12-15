USE duel_online;

-- Saldo independente de Diamantes. Ouro continua armazenado na coluna `coins`
-- para preservar compatibilidade com todas as rotas e processos já existentes.
DELIMITER //
CREATE PROCEDURE add_diamond_economy_if_missing()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='diamonds') THEN
    ALTER TABLE users ADD COLUMN diamonds BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER coins;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='user_economy_log' AND COLUMN_NAME='diamond_delta') THEN
    ALTER TABLE user_economy_log ADD COLUMN diamond_delta BIGINT NOT NULL DEFAULT 0 AFTER coin_delta;
  END IF;
END//
CALL add_diamond_economy_if_missing()//
DROP PROCEDURE add_diamond_economy_if_missing//
DELIMITER ;

CREATE TABLE IF NOT EXISTS diamond_donations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  contribution_reference VARCHAR(120) NOT NULL,
  donation_amount_brl DECIMAL(12,2) NOT NULL,
  diamonds_credited BIGINT UNSIGNED NOT NULL,
  confirmed_by VARCHAR(80) NOT NULL,
  note VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_diamond_contribution_reference (contribution_reference),
  CONSTRAINT fk_diamond_donations_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_diamond_donations_user_created (user_id, created_at)
) ENGINE=InnoDB;

-- Nenhum Diamante é distribuído automaticamente. Créditos somente após
-- confirmação manual da doação pelo operador, usando scripts/grant-diamonds.js.
