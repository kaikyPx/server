USE duel_online;
-- Valores antigos são preservados; somente o DEFAULT de novas contas muda.
ALTER TABLE users MODIFY COLUMN coins BIGINT UNSIGNED NOT NULL DEFAULT 15000;

-- Prêmio sequencial de 30 resgates; data é computada no fuso America/Fortaleza.
CREATE TABLE IF NOT EXISTS user_daily_login_progress (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  last_day TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_claim_date DATE NULL,
  cycles_completed INT UNSIGNED NOT NULL DEFAULT 0,
  total_claims BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_daily_login_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_daily_login_claims (
  user_id BIGINT UNSIGNED NOT NULL,
  claim_date DATE NOT NULL,
  cycle_day TINYINT UNSIGNED NOT NULL,
  coins INT UNSIGNED NOT NULL,
  diamonds INT UNSIGNED NOT NULL DEFAULT 0,
  pack_id BIGINT UNSIGNED NULL,
  card_rewards JSON NULL,
  claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, claim_date),
  INDEX idx_daily_login_claims_user_date (user_id, claim_date),
  CONSTRAINT fk_daily_login_claim_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_daily_login_claim_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- O resgate é transacional; nenhum usuário recebe retroativos ao migrar.
