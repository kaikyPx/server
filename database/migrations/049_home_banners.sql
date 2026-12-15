-- MetaDuel v0.15.91 — banners editáveis da página inicial.
-- O servidor também cria esta tabela automaticamente na inicialização.
CREATE TABLE IF NOT EXISTS site_home_banners (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(120) NOT NULL DEFAULT '', subtitle VARCHAR(350) NOT NULL DEFAULT '',
  label VARCHAR(60) NOT NULL DEFAULT '', image_url VARCHAR(320) NOT NULL,
  primary_label VARCHAR(48) NOT NULL DEFAULT '', primary_target VARCHAR(350) NOT NULL DEFAULT '',
  secondary_label VARCHAR(48) NOT NULL DEFAULT '', secondary_target VARCHAR(350) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0, is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_home_banners_public (is_published,sort_order,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
