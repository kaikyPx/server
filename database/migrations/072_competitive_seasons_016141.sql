-- MetaDuel 0.16.141 — temporadas temáticas de 30 dias, com recibos de premiação e reset auditável.
-- DDL aditiva, idempotente. BACKUP do MySQL antes da instalação.
CREATE TABLE IF NOT EXISTS competitive_season_control (
 id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 active_season_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT IGNORE INTO competitive_season_control (id, active_season_id) VALUES (1,NULL);
CREATE TABLE IF NOT EXISTS competitive_seasons (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 title VARCHAR(100) NOT NULL,
 description VARCHAR(255) NOT NULL DEFAULT '',
 theme VARCHAR(20) NOT NULL DEFAULT 'arcane',
 status VARCHAR(16) NOT NULL DEFAULT 'active',
 starts_at DATETIME NOT NULL,
 ends_at DATETIME NOT NULL,
 finished_at DATETIME NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 finished_by BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_season_period (starts_at, ends_at), INDEX idx_season_status (status)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS competitive_season_prizes (
 season_id BIGINT UNSIGNED NOT NULL,
 bracket_code VARCHAR(10) NOT NULL,
 position_from SMALLINT UNSIGNED NOT NULL,
 position_to SMALLINT UNSIGNED NOT NULL,
 gold BIGINT UNSIGNED NOT NULL DEFAULT 0,
 diamonds BIGINT UNSIGNED NOT NULL DEFAULT 0,
 trophy_title VARCHAR(120) NOT NULL,
 trophy_image_url VARCHAR(500) NOT NULL,
 PRIMARY KEY(season_id,bracket_code),
 UNIQUE KEY uq_season_from (season_id,position_from),
 CONSTRAINT fk_season_prizes_season FOREIGN KEY(season_id) REFERENCES competitive_seasons(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS competitive_season_standings (
 season_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 placement INT UNSIGNED NOT NULL,
 rating_before INT NOT NULL,
 season_points INT NOT NULL DEFAULT 0,
 games INT UNSIGNED NOT NULL,
 wins INT UNSIGNED NOT NULL,
 losses INT UNSIGNED NOT NULL,
 PRIMARY KEY(season_id,user_id),
 UNIQUE KEY uq_season_placement (season_id, placement),
 CONSTRAINT fk_season_standings_season FOREIGN KEY(season_id) REFERENCES competitive_seasons(id),
 CONSTRAINT fk_season_standings_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS competitive_season_awards (
 season_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 placement INT UNSIGNED NOT NULL,
 bracket_code VARCHAR(10) NOT NULL,
 gold BIGINT UNSIGNED NOT NULL,
 diamonds BIGINT UNSIGNED NOT NULL,
 trophy_title VARCHAR(120) NOT NULL,
 trophy_image_url VARCHAR(500) NOT NULL,
 awarded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(season_id,user_id),
 UNIQUE KEY uq_season_award_position (season_id,placement),
 CONSTRAINT fk_season_awards_season FOREIGN KEY(season_id) REFERENCES competitive_seasons(id),
 CONSTRAINT fk_season_awards_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS competitive_season_rating_resets (
 season_id BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 before_rating INT NOT NULL,
 after_rating INT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (season_id,user_id),
 CONSTRAINT fk_season_resets_season FOREIGN KEY(season_id) REFERENCES competitive_seasons(id),
 CONSTRAINT fk_season_resets_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
