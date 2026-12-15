-- Additive migration without retroactive attribution or rewards.
CREATE TABLE IF NOT EXISTS referral_codes (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 code CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_ref_code_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS referral_attributions (
 referred_id BIGINT UNSIGNED PRIMARY KEY,
 referrer_id BIGINT UNSIGNED NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_referrer(referrer_id),
 CONSTRAINT fk_ref_referred FOREIGN KEY(referred_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_ref_referrer FOREIGN KEY(referrer_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS referral_rewards (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 referred_id BIGINT UNSIGNED NOT NULL,
 referrer_id BIGINT UNSIGNED NOT NULL,
 source_type ENUM('diamond_purchase','ranked_pvp','ranked_bot') NOT NULL,
 source_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 base_amount BIGINT UNSIGNED NOT NULL,
 reward_amount BIGINT UNSIGNED NOT NULL,
 review_required BOOLEAN NOT NULL DEFAULT FALSE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_ref_reward(source_type,source_id,referred_id),
 INDEX idx_ref_rewards(referrer_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
