USE duel_online;

CREATE TABLE IF NOT EXISTS clans (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(32) NOT NULL,
  tag VARCHAR(6) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  emblem VARCHAR(12) NOT NULL DEFAULT '⚔',
  logo_url VARCHAR(255) NULL,
  leader_id BIGINT UNSIGNED NOT NULL,
  coins_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
  chips_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
  rating_points BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_clans_name (name),
  UNIQUE KEY uq_clans_tag (tag),
  CONSTRAINT fk_clans_leader FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_clans_ranking (rating_points, id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clan_members (
  clan_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  role ENUM('leader','vice_leader','officer','member','recruit') NOT NULL DEFAULT 'recruit',
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (clan_id,user_id),
  UNIQUE KEY uq_clan_member_user (user_id),
  CONSTRAINT fk_clan_members_clan FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_members_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_clan_members_role (clan_id,role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clan_join_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  message VARCHAR(250) NOT NULL DEFAULT '',
  status ENUM('pending','accepted','rejected','cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_clan_join_request (clan_id,user_id),
  CONSTRAINT fk_clan_requests_clan FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_requests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_clan_requests_pending (clan_id,status,created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clan_vault_transactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  target_user_id BIGINT UNSIGNED NULL,
  currency ENUM('coins','tournament_chips') NOT NULL,
  amount BIGINT UNSIGNED NOT NULL,
  transaction_type ENUM('ranked_contribution','tournament_contribution','distribution','admin_adjustment') NOT NULL,
  note VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_clan_vault_tx_clan FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_vault_tx_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_clan_vault_tx_target FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_clan_vault_history (clan_id,created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clan_trophies (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  tournament_id BIGINT UNSIGNED NOT NULL,
  tournament_title VARCHAR(100) NOT NULL,
  winner_user_id BIGINT UNSIGNED NOT NULL,
  trophy_type ENUM('gold','silver','bronze') NOT NULL DEFAULT 'gold',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_clan_tournament_trophy (clan_id,tournament_id,trophy_type),
  CONSTRAINT fk_clan_trophies_clan FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_trophies_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_clan_trophies_winner FOREIGN KEY (winner_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_clan_trophies_showcase (clan_id,created_at)
) ENGINE=InnoDB;
