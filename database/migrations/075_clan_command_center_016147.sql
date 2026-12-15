-- MetaDuel 0.16.147 | Central dos Clãs. Aplicar APÓS migrações 011, 013 e 074.
-- Executar no banco selecionado na conexão MySQL; não usa USE nem apaga dados.
-- Pode ser reaplicada com segurança. XP começa em zero para clãs existentes.
DROP PROCEDURE IF EXISTS upgrade_clan_center_016147;
DELIMITER //
CREATE PROCEDURE upgrade_clan_center_016147()
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='clans' AND COLUMN_NAME='banner_url') THEN
    ALTER TABLE clans ADD COLUMN banner_url VARCHAR(255) NULL AFTER logo_url;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='clans' AND COLUMN_NAME='experience') THEN
    ALTER TABLE clans ADD COLUMN experience BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER rating_points;
  END IF;
END//
CALL upgrade_clan_center_016147()//
DROP PROCEDURE upgrade_clan_center_016147//
DELIMITER ;

CREATE TABLE IF NOT EXISTS clan_announcements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  message VARCHAR(400) NOT NULL,
  pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clan_announcement_clan FOREIGN KEY(clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_announcement_author FOREIGN KEY(author_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_clan_announcements (clan_id,pinned,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clan_activities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  duel_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(32) NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clan_activity_clan FOREIGN KEY(clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_activity_user FOREIGN KEY(actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_clan_ranked_activity (clan_id,duel_id,actor_user_id),
  INDEX idx_clan_activity_recent (clan_id,created_at,id),
  INDEX idx_clan_activity_mission (clan_id,event_type,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clan_mission_claims (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  week_start DATETIME NOT NULL,
  mission_key VARCHAR(32) NOT NULL,
  claimed_by BIGINT UNSIGNED NULL,
  coins_awarded BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clan_claim_clan FOREIGN KEY(clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_claim_user FOREIGN KEY(claimed_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_clan_mission_week (clan_id,week_start,mission_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clan_wars (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  challenger_clan_id BIGINT UNSIGNED NOT NULL,
  defender_clan_id BIGINT UNSIGNED NOT NULL,
  initiated_by BIGINT UNSIGNED NULL,
  status ENUM('pending','active','completed','declined','cancelled') NOT NULL DEFAULT 'pending',
  challenger_score INT UNSIGNED NOT NULL DEFAULT 0,
  defender_score INT UNSIGNED NOT NULL DEFAULT 0,
  winner_clan_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  CONSTRAINT fk_clan_war_challenger FOREIGN KEY(challenger_clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_war_defender FOREIGN KEY(defender_clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_war_initiator FOREIGN KEY(initiated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_clan_war_winner FOREIGN KEY(winner_clan_id) REFERENCES clans(id) ON DELETE SET NULL,
  INDEX idx_clan_war_challenger (challenger_clan_id,status,created_at),
  INDEX idx_clan_war_defender (defender_clan_id,status,created_at),
  INDEX idx_clan_war_active (status,ends_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS clan_war_results (
  war_id BIGINT UNSIGNED NOT NULL,
  duel_id BIGINT UNSIGNED NOT NULL,
  winner_user_id BIGINT UNSIGNED NOT NULL,
  winner_clan_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(war_id,duel_id),
  CONSTRAINT fk_clan_war_result_war FOREIGN KEY(war_id) REFERENCES clan_wars(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_war_result_user FOREIGN KEY(winner_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_war_result_clan FOREIGN KEY(winner_clan_id) REFERENCES clans(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
