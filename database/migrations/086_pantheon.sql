CREATE TABLE IF NOT EXISTS pantheon_seasons (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_user_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(100) NOT NULL,
 starts_at DATETIME NOT NULL,
 ends_at DATETIME NOT NULL,
 status ENUM('active','finished') NOT NULL DEFAULT 'active',
 finished_at DATETIME NULL,
 INDEX idx_pantheon_status(status,ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS pantheon_rewards (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 season_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(100) NOT NULL,
 placement_from INT NULL,
 placement_to INT NULL,
 class_key VARCHAR(24) NULL,
 image_url VARCHAR(255) NULL,
 payload JSON NOT NULL,
 FOREIGN KEY(season_id) REFERENCES pantheon_seasons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS pantheon_results (
 season_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 placement INT NOT NULL,
 points INT NOT NULL,
 wins INT NOT NULL,
 losses INT NOT NULL,
 class_key VARCHAR(24) NOT NULL,
 PRIMARY KEY(season_id,user_id),
 UNIQUE KEY uq_pantheon_placement(season_id,placement),
 FOREIGN KEY(season_id) REFERENCES pantheon_seasons(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS pantheon_awards (
 reward_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 mail_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(reward_id,user_id),
 INDEX idx_pantheon_award_user(user_id),
 FOREIGN KEY(reward_id) REFERENCES pantheon_rewards(id),
 FOREIGN KEY(mail_id) REFERENCES reward_mail(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
