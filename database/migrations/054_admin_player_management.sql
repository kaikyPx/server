-- MetaDuel 0.16.16 - ajustes de recursos com rastreabilidade e idempotência.
-- Não altera saldos existentes nem adiciona permissões para jogadores comuns.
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
