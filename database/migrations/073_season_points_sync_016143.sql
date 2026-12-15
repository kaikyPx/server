-- MetaDuel 0.16.143 — esquema aditivo de controle idempotente da sincronização sazonal.
-- O script scripts/migrate-016143.js executa as alterações de saldos somente uma vez.
-- NÃO executar novamente ajustes de rating por conta própria.
CREATE TABLE IF NOT EXISTS competitive_season_score_sync_016143 (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  season_id BIGINT UNSIGNED NULL,
  synchronized_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
