CREATE DATABASE IF NOT EXISTS duel_online
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE duel_online;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  email VARCHAR(190) NOT NULL UNIQUE,
  avatar_url VARCHAR(500) NULL,
  password_hash VARCHAR(255) NOT NULL,
  rating INT NOT NULL DEFAULT 0,
  coins BIGINT UNSIGNED NOT NULL DEFAULT 15000,
  diamonds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  tournament_chips BIGINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cards (
  id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  name VARCHAR(190) NOT NULL,
  card_type VARCHAR(100) NOT NULL,
  frame_type VARCHAR(40),
  description TEXT,
  atk INT NULL,
  def INT NULL,
  level_value INT NULL,
  race VARCHAR(80),
  attribute_value VARCHAR(40),
  archetype VARCHAR(120),
  first_tcg_date DATE NULL,
  image_url VARCHAR(500),
  source_url VARCHAR(500),
  is_in_game BOOLEAN NOT NULL DEFAULT FALSE,
  synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cards_name (name),
  INDEX idx_cards_type (card_type),
  INDEX idx_cards_game_name (is_in_game, name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS decks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_decks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_decks_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS deck_cards (
  deck_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  quantity TINYINT UNSIGNED NOT NULL DEFAULT 1,
  deck_section ENUM('main','extra','side') NOT NULL DEFAULT 'main',
  PRIMARY KEY (deck_id, card_id, deck_section),
  CONSTRAINT fk_deck_cards_deck FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE,
  CONSTRAINT fk_deck_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS duels (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  player1_id BIGINT UNSIGNED NOT NULL,
  player2_id BIGINT UNSIGNED NOT NULL,
  winner_id BIGINT UNSIGNED NULL,
  status ENUM('waiting','active','finished','abandoned') NOT NULL DEFAULT 'waiting',
  ranked BOOLEAN NOT NULL DEFAULT FALSE,
  tournament_match_id BIGINT UNSIGNED NULL,
  result_applied BOOLEAN NOT NULL DEFAULT FALSE,
  rating_before_p1 INT NULL,
  rating_before_p2 INT NULL,
  rating_change_p1 INT NULL,
  rating_change_p2 INT NULL,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_duels_p1 FOREIGN KEY (player1_id) REFERENCES users(id),
  CONSTRAINT fk_duels_p2 FOREIGN KEY (player2_id) REFERENCES users(id),
  CONSTRAINT fk_duels_winner FOREIGN KEY (winner_id) REFERENCES users(id),
  INDEX idx_duels_created (created_at),
  INDEX idx_duels_ranked_results (ranked, status, result_applied, winner_id),
  INDEX idx_duels_tournament_match (tournament_match_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS duel_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  duel_id BIGINT UNSIGNED NOT NULL,
  turn_number INT NOT NULL DEFAULT 0,
  player_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  event_payload JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_duel_events (duel_id, id),
  CONSTRAINT fk_events_duel FOREIGN KEY (duel_id) REFERENCES duels(id) ON DELETE CASCADE,
  CONSTRAINT fk_events_player FOREIGN KEY (player_id) REFERENCES users(id)
) ENGINE=InnoDB;


-- Coleção individual. A raridade faz parte da variante possuída; o construtor
-- soma todas as variantes ao validar quantas cópias de cada carta o usuário tem.
CREATE TABLE IF NOT EXISTS user_cards (
  user_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  rarity VARCHAR(24) NOT NULL DEFAULT 'common',
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  first_acquired_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, card_id, rarity),
  CONSTRAINT fk_user_cards_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT,
  INDEX idx_user_cards_card (card_id)
) ENGINE=InnoDB;

-- Raridade comercial configurável. Separada dos itens já adquiridos.
CREATE TABLE IF NOT EXISTS card_rarity_overrides (
  card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  rarity VARCHAR(24) NOT NULL,
  changed_by BIGINT UNSIGNED NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_card_rarity_overrides_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- MetaDuel v0.15.82: personalizações de banlist administradas no painel.
CREATE TABLE IF NOT EXISTS admin_banlist_overrides (
 card_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 status VARCHAR(24) NOT NULL,
 changed_by BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS card_packs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  price_coins INT UNSIGNED NOT NULL DEFAULT 0,
  price_currency ENUM('coins','tournament_chips') NOT NULL DEFAULT 'coins',
  price_tournament_chips INT UNSIGNED NOT NULL DEFAULT 0,
  cards_per_pack TINYINT UNSIGNED NOT NULL DEFAULT 5,
  cover_image_url VARCHAR(500),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS card_pack_cards (
  pack_id BIGINT UNSIGNED NOT NULL,
  card_id BIGINT UNSIGNED NOT NULL,
  rarity VARCHAR(24) NOT NULL DEFAULT 'common',
  weight INT UNSIGNED NOT NULL DEFAULT 100,
  PRIMARY KEY (pack_id, card_id, rarity),
  CONSTRAINT fk_pack_cards_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE CASCADE,
  CONSTRAINT fk_pack_cards_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE RESTRICT,
  INDEX idx_pack_cards_rarity (pack_id, rarity)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_economy_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  action_type VARCHAR(40) NOT NULL,
  coin_delta BIGINT NOT NULL DEFAULT 0,
  diamond_delta BIGINT NOT NULL DEFAULT 0,
  tournament_chip_delta BIGINT NOT NULL DEFAULT 0,
  card_id BIGINT UNSIGNED NULL,
  pack_id BIGINT UNSIGNED NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 0,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_economy_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_economy_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE SET NULL,
  CONSTRAINT fk_economy_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE SET NULL,
  INDEX idx_economy_user_created (user_id, created_at)
) ENGINE=InnoDB;

-- Auditoria transacional do painel /pegasus (gestão de jogadores).
CREATE TABLE IF NOT EXISTS admin_player_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  target_user_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  resource VARCHAR(30) NOT NULL,
  change_amount BIGINT NOT NULL,
  balance_before BIGINT UNSIGNED NOT NULL,
  balance_after BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(200) NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admin_player_request (request_key),
  INDEX idx_admin_player_actions_target (target_user_id, created_at),
  FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS user_reward_claims (
  user_id BIGINT UNSIGNED NOT NULL,
  reward_key VARCHAR(60) NOT NULL,
  claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, reward_key),
  CONSTRAINT fk_reward_claims_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;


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


-- Torneios gratuitos MD1: eliminatória aleatória, acompanhamento ao vivo e pódio premiado.
CREATE TABLE IF NOT EXISTS tournaments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  banner_url VARCHAR(255) NULL,
  starts_at DATETIME NOT NULL,
  status ENUM('scheduled','live','completed','cancelled') NOT NULL DEFAULT 'scheduled',
  format ENUM('MD1') NOT NULL DEFAULT 'MD1',
  max_players SMALLINT UNSIGNED NOT NULL DEFAULT 16,
  min_players SMALLINT UNSIGNED NOT NULL DEFAULT 4,
  checkin_required TINYINT(1) NOT NULL DEFAULT 0,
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
  checked_in_at DATETIME NULL,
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

CREATE TABLE IF NOT EXISTS tournament_prize_receipts (
 tournament_id BIGINT UNSIGNED NOT NULL,
 placement TINYINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 card_id BIGINT UNSIGNED NOT NULL,
 coins BIGINT UNSIGNED NOT NULL,
 chips BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(tournament_id,placement),
 CONSTRAINT fk_tournament_receipt_tournament FOREIGN KEY(tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
 CONSTRAINT fk_tournament_receipt_user FOREIGN KEY(user_id) REFERENCES users(id),
 CONSTRAINT fk_tournament_receipt_card FOREIGN KEY(card_id) REFERENCES cards(id)
) ENGINE=InnoDB;


-- 0.16.136: registro agregado diário de usuários autenticados (sem tokens nem IP).
CREATE TABLE IF NOT EXISTS analytics_user_activity_daily (
  user_id BIGINT UNSIGNED NOT NULL,
  activity_day DATE NOT NULL,
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,activity_day),
  KEY idx_analytics_activity_day (activity_day,user_id),
  CONSTRAINT fk_analytics_activity_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- MetaDuel 0.16.137 — oito cartas da vitrine pública, vinculadas ao acervo atual.
CREATE TABLE IF NOT EXISTS profile_featured_cards (
 user_id BIGINT UNSIGNED NOT NULL,
 slot TINYINT UNSIGNED NOT NULL,
 card_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY (user_id,slot),
 UNIQUE KEY uq_profile_featured_card (user_id,card_id),
 CONSTRAINT fk_profile_featured_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_profile_featured_card FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
