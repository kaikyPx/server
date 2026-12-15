-- Additive, idempotent. No fake users, no modification of PvP receipts.
CREATE TABLE IF NOT EXISTS ranked_bot_matches (
 id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
 history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE,
 user_id BIGINT UNSIGNED NOT NULL,
 season_id BIGINT UNSIGNED NOT NULL,
 bot_name VARCHAR(80) NOT NULL,
 status ENUM('active','finished','abandoned') NOT NULL DEFAULT 'active',
 won BOOLEAN NULL,
 rating_before INT NULL,
 rating_change INT NULL,
 coins_earned INT UNSIGNED NULL,
 coins_balance BIGINT NULL,
 chips_balance BIGINT NULL,
 started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 finished_at DATETIME NULL,
 INDEX idx_ranked_bot_season (season_id,status),
 INDEX idx_ranked_bot_user (user_id,finished_at),
 CONSTRAINT fk_ranked_bot_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_ranked_bot_season FOREIGN KEY (season_id) REFERENCES competitive_seasons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
