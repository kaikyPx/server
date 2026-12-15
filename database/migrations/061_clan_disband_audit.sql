-- MetaDuel 0.16.51 — registro permanente da dissolução de clãs.
-- Sem FK para clans: o registro sobrevive à exclusão do clã original.
-- Seguro para executar novamente e não altera dados existentes.
CREATE TABLE IF NOT EXISTS clan_disband_audit (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  clan_id BIGINT UNSIGNED NOT NULL,
  clan_name VARCHAR(32) NOT NULL,
  clan_tag VARCHAR(6) NOT NULL,
  leader_id BIGINT UNSIGNED NULL,
  reason VARCHAR(500) NOT NULL,
  member_count SMALLINT UNSIGNED NOT NULL,
  coins_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
  diamonds_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
  chips_vault BIGINT UNSIGNED NOT NULL DEFAULT 0,
  rating_points BIGINT NOT NULL DEFAULT 0,
  dissolved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_clan_disband_audit_leader (leader_id,dissolved_at),
  INDEX idx_clan_disband_audit_original (clan_id,dissolved_at),
  CONSTRAINT fk_clan_disband_audit_leader FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
