CREATE TABLE IF NOT EXISTS battle_pass_control (
 id TINYINT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO battle_pass_control(id) VALUES(1);
CREATE TABLE IF NOT EXISTS battle_passes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 published BOOLEAN NOT NULL DEFAULT FALSE,
 starts_epoch BIGINT UNSIGNED NOT NULL,
 ends_epoch BIGINT UNSIGNED NOT NULL,
 config_json JSON NOT NULL,
 INDEX idx_pass_window(published,starts_epoch,ends_epoch)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS battle_pass_players (
 pass_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 xp INT UNSIGNED NOT NULL DEFAULT 0,
 premium BOOLEAN NOT NULL DEFAULT FALSE,
 PRIMARY KEY(pass_id,user_id),
 FOREIGN KEY(pass_id) REFERENCES battle_passes(id),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS battle_pass_mission_claims (
 pass_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 mission_id INT UNSIGNED NOT NULL,
 period_key VARCHAR(12) NOT NULL,
 xp INT UNSIGNED NOT NULL,
 PRIMARY KEY(pass_id,user_id,mission_id,period_key),
 FOREIGN KEY(pass_id,user_id) REFERENCES battle_pass_players(pass_id,user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS battle_pass_reward_claims (
 pass_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 level_number TINYINT UNSIGNED NOT NULL,
 track ENUM('free','premium') NOT NULL,
 PRIMARY KEY(pass_id,user_id,level_number,track),
 FOREIGN KEY(pass_id,user_id) REFERENCES battle_pass_players(pass_id,user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
