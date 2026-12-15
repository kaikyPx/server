-- MetaDuel v0.16.15 — edições administrativas permanentes dos boosters.
-- Registros presentes nessa tabela nunca são ressíncronizados automaticamente.
-- Sem registro, a composição original continua sendo mantida pelo sincronizador.
CREATE TABLE IF NOT EXISTS shop_pack_editor_state (
  pack_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  changed_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_shop_pack_editor_pack FOREIGN KEY (pack_id) REFERENCES card_packs(id) ON DELETE CASCADE
) ENGINE=InnoDB;
