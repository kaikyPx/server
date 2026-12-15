-- MetaDuel v0.15.87: cada torneio tem regras congeladas e independentes.
-- Torneios anteriores sem registro continuam no formato global.
CREATE TABLE IF NOT EXISTS tournament_banlists (
  tournament_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  rules_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tournament_banlist_tournament FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
) ENGINE=InnoDB;
