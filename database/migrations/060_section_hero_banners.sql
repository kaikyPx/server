-- MetaDuel 0.16.43 — capas editáveis de Torneios e Arena de Duelos.
-- Idempotente. Não modifica contas, partidas, uploads ou edições anteriores.
CREATE TABLE IF NOT EXISTS site_section_heroes (
  page_key VARCHAR(24) NOT NULL PRIMARY KEY,
  eyebrow VARCHAR(90) NOT NULL DEFAULT '',
  title VARCHAR(120) NOT NULL DEFAULT '',
  description VARCHAR(350) NOT NULL DEFAULT '',
  image_url VARCHAR(320) NOT NULL DEFAULT '',
  image_position VARCHAR(12) NOT NULL DEFAULT 'center',
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
