USE duel_online;

CREATE TABLE IF NOT EXISTS tournaments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  starts_at DATETIME NOT NULL,
  status ENUM('scheduled','live','completed','cancelled') NOT NULL DEFAULT 'scheduled',
  format ENUM('MD1') NOT NULL DEFAULT 'MD1',
  max_players SMALLINT UNSIGNED NOT NULL DEFAULT 16,
  min_players SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  created_by BIGINT UNSIGNED NOT NULL,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  cancellation_reason VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tournaments_creator FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_tournaments_schedule (status, starts_at),
  INDEX idx_tournaments_creator (created_by, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_participants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  deck_id BIGINT UNSIGNED NOT NULL,
  status ENUM('registered','active','eliminated','champion','runner_up','third_place','no_show') NOT NULL DEFAULT 'registered',
  seed SMALLINT UNSIGNED NULL,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tournament_participant (tournament_id, user_id),
  CONSTRAINT fk_tournament_participants_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tournament_participants_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tournament_participants_deck FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE RESTRICT,
  INDEX idx_tournament_participants_status (tournament_id, status, seed)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_matches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  round_no SMALLINT UNSIGNED NOT NULL,
  match_no SMALLINT UNSIGNED NOT NULL,
  bracket_type ENUM('main','third_place') NOT NULL DEFAULT 'main',
  player1_id BIGINT UNSIGNED NULL,
  player2_id BIGINT UNSIGNED NULL,
  player1_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  player2_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  winner_id BIGINT UNSIGNED NULL,
  duel_id BIGINT UNSIGNED NULL,
  status ENUM('pending','ready','starting','active','completed','bye','forfeit','cancelled') NOT NULL DEFAULT 'pending',
  next_match_id BIGINT UNSIGNED NULL,
  next_slot ENUM('player1','player2') NULL,
  loser_next_match_id BIGINT UNSIGNED NULL,
  loser_next_slot ENUM('player1','player2') NULL,
  ready_at DATETIME NULL,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  result_note VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tournament_match_round (tournament_id, bracket_type, round_no, match_no),
  CONSTRAINT fk_tournament_matches_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tournament_matches_player1 FOREIGN KEY (player1_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_tournament_matches_player2 FOREIGN KEY (player2_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_tournament_matches_winner FOREIGN KEY (winner_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_tournament_matches_next FOREIGN KEY (next_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL,
  CONSTRAINT fk_tournament_matches_loser_next FOREIGN KEY (loser_next_match_id) REFERENCES tournament_matches(id) ON DELETE SET NULL,
  INDEX idx_tournament_matches_dispatch (status, ready_at),
  INDEX idx_tournament_matches_tournament (tournament_id, round_no, match_no)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_prizes (
  tournament_id BIGINT UNSIGNED NOT NULL,
  placement TINYINT UNSIGNED NOT NULL,
  coins BIGINT UNSIGNED NOT NULL DEFAULT 0,
  chips BIGINT UNSIGNED NOT NULL DEFAULT 0,
  card_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (tournament_id, placement),
  CONSTRAINT fk_tournament_prizes_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tournament_prizes_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT,
  CONSTRAINT chk_tournament_prize_place CHECK (placement BETWEEN 1 AND 3)
) ENGINE=InnoDB;

SET @schema_name = DATABASE();
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND COLUMN_NAME='tournament_match_id')=0,
  'ALTER TABLE duels ADD COLUMN tournament_match_id BIGINT UNSIGNED NULL AFTER ranked', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
SET @ddl = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=@schema_name AND TABLE_NAME='duels' AND INDEX_NAME='idx_duels_tournament_match')=0,
  'CREATE INDEX idx_duels_tournament_match ON duels (tournament_match_id)', 'SELECT 1');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
