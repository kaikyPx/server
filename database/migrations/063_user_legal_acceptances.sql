-- MetaDuel 0.16.97 — historico de aceites de documentos legais
-- Executar manualmente caso a conta da aplicação não possua permissao CREATE.
CREATE TABLE IF NOT EXISTS user_legal_acceptances (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  terms_version VARCHAR(24) NOT NULL,
  privacy_version VARCHAR(24) NOT NULL,
  accepted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source VARCHAR(24) NOT NULL DEFAULT 'web',
  UNIQUE KEY uq_legal_acceptance_version (user_id, terms_version, privacy_version),
  CONSTRAINT fk_legal_acceptance_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
